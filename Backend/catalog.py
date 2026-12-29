"""Serve public museum data while periodically refreshing it from Databricks."""

import csv
from contextlib import closing
from functools import lru_cache
import json
import logging
import os
import re
from threading import Lock, Thread
import time
from urllib.parse import urlsplit

from udjat.assistant.museum_chat import UDJAT_EXPORT, load_udjat_export
from udjat.data_optimization import (
    COMMERCIAL_CATEGORY_RE,
    COMMERCIAL_NAME_RE,
    clean_address_display,
    clean_display_name,
    clean_text,
    infer_persona_gender,
    parse_opening_hours,
    to_bool,
    to_float,
    to_int,
)


LOG = logging.getLogger(__name__)
CACHE_SECONDS = max(60, int(os.getenv("UDJAT_CACHE_SECONDS", "3600")))
# Live installations may predate these tables.
OPTIONAL_TABLES = ("attraction", "restaurant", "museum_attraction", "museum_restaurant", "person_media",
                   "person_avatar_candidate", "museum_airport")
PLACE_KINDS = ("attraction", "restaurant")
MEDIA_FIELDS = ("media_status", "photo_url", "avatar_file", "photo_credit", "photo_license",
                "face_x", "face_y", "face_w", "face_h")


def _rank(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return float("inf")


class DatabaseUnavailable(RuntimeError):
    pass


RETRY_SECONDS = 120


def database_error_code(exc):
    """Classify connector failures for private logs without logging SQL, tokens or user data."""
    message = str(exc).upper()
    for code in ("INSUFFICIENT_PERMISSIONS", "INVALID_ACCESS_TOKEN", "UNAUTHENTICATED",
                 "PERMISSION_DENIED", "TABLE_OR_VIEW_NOT_FOUND", "SCHEMA_NOT_FOUND",
                 "WAREHOUSE_NOT_FOUND", "RESOURCE_DOES_NOT_EXIST", "42501", "401", "403",
                 "429", "TIMED OUT", "TIMEOUT"):
        if code in message:
            return code
    return type(exc).__name__


def identifier(value):
    parts = value.split(".")
    if not all(re.fullmatch(r"[a-zA-Z_][a-zA-Z_0-9]*", part) for part in parts):
        raise ValueError("Invalid Databricks table name")
    return ".".join(f"`{part}`" for part in parts)


class Catalog:
    def __init__(self, root):
        self.root = root
        self.snapshot = os.getenv("UDJAT_DATA_SOURCE") == "snapshot"
        self.cache_seconds = CACHE_SECONDS
        schema = os.getenv("UDJAT_SCHEMA", "udjat.gold")
        self.tables = {k: identifier(f"{schema}.{k}") for k in
                       ("museum", "artifact", "person", "person_artifact", "museum_ticket", *OPTIONAL_TABLES)}
        self.tables["hotel"] = identifier(os.getenv("HOTEL_TABLE", f"{schema}.hotel"))
        self.tables["museum_hotel"] = identifier(os.getenv("MUSEUM_HOTEL_TABLE", f"{schema}.museum_hotel"))
        self.price_table = identifier(os.getenv("HOTEL_PRICE_TABLE", f"{schema.split('.')[0]}.silver.hotel_price_snapshot"))
        self._lock = Lock()
        self._refresh_lock = Lock()
        self._next_refresh = 0.0
        self._tables = {}
        self._prices = []
        self.source = "snapshot" if self.snapshot else "bundled"
        self._derived_cache: dict[tuple, list] = {}
        self.version = 0

    @staticmethod
    def _connect():
        from databricks import sql

        host = os.getenv("DATABRICKS_SERVER_HOSTNAME") or os.environ["DATABRICKS_HOST"]
        hostname = urlsplit(host if "://" in host else f"https://{host}").hostname
        http_path = os.getenv("DATABRICKS_HTTP_PATH")
        if not http_path:
            http_path = f"/sql/1.0/warehouses/{os.environ['DATABRICKS_WAREHOUSE_ID']}"
        return sql.connect(
            server_hostname=hostname,
            http_path=http_path,
            access_token=os.environ["DATABRICKS_TOKEN"],
        )

    def _query_conn(self, conn, statement):
        with conn.cursor() as cursor:
            cursor.execute(statement)
            return [row.asDict() for row in cursor.fetchall()]

    @lru_cache(maxsize=1)
    def _export(self):
        return load_udjat_export(self.root / "src" / "udjat" / "assistant" / "data" / UDJAT_EXPORT)

    @staticmethod
    def _coerce_csv_row(table, row):
        out = dict(row)
        for field in ("artifact_id", "person_id", "person_count", "artifact_count", "hotel_id",
                      "restaurant_id", "attraction_id", "reviews", "search_rank", "popularity_rank",
                      "number_beds", "egyptian_adult", "egyptian_student", "foreign_adult", "foreign_student"):
            if field in out and out[field] != "":
                val = to_int(out[field])
                out[field] = val if val is not None else out[field]
            elif field in out:
                out[field] = None
        for field in ("latitude", "longitude", "hotel_class", "overall_rating", "rating", "price_per_night", "distance_km"):
            if field in out and out[field] != "":
                val = to_float(out[field])
                out[field] = val if val is not None else out[field]
            elif field in out:
                out[field] = None
        for field in ("has_breakfast", "has_restaurant", "is_valid_activity", "is_commercial_operator", "overlaps_museum", "is_open_24h", "is_primary_listing"):
            if field in out:
                out[field] = to_bool(out[field])
        if table == "person" and isinstance(out.get("museum_ids"), str):
            raw_ids = out["museum_ids"].strip()
            if raw_ids.startswith("["):
                try:
                    out["museum_ids"] = json.loads(raw_ids)
                except ValueError:
                    out["museum_ids"] = re.findall(r"[\w]+", raw_ids)
            else:
                out["museum_ids"] = re.findall(r"[\w]+", raw_ids)
        return out

    def _bundled_table(self, table):
        # Only public catalog tables are eligible, never account data.
        if table not in self.tables:
            raise KeyError(table)
        gold_csv = self.root / "Data" / "Gold" / f"gold_{table}.csv"
        if gold_csv.is_file():
            with gold_csv.open(encoding="utf-8-sig", newline="") as file:
                return [self._coerce_csv_row(table, row) for row in csv.DictReader(file)]
        if table in ("hotel", "museum_hotel"):
            with (self.root / "Data" / "Hotels" / f"gold_{table}.csv").open(encoding="utf-8-sig", newline="") as file:
                return [self._coerce_csv_row(table, row) for row in csv.DictReader(file)]
        export = self._export()
        return export[table] if table in export else []

    def _ensure_public_data(self):
        with self._lock:
            if not self._tables:
                self._tables = {name: self._bundled_table(name) for name in self.tables}
            if not self.snapshot and time.monotonic() >= self._next_refresh:
                self._next_refresh = time.monotonic() + RETRY_SECONDS
                Thread(target=self.preload_all, daemon=True).start()

    def read(self, table):
        self._ensure_public_data()
        return self._tables[table]

    def prices(self):
        self._ensure_public_data()
        return self._prices

    def _fetch_prices(self, conn):
        stmt = f"""
            SELECT h.hotel_id, UPPER(p.currency) AS currency, p.rate_per_night
            FROM {self.price_table} p
            JOIN {self.tables['hotel']} h ON h.property_token = p.property_token
            WHERE p.rate_per_night > 0 AND UPPER(p.currency) IN ('EGP', 'USD', 'EUR')
            QUALIFY ROW_NUMBER() OVER (
                PARTITION BY h.hotel_id, UPPER(p.currency)
                ORDER BY p.fetched_at DESC, p.check_in_date DESC, p.rate_per_night ASC
            ) = 1
        """
        try:
            return self._query_conn(conn, stmt)
        except Exception:
            return []

    def preload_all(self):
        """Stage public tables together. Keep serving the last catalog while Databricks retries."""
        if self.snapshot:
            self._ensure_public_data()
            return
        if not self._refresh_lock.acquire(blocking=False):
            return
        delay = RETRY_SECONDS
        try:
            with self._lock:
                self._next_refresh = time.monotonic() + delay
            tables = {}
            with closing(self._connect()) as conn:
                for name, identifier in self.tables.items():
                    try:
                        rows = self._query_conn(conn, f"SELECT * FROM {identifier}")
                    except Exception:
                        if name not in OPTIONAL_TABLES:
                            raise
                        rows = []
                    if not rows and name not in OPTIONAL_TABLES:
                        raise DatabaseUnavailable(f"Empty catalog table: {name}")
                    tables[name] = rows
                prices = self._fetch_prices(conn)
            # The place and its museum links must use IDs from the same dataset.
            source = "databricks"
            for kind in PLACE_KINDS:
                link = f"museum_{kind}"
                if not tables[kind] or not tables[link]:
                    tables[kind] = self._bundled_table(kind)
                    tables[link] = self._bundled_table(link)
                    source = "mixed"
            with self._lock:
                self._tables = tables
                self._prices = prices
                self.source = source
                self._derived_cache.clear()
                self.version += 1
            delay = self.cache_seconds
        except Exception as exc:
            LOG.warning("Catalog refresh failed (%s). Keeping the last catalog.", database_error_code(exc))
            with self._lock:
                if self.source in ("databricks", "mixed"):
                    self.source = "cached"
        finally:
            with self._lock:
                self._next_refresh = time.monotonic() + delay
            self._refresh_lock.release()

    def people(self):
        self._ensure_public_data()
        ver = self.version
        with self._lock:
            cached = self._derived_cache.get(("people", ver))
            if cached is not None:
                return cached
        museums_by_person = {}
        for relationship in self.read("person_artifact"):
            if relationship.get("museum_id"):
                museums_by_person.setdefault(str(relationship["person_id"]), set()).add(relationship["museum_id"])
        # photo and animation choice per person (gold.person_media): animate / photo_only / no_photo
        media = {str(row["person_id"]): row for row in self.read("person_media")}
        people = []
        for person in self.read("person"):
            source = person.get("source_museums")
            museum_ids = set(source) if isinstance(source, (list, tuple)) else set(re.findall(r"[\w]+", str(source or "")))
            if isinstance(person.get("museum_ids"), (list, tuple)):
                museum_ids.update(person["museum_ids"])
            museum_ids.update(museums_by_person.get(str(person["person_id"]), ()))
            row = {
                **person,
                "museum_ids": sorted(museum_ids),
                "persona_gender": person.get("persona_gender") or infer_persona_gender(person),
            }
            chosen = media.get(str(person["person_id"]))
            if chosen:
                row.update({field: chosen.get(field) for field in MEDIA_FIELDS})
            people.append(row)
        with self._lock:
            self._derived_cache[("people", ver)] = people
        return people

    PHOTO_FIELDS = ("person_id", "person_name", "candidate_no", "image_url", "photo_page", "photo_credit",
                    "photo_license", "looks_like_remains", "good_for_animation", "chosen")

    def photos(self, person_id=None):
        """Every photo the avatar notebook downloaded for each person (the website tries them for a face)."""
        rows = [{field: row.get(field) for field in self.PHOTO_FIELDS} for row in self.read("person_avatar_candidate")
                if person_id is None or str(row.get("person_id")) == str(person_id)]
        return sorted(rows, key=lambda row: (str(row["person_id"]), not row.get("chosen"), _rank(row.get("candidate_no"))))

    def places(self, kind, museum_id=None):
        self._ensure_public_data()
        """Attractions or restaurants near each museum, cleaned and ranked most popular first."""
        if kind not in PLACE_KINDS:
            raise ValueError(f"Unknown place kind: {kind}")
        ver = self.version
        with self._lock:
            cached = self._derived_cache.get(("places", kind, museum_id, ver))
            if cached is not None:
                return cached
        museum_names = {clean_text(m.get("museum_name")).casefold() for m in self.read("museum")}
        museum_names.update({"edfu temple", "nubian museum"})
        by_id = {str(place[f"{kind}_id"]): place for place in self.read(kind)}
        result = []
        for link in self.read(f"museum_{kind}"):
            if museum_id is not None and link["museum_id"] != museum_id:
                continue
            place = by_id.get(str(link[f"{kind}_id"]))
            if not place:
                continue
            name = clean_display_name(place.get("name") or place.get(f"{kind}_name"))
            cat = clean_text(place.get("category"))
            if kind == "attraction":
                explicit_valid = place.get("is_valid_activity")
                if explicit_valid is False or explicit_valid == 0:
                    continue
                if explicit_valid is None:
                    if (COMMERCIAL_CATEGORY_RE.search(cat) or COMMERCIAL_NAME_RE.search(name)
                            or name.casefold() in museum_names
                            or ((to_int(place.get("reviews")) or 0) < 5 and not clean_text(place.get("description")))):
                        continue
            elif kind == "restaurant":
                if cat.casefold() == "hotel":
                    cat = "Nubian restaurant" if "nubian" in name.casefold() else "Restaurant"
                elif "izakaya" in cat.casefold() and not any(w in name.casefold() for w in ("sushi", "izakaya", "ramen", "japan")):
                    cat = "Egyptian restaurant" if any(w in name.casefold() for w in ("nile", "pharous")) else "Restaurant"

            oh_text = place.get("opening_hours_text") or parse_opening_hours(place.get("opening_hours"))[0]
            address = clean_address_display(place.get("clean_address") or place.get("address")) or clean_text(place.get("address"))
            description = clean_text(place.get("description") or place.get("enriched_description"))
            price_level = clean_text(place.get("price_level"))
            if price_level not in {"$", "$$", "$$$", "$$$$"}:
                price_level = None
            merged = {
                **place,
                **link,
                "name": name,
                "category": cat,
                "address": address,
                "description": description or None,
                "opening_hours_text": oh_text or None,
                "price_level": price_level,
                f"{kind}_name": name,
            }
            result.append(merged)
        sorted_result = sorted(result, key=lambda row: (str(row["museum_id"]), _rank(row.get("popularity_rank"))))
        with self._lock:
            self._derived_cache[("places", kind, museum_id, ver)] = sorted_result
        return sorted_result

    def hotels(self, museum_id=None):
        self._ensure_public_data()
        ver = self.version
        with self._lock:
            cached = self._derived_cache.get(("hotels", museum_id, ver))
            if cached is not None:
                return cached
        links_by_hotel = {}
        for link in self.read("museum_hotel"):
            if museum_id is None or link["museum_id"] == museum_id:
                links_by_hotel.setdefault(str(link["hotel_id"]), []).append(link)
        rates = {}
        for row in self.prices():
            if row["currency"] == "EGP":
                rates[str(row["hotel_id"])] = row["rate_per_night"]
        result = []
        for hotel in self.read("hotel"):
            hotel_id = str(hotel["hotel_id"])
            links = links_by_hotel.get(hotel_id)
            # latest rate from the price history, otherwise the price saved on the hotel itself (EGP)
            price = rates.get(hotel_id)
            if price is None and str(hotel.get("currency") or "EGP").upper() == "EGP":
                price = hotel.get("price_per_night")
            row = {**hotel, "price_per_night": price, "currency": "EGP"}
            if links:
                result.extend({**row, **link} for link in links)
            elif museum_id is None:
                result.append(row)
        with self._lock:
            self._derived_cache[("hotels", museum_id, ver)] = result
        return result
