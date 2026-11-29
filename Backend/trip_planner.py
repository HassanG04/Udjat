"""Rank local hotel stays and assemble a budget-aware museum itinerary."""

from collections import defaultdict
from math import asin, ceil, cos, isfinite, log1p, radians, sin, sqrt
import re

from sklearn.ensemble import GradientBoostingRegressor
from sklearn.feature_extraction import DictVectorizer
from sklearn.pipeline import make_pipeline


MAX_DISTANCE_KM = 10
INTERESTS = {
    "family": ("family", "kid", "children", "child", "أطفال", "عائلة"),
    "outdoors": ("pyramid", "temple", "outdoor", "معبد", "أهرام"),
    "history": ("tutankhamun", "mummy", "pharaoh", "توت", "مومياء"),
    "comfort": ("quiet", "comfort", "luxury", "هادئ", "هدوء", "فندق فاخر"),
}
HISTORY_SITES = {"gem", "egyptian_museum", "nmec"}


def number(value):
    try:
        result = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return result if isfinite(result) else None


def coordinates(row):
    latitude, longitude = number(row.get("latitude")), number(row.get("longitude"))
    if latitude is not None and longitude is not None and 21 <= latitude <= 32 and 24 <= longitude <= 37:
        return latitude, longitude
    return None


def distance_km(start, end):
    lat1, lon1 = map(radians, start)
    lat2, lon2 = map(radians, end)
    a = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lon2 - lon1) / 2) ** 2
    return 6371.0088 * 2 * asin(sqrt(min(1, a)))


def _flag(value):
    if value is None or str(value).strip() == "":
        return -1
    if isinstance(value, bool):
        return int(value)
    low = str(value).strip().casefold()
    if low in {"true", "1", "yes"}:
        return 1
    if low in {"false", "0", "no"}:
        return 0
    return -1


def hotel_features(hotel):
    latitude, longitude = coordinates(hotel)
    h_class = number(hotel.get("hotel_class"))
    reviews = number(hotel.get("reviews"))
    beds = number(hotel.get("number_beds"))
    price = number(hotel.get("price_per_night"))
    log_price = number(hotel.get("log_price_egp"))
    if log_price is None and price is not None and price > 0:
        log_price = log1p(price)
    if log_price is not None:
        # Winsorize price outliers (~25,000 EGP/night ceiling) so luxury outliers don't skew trees
        log_price = min(log_price, 10.13)
    nearest_km = number(hotel.get("nearest_museum_km"))
    food = str(hotel.get("food") or "").lower()
    h_type = str(hotel.get("type") or "unknown").lower()
    city = str(hotel.get("city") or "unknown").lower()
    return {
        "latitude": latitude,
        "longitude": longitude,
        "city": city,
        "class": h_class if h_class is not None else -1.0,
        "class_missing": int(h_class is None),
        "type": h_type,
        "is_vacation_rental": int(h_type == "vacation rental"),
        "log_reviews": log1p(max(0.0, reviews or 0.0)),
        "reviews_missing": int(reviews is None),
        "log_price_egp": log_price if log_price is not None else -1.0,
        "price_missing": int(log_price is None),
        "price_outlier": int(str(hotel.get("price_outlier_flag") or "").lower() in {"1", "true"}),
        "nearest_museum_km": nearest_km if nearest_km is not None else -1.0,
        "has_breakfast": _flag(hotel.get("has_breakfast")) if hotel.get("has_breakfast") not in (None, "") else int("breakfast" in food),
        "has_free_breakfast": _flag(hotel.get("has_free_breakfast")) if hotel.get("has_free_breakfast") not in (None, "") else int("free breakfast" in food),
        "has_restaurant": _flag(hotel.get("has_restaurant")) if hotel.get("has_restaurant") not in (None, "") else int("restaurant" in food),
        "has_kitchen": int("kitchen" in food),
        "has_room_service": int("room service" in food),
        "has_bar": _flag(hotel.get("has_bar")) if hotel.get("has_bar") not in (None, "") else int("bar" in food),
        "number_beds": beds if beds is not None else -1.0,
        "beds_missing": int(beds is None),
    }


class HotelRegressor:
    """Learn expected guest ratings from deduplicated hotel features and observed ratings."""

    def __init__(self, hotels):
        deduped = {}
        for hotel in hotels:
            if not coordinates(hotel):
                continue
            hid = str(hotel.get("hotel_id"))
            if hid not in deduped:
                deduped[hid] = hotel
        self.hotels = list(deduped.values())
        self.predictions = {}
        train = [
            (hotel_features(h), rating)
            for h in self.hotels
            if h.get("is_primary_listing") not in (0, "0", False)
            and (rating := number(h.get("overall_rating"))) is not None
            and 0 < rating <= 5
        ]
        self.training_rows = len(train)
        if not train:
            return
        features, ratings = zip(*train)
        min_leaf = min(4, max(1, len(train) // 5))
        model = make_pipeline(
            DictVectorizer(sparse=False),
            GradientBoostingRegressor(
                n_estimators=100,
                learning_rate=0.05,
                max_depth=3,
                min_samples_leaf=min_leaf,
                subsample=0.85 if len(train) >= 10 else 1.0,
                random_state=42,
            ),
        )
        model.fit(features, ratings)
        estimates = model.predict([hotel_features(h) for h in self.hotels])
        self.predictions = {
            str(h["hotel_id"]): max(1.0, min(5.0, float(score)))
            for h, score in zip(self.hotels, estimates)
        }

    def nearby(self, museum):
        start = coordinates(museum)
        if start is None:
            return []
        return [
            (hotel, distance)
            for hotel in self.hotels
            if (distance := distance_km(start, coordinates(hotel))) <= MAX_DISTANCE_KM
        ]


def pick_hotel(museum, regressor, rates, cap, rooms, preferences):
    options = regressor.nearby(museum)
    affordable = [
        (hotel, distance) for hotel, distance in options
        if str(hotel["hotel_id"]) in rates and rates[str(hotel["hotel_id"])] * rooms <= cap
    ]
    unpriced = [(hotel, distance) for hotel, distance in options if str(hotel["hotel_id"]) not in rates]
    candidates = affordable or unpriced
    if not candidates:
        return None

    def score(option):
        hotel, distance = option
        hotel_id = str(hotel["hotel_id"])
        expected = regressor.predictions.get(hotel_id, 0)
        rating = number(hotel.get("overall_rating"))
        reviews = max(0, number(hotel.get("reviews")) or 0)
        weight = reviews / (reviews + 40)
        quality = expected * (1 - weight) + (rating if rating and 0 < rating <= 5 else expected) * weight
        hotel_class = number(hotel.get("hotel_class")) or 0
        comfort = 0.12 * hotel_class if "comfort" in preferences else 0
        price_weight = 0.35 if "family" in preferences else 0.15
        price = rates.get(hotel_id, 0) * rooms
        return quality + comfort - 0.18 * distance - price_weight * price / max(cap, 1), -distance

    hotel, distance = max(candidates, key=score)
    hotel_id = str(hotel["hotel_id"])
    prediction = regressor.predictions.get(hotel_id)
    return {
        "id": hotel["hotel_id"],
        "name": hotel.get("name") or hotel.get("hotel_name") or "Hotel",
        "distance_km": round(distance, 2),
        "latitude": coordinates(hotel)[0],
        "longitude": coordinates(hotel)[1],
        "price_per_night": rates.get(hotel_id),
        "rooms": rooms,
        "rating": number(hotel.get("overall_rating")),
        "predicted_rating": round(prediction, 2) if prediction is not None else None,
        "link": hotel.get("link"),
    }


def build_trip(request, museums, tickets, regressor, price_rows, exchange_rate, *, restaurants=None, attractions=None):
    """The budget is for the group. Rates are per room, measured proximity is mandatory."""
    notes = []
    text = request.notes.casefold()
    preferences = {key for key, words in INTERESTS.items()
                   if any(re.search(rf"(?<!w){re.escape(word)}(?!w)", text) for word in words)}
    requested = bool(request.museum_ids or request.cities)
    chosen = [m for m in museums if m["museum_id"] in request.museum_ids or m.get("city") in request.cities]
    omitted = set(request.museum_ids) - {m["museum_id"] for m in chosen}
    if omitted:
        notes.append("Some selected museums are unavailable.")
    if not requested:
        chosen = list(museums)

    def ticket_cost(museum_id):
        row = tickets.get(museum_id, {})
        value = number(row.get("foreign_adult"))
        if value is None:
            return None
        if row.get("currency") == request.currency:
            return value * request.travelers
        if row.get("currency") == "EGP" and exchange_rate:
            return value * exchange_rate * request.travelers
        return None

    def interest(m):
        return int("outdoors" in preferences and bool(re.search(r"temple|pyramid", m["museum_name"], re.I))) + int(
            "history" in preferences and m["museum_id"] in HISTORY_SITES)

    rates = {}
    for row in price_rows:
        rate = number(row.get("rate_per_night"))
        if rate is None or rate <= 0:
            continue
        hotel_id = str(row["hotel_id"])
        if row.get("currency") == request.currency:
            rates[hotel_id] = rate
        elif row.get("currency") == "EGP" and exchange_rate and hotel_id not in rates:
            rates[hotel_id] = rate * exchange_rate

    if not requested:
        daily_ticket_cap = request.budget / request.days * 0.4
        if any((ticket_cost(m["museum_id"]) or 0) <= daily_ticket_cap for m in chosen):
            chosen = [m for m in chosen if (ticket_cost(m["museum_id"]) or 0) <= daily_ticket_cap]
        chosen.sort(key=lambda m: (-interest(m), not bool(regressor.nearby(m)), -(number(m.get("artifact_count")) or 0)))
        if chosen and (anchor := coordinates(chosen[0])):
            nearby_sites = [m for m in chosen if coordinates(m) and distance_km(anchor, coordinates(m)) <= 120]
            if len(nearby_sites) >= min(request.days, 3):
                chosen = nearby_sites
    rooms = ceil(request.travelers / 2)
    entries = []
    used = set()
    for m in chosen:
        city = m.get("city") or "Egypt"
        if not requested and city in used:
            continue
        entries.append(m)
        used.add(city)
        if len(entries) == request.days:
            break
    if not requested and len(entries) < request.days:
        used_ids = {m["museum_id"] for m in entries}
        entries += [m for m in chosen if m["museum_id"] not in used_ids][:request.days - len(entries)]
    if requested and len(chosen) > request.days:
        notes.append("Allow one day per museum. The remaining selections did not fit.")
    entries.sort(key=lambda m: -(number(m.get("latitude")) or 0))
    if not entries:
        return {"source": "hotel-regression", "days": [], "currency": request.currency, "budget": request.budget,
                "notes": notes + ["Choose a museum with available planning data."]}

    ticket_values = [ticket_cost(m["museum_id"]) for m in entries]
    ticket_total = sum(value for value in ticket_values if value is not None)
    hotel_budget = max(0, request.budget - ticket_total)
    cap = hotel_budget / request.days
    rest_by_museum = defaultdict(list)
    for row in (restaurants or []):
        if row.get("museum_id"):
            rest_by_museum[row["museum_id"]].append({
                "id": row.get("restaurant_id"),
                "name": row.get("restaurant_name") or row.get("name"),
                "category": row.get("category"),
                "rating": number(row.get("rating")),
                "distance_km": number(row.get("distance_km")),
            })
    attr_by_museum = defaultdict(list)
    for row in (attractions or []):
        if row.get("museum_id"):
            attr_by_museum[row["museum_id"]].append({
                "id": row.get("attraction_id"),
                "name": row.get("attraction_name") or row.get("name"),
                "category": row.get("activity_subtype") or row.get("category"),
                "rating": number(row.get("rating")),
                "distance_km": number(row.get("distance_km")),
            })

    days = []
    for idx in range(request.days):
        m = entries[min(idx, len(entries) - 1)]
        city = m.get("city") or "Egypt"
        hotel = pick_hotel(m, regressor, rates, cap, rooms, preferences)
        museum_day = idx < len(entries)
        item = {"type": "museum", "id": m["museum_id"], "name": m["museum_name"], "address": m.get("address"),
                "ticket_cost": ticket_values[idx]} if museum_day else {"type": "free", "name": f"Free day in {city}"}
        day_entry = {"day": idx + 1, "city": city, "items": [item], "hotel": hotel}
        if restaurants is not None:
            day_entry["restaurants"] = rest_by_museum.get(m["museum_id"], [])[:3]
        if attractions is not None:
            day_entry["attractions"] = attr_by_museum.get(m["museum_id"], [])[:3]
        days.append(day_entry)
    hotel_total = sum(d["hotel"]["price_per_night"] * rooms for d in days
                      if d["hotel"] and d["hotel"]["price_per_night"] is not None)
    all_prices = all(d["hotel"] and d["hotel"]["price_per_night"] is not None for d in days)
    all_tickets = all(value is not None for value in ticket_values)
    notes.append(f"Hotels are within {MAX_DISTANCE_KM} km of the paired museum, measured in a straight line.")
    if not all_prices:
        notes.append("Some stays have no price or no nearby option within the estimated budget. Check availability and rates before booking.")
    if ticket_total > request.budget:
        notes.append("The estimated tickets alone exceed your budget.")
    if any(coordinates(a) and coordinates(b) and distance_km(coordinates(a), coordinates(b)) > 200
           for a, b in zip(entries, entries[1:])):
        notes.append("This route includes a long transfer between cities. Allow extra time and budget for transport.")
    if not all_tickets:
        notes.append("Ticket estimates are unavailable for some stops in this currency.")
    notes.append("Estimates use two travellers per room, one night per day, stored hotel rates and foreign-adult tickets. Food and transport are separate.")
    cities = ", ".join(dict.fromkeys(d["city"] for d in days))
    return {
        "source": "hotel-regression", "currency": request.currency, "budget": request.budget,
        "summary": f"{request.days}-day trip for {request.travelers} through {cities}.",
        "estimated_hotel_cost": round(hotel_total, 2) if all_prices else None,
        "estimated_ticket_cost": round(ticket_total, 2) if all_tickets else None,
        "remaining_budget": round(request.budget - hotel_total - ticket_total, 2) if all_prices and all_tickets else None,
        "days": days, "notes": notes,
    }
