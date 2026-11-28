"""Read the museum catalog from Databricks or the checked-in development export."""

import csv
from functools import lru_cache
import logging
import os
import re
import time
from urllib.parse import urlsplit

from udjat.assistant.museum_chat import UDJAT_EXPORT, load_udjat_export


LOG = logging.getLogger(__name__)
CACHE_SECONDS = 300
# Newer tables: the site still works (without these sections) if one is missing or empty.
OPTIONAL_TABLES = ("attraction", "restaurant", "museum_attraction", "museum_restaurant", "person_media",
                   "person_avatar_candidate")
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


def identifier(value):
    parts = value.split(".")
    if not all(re.fullmatch(r"[a-zA-Z_][a-zA-Z_0-9]*", part) for part in parts):
        raise ValueError("Invalid Databricks table name")
    return ".".join(f"`{part}`" for part in parts)


class Catalog:
    def __init__(self, root):
        self.root = root
        self.snapshot = os.getenv("UDJAT_DATA_SOURCE") == "snapshot"
        schema = os.getenv("UDJAT_SCHEMA", "udjat.gold")
        self.tables = {k: identifier(f"{schema}.{k}") for k in
                       ("museum", "artifact", "person", "person_artifact", "museum_ticket", *OPTIONAL_TABLES)}
        self.tables["hotel"] = identifier(os.getenv("HOTEL_TABLE", f"{schema}.hotel"))
        self.tables["museum_hotel"] = identifier(os.getenv("MUSEUM_HOTEL_TABLE", f"{schema}.museum_hotel"))
        self.price_table = identifier(os.getenv("HOTEL_PRICE_TABLE", f"{schema.split('.')[0]}.silver.hotel_price_snapshot"))

    @staticmethod
    def query(statement):
        try:
            from databricks import sql

            host = os.getenv("DATABRICKS_SERVER_HOSTNAME") or os.environ["DATABRICKS_HOST"]
            hostname = urlsplit(host if "://" in host else f"https://{host}").hostname
            http_path = os.getenv("DATABRICKS_HTTP_PATH")
            if not http_path:
                http_path = f"/sql/1.0/warehouses/{os.environ['DATABRICKS_WAREHOUSE_ID']}"
            with sql.connect(server_hostname=hostname, http_path=http_path,
                             access_token=os.environ["DATABRICKS_TOKEN"]) as conn:
                with conn.cursor() as cursor:
                    cursor.execute(statement)
                    return [row.asDict() for row in cursor.fetchall()]
        except Exception as exc:
            LOG.exception("Databricks read failed")
            raise DatabaseUnavailable("The museum database is temporarily unavailable. Please try again.") from exc

    @lru_cache(maxsize=1)
    def _export(self):
        return load_udjat_export(self.root / "src" / "udjat" / "assistant" / "data" / UDJAT_EXPORT)

    @lru_cache(maxsize=32)
    def _read(self, table, bucket):
        if not self.snapshot:
            if table in OPTIONAL_TABLES:
                try:
                    return self.query(f"SELECT * FROM {self.tables[table]}")
                except DatabaseUnavailable:
                    LOG.warning("Optional table %s is unavailable; that section stays empty", table)
                    return []
            return self.query(f"SELECT * FROM {self.tables[table]}")
        if table in ("hotel", "museum_hotel"):
            with (self.root / "Data" / "Hotels" / f"gold_{table}.csv").open(encoding="utf-8-sig", newline="") as file:
                return list(csv.DictReader(file))
        export = self._export()
        return export[table] if table in export else []

    def read(self, table):
        return self._read(table, int(time.monotonic() // CACHE_SECONDS))

    @lru_cache(maxsize=2)
    def _prices(self, bucket):
        if self.snapshot:
            return []
        try:
            return self.query(f"""
                SELECT h.hotel_id, UPPER(p.currency) AS currency, p.rate_per_night
                FROM {self.price_table} p
                JOIN {self.tables['hotel']} h ON h.property_token = p.property_token
                WHERE p.rate_per_night > 0 AND UPPER(p.currency) IN ('EGP', 'USD', 'EUR')
                QUALIFY ROW_NUMBER() OVER (
                    PARTITION BY h.hotel_id, UPPER(p.currency)
                    ORDER BY p.fetched_at DESC, p.check_in_date DESC, p.rate_per_night ASC
                ) = 1
            """)
        except DatabaseUnavailable:
            return []

    def prices(self):
        return self._prices(int(time.monotonic() // CACHE_SECONDS))

    def people(self):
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
            museum_ids.update(museums_by_person.get(str(person["person_id"]), ()))
            row = {**person, "museum_ids": sorted(museum_ids)}
            chosen = media.get(str(person["person_id"]))
            if chosen:
                row.update({field: chosen.get(field) for field in MEDIA_FIELDS})
            people.append(row)
        return people

    PHOTO_FIELDS = ("person_id", "person_name", "candidate_no", "image_url", "photo_page", "photo_credit",
                    "photo_license", "looks_like_remains", "good_for_animation", "chosen")

    def photos(self, person_id=None):
        """Every photo the avatar notebook downloaded for each person (the website tries them for a face)."""
        rows = [{field: row.get(field) for field in self.PHOTO_FIELDS} for row in self.read("person_avatar_candidate")
                if person_id is None or str(row.get("person_id")) == str(person_id)]
        return sorted(rows, key=lambda row: (str(row["person_id"]), not row.get("chosen"), _rank(row.get("candidate_no"))))

    def places(self, kind, museum_id=None):
        """Attractions or restaurants near each museum, most popular first."""
        if kind not in PLACE_KINDS:
            raise ValueError(f"Unknown place kind: {kind}")
        by_id = {str(place[f"{kind}_id"]): place for place in self.read(kind)}
        result = []
        for link in self.read(f"museum_{kind}"):
            if museum_id is not None and link["museum_id"] != museum_id:
                continue
            place = by_id.get(str(link[f"{kind}_id"]))
            if place:
                result.append({**place, **link, f"{kind}_name": place.get("name")})
        return sorted(result, key=lambda row: (str(row["museum_id"]), _rank(row.get("popularity_rank"))))

    def hotels(self, museum_id=None):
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
        return result
