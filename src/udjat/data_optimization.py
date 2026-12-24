# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Clean, deduplicate, and engineer ML/NLP features for Udjat Gold datasets.

Works identically on local CSV/JSON exports and inside Azure Databricks notebooks.
"""
from __future__ import annotations

import csv
import json
import math
import re
from pathlib import Path
from typing import Any


PLACEHOLDER_VALUES = {"unknown", "n/a", "none", "null", "nan", "not recorded", "-"}
PLUS_CODE_PREFIX_RE = re.compile(r"^[A-Z0-9]{4}\+[A-Z0-9]{2,3}(?:[,،\s]+)?")
WEEKDAY_ORDER = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
WEEKDAY_SHORT = {
    "monday": "Mon",
    "tuesday": "Tue",
    "wednesday": "Wed",
    "thursday": "Thu",
    "friday": "Fri",
    "saturday": "Sat",
    "sunday": "Sun",
}

FEMALE_NAMES = {
    "ahmose (queen)", "ahmose-meritamun", "ahmose-nefertari", "amenirdis i",
    "ankhesenamun", "ankhnesneferibre", "bintanath", "cleopatra vii",
    "hatshepsut", "hetepheres i", "meresankh iii", "meritamen", "nefertari",
    "nefertiti", "nitocris i (divine adoratrice)", "shepenupet ii",
    "sithathoriunet", "tiye", "twosret",
}
FEMALE_ROLE_RE = re.compile(r"\b(?:queen|princess|wife|priestess|adoratrice|daughter)\b", re.I)
MALE_ROLE_RE = re.compile(r"\b(?:pharaoh|ruler|king|emperor|prince|vizier|steward|architect|archaeologist|egyptologist|explorer|traveller|pope|patriarch|official|priest|commander)\b", re.I)

COMMERCIAL_CATEGORY_RE = re.compile(r"\b(?:tour\s*operator|travel\s*agency|boat\s*tour\s*agency|tour\s*agency)\b", re.I)
COMMERCIAL_NAME_RE = re.compile(
    r"\b(?:travel|tours?|tourguide|safari|personal\s+driver|private\s+english\s+guide|"
    r"academy|deutschland\s+technology|tourist\s+restaurants?|luxuryniletour)\b",
    re.I,
)


def clean_text(value: Any, *, treat_placeholder_empty: bool = False) -> str:
    """Normalize Unicode spaces, zero-width marks, and whitespace."""
    if value is None:
        return ""
    text = str(value).replace("\u202f", " ").replace("\xa0", " ")
    text = re.sub(r"[\u200b-\u200f\ufeff]", "", text)
    text = " ".join(text.split())
    if treat_placeholder_empty and text.casefold() in PLACEHOLDER_VALUES:
        return ""
    return text


def clean_display_name(name: Any) -> str:
    """Remove decorative emojis while preserving English and Arabic text."""
    text = clean_text(name)
    text = "".join(ch for ch in text if ord(ch) <= 0xFFFF).strip()
    return " ".join(text.split())


def clean_address_display(address: Any) -> str:
    """Strip leading Google Plus Codes for cleaner NLP/display text."""
    text = clean_text(address)
    return PLUS_CODE_PREFIX_RE.sub("", text).strip(" ,،")


def to_float(value: Any) -> float | None:
    """Parse a finite float or return None."""
    if value is None or isinstance(value, bool) or str(value).strip() == "":
        return None
    try:
        parsed = float(value)
        return parsed if math.isfinite(parsed) else None
    except (TypeError, ValueError, OverflowError):
        return None


def to_int(value: Any) -> int | None:
    """Parse an integer (including float-formatted ints) or return None."""
    num = to_float(value)
    return int(round(num)) if num is not None else None


def to_bool(value: Any) -> bool | None:
    """Parse booleans represented as bool, int, or string."""
    if value is None or str(value).strip() == "":
        return None
    if isinstance(value, bool):
        return value
    low = str(value).strip().casefold()
    if low in {"true", "1", "yes"}:
        return True
    if low in {"false", "0", "no"}:
        return False
    return None


def valid_coords(lat: Any, lon: Any) -> tuple[float, float] | None:
    """Return (lat, lon) if inside Egypt's bounding box."""
    la, lo = to_float(lat), to_float(lon)
    if la is not None and lo is not None and 21.0 <= la <= 32.0 and 24.0 <= lo <= 37.0:
        return la, lo
    return None


def haversine_km(start: tuple[float, float], end: tuple[float, float]) -> float:
    """Great-circle distance in kilometers."""
    lat1, lon1 = map(math.radians, start)
    lat2, lon2 = map(math.radians, end)
    a = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 6371.0088 * 2 * math.asin(math.sqrt(min(1.0, a)))


def parse_opening_hours(raw: Any) -> tuple[str, bool]:
    """Parse JSON opening_hours string into normalized readable text and 24h flag."""
    text = clean_text(raw)
    if not text:
        return "", False
    try:
        parsed = json.loads(text)
    except (ValueError, TypeError):
        return text, "24 hours" in text.lower()
    if not isinstance(parsed, dict) or not parsed:
        return "", False

    norm = {k.lower(): clean_text(v).replace("–", "-") for k, v in parsed.items() if v}
    values = [norm[d] for d in WEEKDAY_ORDER if d in norm]
    if not values:
        return "", False
    is_24h = all("24 hours" in v.lower() for v in values)
    if len(set(values)) == 1:
        summary = "Daily: Open 24 hours" if is_24h else f"Daily: {values[0]}"
        return summary, is_24h
    parts = [f"{WEEKDAY_SHORT[d]}: {norm[d]}" for d in WEEKDAY_ORDER if d in norm]
    return "; ".join(parts), is_24h


def infer_persona_gender(row: dict[str, Any]) -> str:
    """Infer 'female', 'male', or 'neutral' for historical person voice & persona matching."""
    name = clean_text(row.get("person_name")).casefold()
    if name in FEMALE_NAMES:
        return "female"
    role = clean_text(row.get("role"))
    about = clean_text(row.get("about"))
    if role.casefold() in {"saints"}:
        return "neutral"
    if FEMALE_ROLE_RE.search(role):
        return "female"
    if MALE_ROLE_RE.search(role):
        return "male"
    if re.search(r"\b(?:she|her|herself|queen|princess)\b", about, re.I) and not re.search(r"\b(?:he|his|himself)\b", about, re.I):
        return "female"
    if re.search(r"\b(?:he|his|himself|pharaoh)\b", about, re.I):
        return "male"
    return "neutral"


def _museum_lookup(museums: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    return {str(m["museum_id"]): m for m in museums if m.get("museum_id")}


def _nearest_museum(lat: float | None, lon: float | None, museums: list[dict[str, Any]]) -> tuple[str, float | None]:
    if lat is None or lon is None:
        return "", None
    best_id, best_dist = "", None
    for m in museums:
        mc = valid_coords(m.get("latitude"), m.get("longitude"))
        if mc is None:
            continue
        dist = round(haversine_km((lat, lon), mc), 2)
        if best_dist is None or dist < best_dist:
            best_id, best_dist = str(m["museum_id"]), dist
    return best_id, best_dist


def optimize_museums(museums: list[dict[str, Any]], artifacts: list[dict[str, Any]], people: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Recompute accurate person_count/artifact_count and normalize museum text fields."""
    art_counts: dict[str, int] = {}
    for a in artifacts:
        mid = clean_text(a.get("museum_id"))
        if mid:
            art_counts[mid] = art_counts.get(mid, 0) + 1

    ppl_sets: dict[str, set[str]] = {}
    for p in people:
        pid = str(p.get("person_id", ""))
        mids = p.get("museum_ids") or []
        if isinstance(mids, str):
            mids = re.findall(r"[\w]+", mids)
        for mid in mids:
            ppl_sets.setdefault(str(mid), set()).add(pid)

    cleaned = []
    for row in museums:
        mid = clean_text(row.get("museum_id"))
        out = dict(row)
        for field in ("museum_name", "city", "governorate", "country", "address"):
            out[field] = clean_text(row.get(field))
        out["artifact_count"] = art_counts.get(mid, to_int(row.get("artifact_count")) or 0)
        out["person_count"] = max(len(ppl_sets.get(mid, set())), to_int(row.get("person_count")) or 0)
        out["has_photo"] = bool(clean_text(row.get("photo_url")))
        cleaned.append(out)
    return cleaned


def optimize_artifacts(artifacts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Normalize artifact text, placeholders, and quality metrics."""
    cleaned = []
    for row in artifacts:
        out = dict(row)
        for field in ("artifact_name", "artifact_type", "dynasty", "creator", "creation_date_text", "material", "findspot", "about"):
            out[field] = clean_text(row.get(field), treat_placeholder_empty=field != "about")
        out["sources"] = clean_text(row.get("sources"), treat_placeholder_empty=True)
        out["about_word_count"] = len(out["about"].split())
        out["has_photo"] = bool(clean_text(row.get("photo_url")))
        cleaned.append(out)
    return cleaned


def optimize_people(people: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Normalize historical person records and add persona gender and word count."""
    cleaned = []
    for row in people:
        out = dict(row)
        for field in ("person_name", "role", "dynasty", "birth_text", "death_text", "reign_text", "about"):
            out[field] = clean_text(row.get(field), treat_placeholder_empty=field != "about")
        out["sources"] = clean_text(row.get("sources"), treat_placeholder_empty=True)
        out["persona_gender"] = infer_persona_gender(out)
        out["about_word_count"] = len(out["about"].split())
        cleaned.append(out)
    return cleaned


def _base_hotel_name(name: str) -> str:
    base = re.split(r"\s*[-|]\s*(?:one|two|three)-bedroom|\s*[-|]\s*(?:king room|apartment|roof top|ground floor)", name, maxsplit=1, flags=re.I)[0]
    return clean_text(base).casefold()


def optimize_hotels(
    hotel_rows: list[dict[str, Any]],
    museums: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Split, deduplicate, and engineer ML/NLP features for hotels and museum_hotel links."""
    by_hid: dict[str, dict[str, Any]] = {}
    links: dict[tuple[str, str], dict[str, Any]] = {}
    m_by_id = _museum_lookup(museums)

    for row in hotel_rows:
        hid = clean_text(row.get("hotel_id"))
        if not hid:
            continue
        if hid not in by_hid:
            by_hid[hid] = dict(row)
        mid = clean_text(row.get("museum_id"))
        if mid:
            key = (mid, hid)
            if key not in links:
                dist = to_float(row.get("distance_km"))
                if dist is None and mid in m_by_id:
                    mc = valid_coords(m_by_id[mid].get("latitude"), m_by_id[mid].get("longitude"))
                    hc = valid_coords(row.get("latitude"), row.get("longitude"))
                    if mc and hc:
                        dist = round(haversine_km(mc, hc), 2)
                links[key] = {
                    "museum_id": mid,
                    "hotel_id": hid,
                    "distance_km": dist if dist is not None else "",
                    "search_rank": to_int(row.get("search_rank")) or "",
                    "within_10km": int(dist <= 10.0) if dist is not None else 1,
                }

    # Build coordinate + base-name duplicate clusters
    cluster_map: dict[tuple[float, float, str], list[dict[str, Any]]] = {}
    entities: list[dict[str, Any]] = []
    for hid, raw in sorted(by_hid.items(), key=lambda kv: (to_int(kv[0]) or 10**9, kv[0])):
        name = clean_text(raw.get("name"))
        lat, lon = to_float(raw.get("latitude")), to_float(raw.get("longitude"))
        food = clean_text(raw.get("food"))
        food_low = food.casefold()
        h_class = to_float(raw.get("hotel_class"))
        rating = to_float(raw.get("overall_rating"))
        reviews = to_int(raw.get("reviews"))
        price = to_float(raw.get("price_per_night"))
        beds = to_int(raw.get("number_beds"))
        h_type = clean_text(raw.get("type") or "hotel").casefold()
        has_bf = to_bool(raw.get("has_breakfast"))
        has_rest = to_bool(raw.get("has_restaurant"))
        if has_bf is None and food:
            has_bf = "breakfast" in food_low
        if has_rest is None and food:
            has_rest = "restaurant" in food_low

        nearest_mid, nearest_km = _nearest_museum(lat, lon, museums)
        nearest_city = clean_text(m_by_id[nearest_mid].get("city")) if nearest_mid in m_by_id else ""
        # Flag extreme unrated price outliers (>25,000 EGP with missing rating or >30,000 EGP)
        is_outlier = bool(price is not None and ((price > 25000 and rating is None) or price > 35000))

        amenities = []
        if h_class:
            amenities.append(f"{int(h_class)}-star")
        if has_bf:
            amenities.append("breakfast available")
        if has_rest:
            amenities.append("on-site restaurant")
        if "kitchen" in food_low:
            amenities.append("kitchen")
        search_parts = [
            f"{name} ({h_type}" + (f" near {m_by_id[nearest_mid]['museum_name']} in {nearest_city}" if nearest_mid in m_by_id else "") + ")",
            f"Rating: {rating}/5 ({reviews} reviews)." if rating is not None else "",
            f"Price: {int(round(price))} {clean_text(raw.get('currency') or 'EGP')} per night." if price is not None else "",
            f"Amenities: {', '.join(amenities)}." if amenities else "",
        ]

        item = {
            "hotel_id": hid,
            "property_token": clean_text(raw.get("property_token")),
            "name": name,
            "type": h_type,
            "hotel_class": h_class if h_class is not None else "",
            "hotel_class_missing": int(h_class is None),
            "overall_rating": rating if rating is not None else "",
            "rating_missing": int(rating is None),
            "reviews": reviews if reviews is not None else "",
            "reviews_missing": int(reviews is None),
            "log_reviews": round(math.log1p(max(0, reviews or 0)), 4),
            "latitude": lat if lat is not None else "",
            "longitude": lon if lon is not None else "",
            "link": clean_text(raw.get("link")),
            "check_in_time": clean_text(raw.get("check_in_time")),
            "check_out_time": clean_text(raw.get("check_out_time")),
            "price_per_night": price if price is not None else "",
            "price_missing": int(price is None),
            "log_price_egp": round(math.log1p(price), 4) if price and price > 0 else "",
            "price_outlier_flag": int(is_outlier),
            "currency": clean_text(raw.get("currency") or "EGP").upper(),
            "food": food,
            "has_breakfast": "" if has_bf is None else int(has_bf),
            "has_free_breakfast": int("free breakfast" in food_low),
            "has_paid_breakfast": int("breakfast ($)" in food_low),
            "has_restaurant": "" if has_rest is None else int(has_rest),
            "has_kitchen": int("kitchen" in food_low),
            "has_room_service": int("room service" in food_low),
            "has_bar": int("bar" in food_low),
            "number_beds": beds if beds is not None else "",
            "number_beds_missing": int(beds is None),
            "is_vacation_rental": int(h_type == "vacation rental"),
            "nearest_museum_id": nearest_mid,
            "nearest_museum_km": nearest_km if nearest_km is not None else "",
            "city": nearest_city,
            "photo_url": clean_text(raw.get("photo_url")),
            "photo_thumb_url": clean_text(raw.get("photo_thumb_url")),
            "search_text": " ".join(p for p in search_parts if p),
        }
        entities.append(item)
        if lat is not None and lon is not None:
            ckey = (round(lat, 4), round(lon, 4), _base_hotel_name(name))
            cluster_map.setdefault(ckey, []).append(item)

    for cluster_idx, (_, grp) in enumerate(cluster_map.items(), start=1):
        cid = f"hc_{cluster_idx:03d}" if len(grp) > 1 else ""
        # Pick primary listing: prefer rated, higher review count, non-outlier, lowest id
        ranked = sorted(
            grp,
            key=lambda h: (
                h["rating_missing"],
                h["price_outlier_flag"],
                -(to_int(h["reviews"]) or 0),
                to_int(h["hotel_id"]) or 10**9,
            ),
        )
        primary_id = ranked[0]["hotel_id"]
        for h in grp:
            h["duplicate_cluster_id"] = cid
            h["is_primary_listing"] = int(h["hotel_id"] == primary_id)

    sorted_links = sorted(links.values(), key=lambda r: (r["museum_id"], to_int(r["search_rank"]) or 10**9, r["hotel_id"]))
    return entities, sorted_links


def _fix_restaurant_category(name: str, category: str) -> tuple[str, str]:
    cat = clean_text(category) or "Restaurant"
    low_name = name.casefold()
    low_cat = cat.casefold()
    if low_cat == "hotel":
        cat = "Nubian restaurant" if "nubian" in low_name else "Restaurant"
    elif "izakaya" in low_cat and not any(w in low_name for w in ("sushi", "izakaya", "ramen", "japan", "tokyo")):
        if "cafe" in low_name:
            cat = "Cafe & restaurant"
        elif any(w in low_name for w in ("nile", "pharous")):
            cat = "Egyptian restaurant"
        else:
            cat = "Restaurant"

    low_cat = cat.casefold()
    if "egyptian" in low_cat or "koshari" in low_cat or "nubian" in low_cat:
        cuisine = "Egyptian"
    elif "seafood" in low_cat or "fish" in low_cat:
        cuisine = "Seafood"
    elif "italian" in low_cat or "pizza" in low_cat:
        cuisine = "Italian"
    elif "barbecue" in low_cat or "meat" in low_cat:
        cuisine = "Grill & BBQ"
    elif "fast food" in low_cat or "chicken" in low_cat:
        cuisine = "Fast Food"
    elif "cafe" in low_cat or "coffee" in low_cat or "dessert" in low_cat:
        cuisine = "Cafe & Dessert"
    elif any(w in low_cat for w in ("french", "lebanese", "arab", "chinese", "american", "western", "mediterranean", "fusion")):
        cuisine = cat.replace(" restaurant", "").strip()
    else:
        cuisine = "General Dining"
    return cat, cuisine


def optimize_restaurants(
    rows: list[dict[str, Any]],
    museums: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Deduplicate restaurants, fix mislabeled categories, parse hours, and build NLP summaries."""
    by_id: dict[str, dict[str, Any]] = {}
    links: dict[tuple[str, str], dict[str, Any]] = {}
    m_by_id = _museum_lookup(museums)

    for row in rows:
        rid = clean_text(row.get("restaurant_id"))
        if not rid:
            continue
        if rid not in by_id:
            by_id[rid] = dict(row)
        mid = clean_text(row.get("museum_id"))
        if mid:
            links[(mid, rid)] = {
                "museum_id": mid,
                "restaurant_id": rid,
                "distance_km": to_float(row.get("distance_km")) if to_float(row.get("distance_km")) is not None else "",
                "popularity_rank": to_int(row.get("popularity_rank")) or "",
            }

    entities = []
    for rid, raw in sorted(by_id.items(), key=lambda kv: (to_int(kv[0]) or 10**9, kv[0])):
        name = clean_display_name(raw.get("name") or raw.get("restaurant_name"))
        cat, cuisine = _fix_restaurant_category(name, raw.get("category") or "")
        lat, lon = to_float(raw.get("latitude")), to_float(raw.get("longitude"))
        rating, reviews = to_float(raw.get("rating")), to_int(raw.get("reviews"))
        raw_price = clean_text(raw.get("price_level"))
        price_level = raw_price if raw_price in {"$", "$$", "$$$", "$$$$"} else ""
        oh_text, is_24h = parse_opening_hours(raw.get("opening_hours"))
        addr_raw = clean_text(raw.get("address"))
        addr_clean = clean_address_display(addr_raw)
        desc = clean_text(raw.get("description"))
        nearest_mid, nearest_km = _nearest_museum(lat, lon, museums)
        city = clean_text(m_by_id[nearest_mid].get("city")) if nearest_mid in m_by_id else ""
        near_museum = m_by_id[nearest_mid]["museum_name"] if nearest_mid in m_by_id else ""

        enriched = desc or (
            f"{name} is a {cat.lower()} located at {addr_clean or addr_raw}"
            + (f" near {near_museum}" if near_museum else "")
            + (f" ({nearest_km} km away)" if nearest_km is not None else "")
            + (f", rated {rating}/5 from {reviews} reviews." if rating is not None and reviews is not None else ".")
            + (f" Hours: {oh_text}." if oh_text else "")
        )
        entities.append({
            "restaurant_id": rid,
            "place_id": clean_text(raw.get("place_id")),
            "name": name,
            "category": cat,
            "cuisine_type": cuisine,
            "latitude": lat if lat is not None else "",
            "longitude": lon if lon is not None else "",
            "rating": rating if rating is not None else "",
            "rating_missing": int(rating is None),
            "reviews": reviews if reviews is not None else "",
            "log_reviews": round(math.log1p(max(0, reviews or 0)), 4),
            "price_level": price_level,
            "opening_hours": clean_text(raw.get("opening_hours")),
            "opening_hours_text": oh_text,
            "is_open_24h": int(is_24h),
            "address": addr_raw,
            "clean_address": addr_clean,
            "city": city,
            "description": desc,
            "enriched_description": enriched,
            "website": clean_text(raw.get("website")),
            "photo_url": clean_text(raw.get("photo_url")),
        })

    sorted_links = sorted(links.values(), key=lambda r: (r["museum_id"], to_int(r["popularity_rank"]) or 10**9, r["restaurant_id"]))
    return entities, sorted_links


def _classify_activity(name: str, category: str, desc: str) -> str:
    text = f"{name} {category} {desc}".lower()
    if re.search(r"\b(?:temple|pyramid|pyramids|sphinx|mastaba|obelisk|pylon|gateway|ramesseum|serapeum|catacombs?|roman\s+tower|roman\s+villa)\b", text):
        return "ancient_monument"
    if re.search(r"\b(?:tomb|necropolis|sacred\s+lake|court\s+of)\b|\b(?:qv|tt|kv)\d+\b", text):
        return "archaeological_site"
    if re.search(r"\b(?:museum|gallery|palace)\b", text) or "سراي" in text:
        return "museum_heritage"
    if re.search(r"\b(?:garden|park|island|birds?\s+watching)\b", text) or any(w in text for w in ("حديقة", "جزيرة", "نهر النيل")):
        return "park_nature"
    if re.search(r"\b(?:nile|boat|corniche|walk)\b", text) or any(w in text for w in ("ممشي", "الممشى", "لسان", "ميناء")):
        return "waterfront_walk"
    if re.search(r"\b(?:market|bazaar)\b", text) or any(w in text for w in ("بازار", "خان")):
        return "market_bazaar"
    if re.search(r"\b(?:tower|panoramic|fountain|balloon|eco\s+village|stables)\b", text) or any(w in text for w in ("برج", "ميدان", "تمثال", "حارة")):
        return "landmark_experience"
    return "local_attraction"


def optimize_attractions(
    rows: list[dict[str, Any]],
    museums: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Deduplicate attractions, filter commercial spam/museum duplicates, subtype, and enrich NLP text."""
    by_id: dict[str, dict[str, Any]] = {}
    links: dict[tuple[str, str], dict[str, Any]] = {}
    m_by_id = _museum_lookup(museums)
    museum_names = {clean_text(m.get("museum_name")).casefold() for m in museums}
    museum_names.update({"edfu temple", "nubian museum"})

    for row in rows:
        aid = clean_text(row.get("attraction_id"))
        if not aid:
            continue
        if aid not in by_id:
            by_id[aid] = dict(row)
        mid = clean_text(row.get("museum_id"))
        if mid:
            links[(mid, aid)] = {
                "museum_id": mid,
                "attraction_id": aid,
                "distance_km": to_float(row.get("distance_km")) if to_float(row.get("distance_km")) is not None else "",
                "popularity_rank": to_int(row.get("popularity_rank")) or "",
            }

    entities = []
    for aid, raw in sorted(by_id.items(), key=lambda kv: (to_int(kv[0]) or 10**9, kv[0])):
        name = clean_display_name(raw.get("name") or raw.get("attraction_name"))
        cat = clean_text(raw.get("category")) or "Tourist attraction"
        lat, lon = to_float(raw.get("latitude")), to_float(raw.get("longitude"))
        rating, reviews = to_float(raw.get("rating")), to_int(raw.get("reviews"))
        oh_text, is_24h = parse_opening_hours(raw.get("opening_hours"))
        addr_raw = clean_text(raw.get("address"))
        nearest_mid, nearest_km = _nearest_museum(lat, lon, museums)
        # Fix reverse-geocoded New Valley border label right next to Abu Simbel in Aswan
        if nearest_mid == "abu_simbel" and "New Valley Governorate" in addr_raw:
            addr_raw = addr_raw.replace("قسم الواحات الخارجة, The New Valley Governorate", "Abu Simbel, Aswan Governorate")
        addr_clean = clean_address_display(addr_raw)
        desc = clean_text(raw.get("description"))

        is_commercial = bool(COMMERCIAL_CATEGORY_RE.search(cat) or COMMERCIAL_NAME_RE.search(name))
        overlaps_museum = name.casefold() in museum_names
        low_signal = (reviews or 0) < 5 and not desc
        is_valid = not is_commercial and not overlaps_museum and not low_signal
        subtype = _classify_activity(name, cat, desc)
        quality_tier = (
            "filtered_commercial" if is_commercial else
            "filtered_museum_overlap" if overlaps_museum else
            "low_signal" if low_signal else
            "featured" if (reviews or 0) >= 100 or bool(desc) else "standard"
        )

        city = clean_text(m_by_id[nearest_mid].get("city")) if nearest_mid in m_by_id else ""
        near_museum = m_by_id[nearest_mid]["museum_name"] if nearest_mid in m_by_id else ""
        enriched = desc or (
            f"{name} ({subtype.replace('_', ' ')}) located at {addr_clean or addr_raw}"
            + (f" near {near_museum}" if near_museum else "")
            + (f" ({nearest_km} km away)" if nearest_km is not None else "")
            + (f", rated {rating}/5 from {reviews} reviews." if rating is not None and reviews is not None else ".")
            + (f" Hours: {oh_text}." if oh_text else "")
        )
        entities.append({
            "attraction_id": aid,
            "place_id": clean_text(raw.get("place_id")),
            "name": name,
            "category": cat,
            "activity_subtype": subtype,
            "latitude": lat if lat is not None else "",
            "longitude": lon if lon is not None else "",
            "rating": rating if rating is not None else "",
            "rating_missing": int(rating is None),
            "reviews": reviews if reviews is not None else "",
            "log_reviews": round(math.log1p(max(0, reviews or 0)), 4),
            "price_level": clean_text(raw.get("price_level")),
            "opening_hours": clean_text(raw.get("opening_hours")),
            "opening_hours_text": oh_text,
            "is_open_24h": int(is_24h),
            "address": addr_raw,
            "clean_address": addr_clean,
            "city": city,
            "description": desc,
            "enriched_description": enriched,
            "website": clean_text(raw.get("website")),
            "photo_url": clean_text(raw.get("photo_url")),
            "is_commercial_operator": int(is_commercial),
            "overlaps_museum": int(overlaps_museum),
            "is_valid_activity": int(is_valid),
            "quality_tier": quality_tier,
        })

    sorted_links = sorted(links.values(), key=lambda r: (r["museum_id"], to_int(r["popularity_rank"]) or 10**9, r["attraction_id"]))
    return entities, sorted_links


def write_csv_records(path: Path, rows: list[dict[str, Any]]) -> None:
    """Write normalized dictionary rows to UTF-8 CSV."""
    path.parent.mkdir(parents=True, exist_ok=True)
    if not rows:
        path.write_text("", encoding="utf-8")
        return
    fieldnames = list(rows[0].keys())
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            serialized = {}
            for key in fieldnames:
                val = row.get(key, "")
                if isinstance(val, (list, dict)):
                    serialized[key] = json.dumps(val, ensure_ascii=False)
                elif val is None:
                    serialized[key] = ""
                else:
                    serialized[key] = val
            writer.writerow(serialized)


def build_optimized_snapshots(
    api_dump: dict[str, Any],
    base_export_csv: Path,
    gold_dir: Path,
    hotels_dir: Path,
) -> dict[str, Any]:
    """Optimize all live + local datasets and write clean Gold CSV snapshots."""
    # Read person_artifact & museum_ticket from base_export_csv if not present in api_dump
    base_tables: dict[str, list[dict[str, Any]]] = {"person_artifact": [], "museum_ticket": []}
    if base_export_csv.is_file():
        with base_export_csv.open(encoding="utf-8-sig", newline="") as handle:
            for entry in csv.DictReader(handle):
                tbl = entry.get("source_table")
                if tbl in base_tables:
                    base_tables[tbl].append(json.loads(entry["row_json"]))

    raw_artifacts = optimize_artifacts(api_dump.get("artifacts", []))
    raw_people = optimize_people(api_dump.get("people", []))
    raw_museums = optimize_museums(api_dump.get("museums", []), raw_artifacts, raw_people)

    # Combine /hotels + per-museum /hotels links so all link columns are captured cleanly
    combined_hotel_rows = list(api_dump.get("hotels", []))
    for mid, mrows in (api_dump.get("museum_hotels") or {}).items():
        for r in mrows:
            combined_hotel_rows.append({**r, "museum_id": mid})
    hotels, museum_hotels = optimize_hotels(combined_hotel_rows, raw_museums)
    restaurants, museum_restaurants = optimize_restaurants(api_dump.get("restaurants", []), raw_museums)
    attractions, museum_attractions = optimize_attractions(api_dump.get("attractions", []), raw_museums)

    outputs = {
        "gold_museum.csv": raw_museums,
        "gold_artifact.csv": raw_artifacts,
        "gold_person.csv": raw_people,
        "gold_person_artifact.csv": base_tables["person_artifact"],
        "gold_museum_ticket.csv": base_tables["museum_ticket"],
        "gold_hotel.csv": hotels,
        "gold_museum_hotel.csv": museum_hotels,
        "gold_restaurant.csv": restaurants,
        "gold_museum_restaurant.csv": museum_restaurants,
        "gold_attraction.csv": attractions,
        "gold_museum_attraction.csv": museum_attractions,
    }
    for filename, table_rows in outputs.items():
        write_csv_records(gold_dir / filename, table_rows)

    # Keep Data/Hotels/ in sync with cleaned hotel entities & links
    write_csv_records(hotels_dir / "gold_hotel.csv", hotels)
    write_csv_records(hotels_dir / "gold_museum_hotel.csv", museum_hotels)

    return {
        "museums": len(raw_museums),
        "artifacts": len(raw_artifacts),
        "people": len(raw_people),
        "hotels_unique": len(hotels),
        "hotels_primary": sum(h["is_primary_listing"] for h in hotels),
        "hotel_museum_links": len(museum_hotels),
        "restaurants_unique": len(restaurants),
        "restaurant_museum_links": len(museum_restaurants),
        "attractions_unique": len(attractions),
        "attractions_valid": sum(a["is_valid_activity"] for a in attractions),
        "attraction_museum_links": len(museum_attractions),
    }
