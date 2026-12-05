"""Live flight search for Udjat (SerpApi Google Flights).

Flights are searched live for each visitor and never stored in Databricks: prices change every hour.
Only the small museum -> airport table (gold.museum_airport) lives in the Gold layer.
Visitors book on Google Flights / the airline site; Udjat never sells tickets or takes payment.
"""

from datetime import date, timedelta
import json
import logging
import os
import re
from threading import Lock
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import urlopen

LOG = logging.getLogger(__name__)
SERPAPI_URL = "https://serpapi.com/search.json"
CACHE_SECONDS = 3 * 3600
CACHE_MAX = 500
MAX_RESULTS = 6
MAX_DAYS_AHEAD = 330
IATA = re.compile(r"^[A-Z]{3}$")

# Used when gold.museum_airport is missing or has no row for a museum, so the feature still works.
# Same content as Data/Gold/gold_museum_airport.csv.
DEFAULT_AIRPORTS = {
    "gem": [("CAI", "Cairo International"), ("SPX", "Sphinx International")],
    "giza_pyramids": [("CAI", "Cairo International"), ("SPX", "Sphinx International")],
    "saqqara": [("CAI", "Cairo International"), ("SPX", "Sphinx International")],
    "egyptian_museum": [("CAI", "Cairo International")],
    "coptic": [("CAI", "Cairo International")],
    "islamic_art": [("CAI", "Cairo International")],
    "nmec": [("CAI", "Cairo International")],
    "graeco_roman": [("HBE", "Borg El Arab International")],
    "karnak": [("LXR", "Luxor International")],
    "luxor_temple": [("LXR", "Luxor International")],
    "luxor_museum": [("LXR", "Luxor International")],
    "valley_of_the_kings": [("LXR", "Luxor International")],
    "deir_el_bahari": [("LXR", "Luxor International")],
    "dendera": [("LXR", "Luxor International")],
    "edfu": [("LXR", "Luxor International"), ("ASW", "Aswan International")],
    "nubia": [("ASW", "Aswan International")],
    "abu_simbel": [("ABS", "Abu Simbel Airport"), ("ASW", "Aswan International")],
}
CURRENCIES = {"USD", "EGP", "EUR"}


class FlightError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def airports_for(museum_id, rows):
    """Airports for one museum, primary first. rows come from gold.museum_airport (may be empty)."""
    mine = [r for r in rows or [] if str(r.get("museum_id")) == museum_id and IATA.match(str(r.get("airport_code", "")).upper())]
    if mine:
        mine.sort(key=lambda r: (not _truthy(r.get("is_primary")), str(r.get("airport_code"))))
        return [{"code": str(r["airport_code"]).upper(), "name": r.get("airport_name") or r["airport_code"],
                 "primary": _truthy(r.get("is_primary"))} for r in mine]
    return [{"code": code, "name": name, "primary": i == 0}
            for i, (code, name) in enumerate(DEFAULT_AIRPORTS.get(museum_id, []))]


def _truthy(value):
    return value is True or str(value).strip().lower() in ("true", "1", "yes")


def check_search(origin, outbound, return_date, adults, currency, today=None):
    """Validate inputs; returns (origin, outbound, return_date) normalised."""
    today = today or date.today()
    origin = (origin or "").strip().upper()
    if not IATA.match(origin):
        raise FlightError(422, "Choose the airport you are flying from (a 3-letter code such as JED).")
    try:
        out_d = date.fromisoformat(outbound)
    except (TypeError, ValueError):
        raise FlightError(422, "Choose a valid departure date.") from None
    if out_d < today or out_d > today + timedelta(days=MAX_DAYS_AHEAD):
        raise FlightError(422, "The departure date must be between today and about 11 months from now.")
    ret_d = None
    if return_date:
        try:
            ret_d = date.fromisoformat(return_date)
        except ValueError:
            raise FlightError(422, "Choose a valid return date.") from None
        if ret_d < out_d:
            raise FlightError(422, "The return date must be after the departure date.")
    if not 1 <= adults <= 9:
        raise FlightError(422, "Travelers must be between 1 and 9.")
    if currency not in CURRENCIES:
        raise FlightError(422, "Currency must be USD, EGP or EUR.")
    return origin, out_d.isoformat(), ret_d.isoformat() if ret_d else None


def _minutes(text):
    return f"{text // 60}h {text % 60}m" if isinstance(text, int) else None


def simplify(data, limit=MAX_RESULTS):
    """Turn a SerpApi Google Flights response into short cards for the website."""
    google_url = (data.get("search_metadata") or {}).get("google_flights_url")
    options = [(o, True) for o in data.get("best_flights") or []] + [(o, False) for o in data.get("other_flights") or []]
    results = []
    for option, best in options:
        legs = option.get("flights") or []
        price = option.get("price")
        if not legs or not isinstance(price, (int, float)):
            continue
        first, last = legs[0], legs[-1]
        airlines = []
        for leg in legs:
            name = leg.get("airline")
            if name and name not in airlines:
                airlines.append(name)
        results.append({
            "airline": " + ".join(airlines) or "Airline",
            "airline_logo": option.get("airline_logo") or first.get("airline_logo"),
            "flight_numbers": [leg.get("flight_number") for leg in legs if leg.get("flight_number")],
            "from_code": (first.get("departure_airport") or {}).get("id"),
            "to_code": (last.get("arrival_airport") or {}).get("id"),
            "depart_time": (first.get("departure_airport") or {}).get("time"),
            "arrive_time": (last.get("arrival_airport") or {}).get("time"),
            "duration_min": option.get("total_duration"),
            "duration": _minutes(option.get("total_duration")),
            "stops": len(legs) - 1,
            "layovers": [l.get("id") or l.get("name") for l in option.get("layovers") or []],
            "price": price,
            "best": best,
            "book_url": google_url,
        })
    results.sort(key=lambda r: r["price"])
    if results:
        results[0]["cheapest"] = True
    return {"flights": results[:limit], "google_flights_url": google_url,
            "price_insights": {k: (data.get("price_insights") or {}).get(k) for k in ("lowest_price", "typical_price_range")}}


class FlightSearch:
    def __init__(self, fetch=None, clock=time.monotonic):
        self._fetch = fetch or self._serpapi
        self._clock = clock
        self._cache = {}
        self._lock = Lock()

    @staticmethod
    def _serpapi(params):
        key = os.getenv("SERPAPI_API_KEY", "").strip()
        if not key:
            raise FlightError(503, "Flight search is not set up yet.")
        try:
            with urlopen(f"{SERPAPI_URL}?{urlencode({**params, 'api_key': key})}", timeout=25) as response:
                return json.load(response)
        except HTTPError as exc:
            LOG.warning("SerpApi flights returned HTTP %s", exc.code)
            raise FlightError(502, "Flight search is busy right now. Try again in a minute.") from exc
        except (URLError, OSError, ValueError) as exc:
            LOG.warning("SerpApi flights unavailable: %s", exc)
            raise FlightError(502, "Flight search is unavailable right now. Try again in a minute.") from exc

    def search(self, origin, airports, outbound, return_date=None, adults=1, currency="USD"):
        if not airports:
            raise FlightError(404, "No airport is set for this site yet.")
        dest = ",".join(a["code"] for a in airports if a["code"] != origin)
        if not dest:
            raise FlightError(422, "You are already at this site's airport.")
        params = {
            "engine": "google_flights", "departure_id": origin, "arrival_id": dest,
            "outbound_date": outbound, "type": "1" if return_date else "2",
            "adults": str(adults), "currency": currency, "hl": "en",
        }
        if return_date:
            params["return_date"] = return_date
        key = tuple(sorted(params.items()))
        now = self._clock()
        with self._lock:
            hit = self._cache.get(key)
            if hit and now - hit[0] < CACHE_SECONDS:
                return hit[1]
        data = self._fetch(params)
        if data.get("error") and not (data.get("best_flights") or data.get("other_flights")):
            result = {"flights": [], "google_flights_url": None, "price_insights": {}}
        else:
            result = simplify(data)
        result.update({"origin": origin, "destinations": dest.split(","), "outbound_date": outbound,
                       "return_date": return_date, "round_trip": bool(return_date),
                       "adults": adults, "currency": currency})
        with self._lock:
            if len(self._cache) >= CACHE_MAX:
                self._cache.pop(min(self._cache, key=lambda k: self._cache[k][0]))
            self._cache[key] = (now, result)
        return result


def make_router(catalog):
    from fastapi import APIRouter, HTTPException, Query

    router = APIRouter(prefix="/flights", tags=["flights"])
    engine = FlightSearch()

    def airport_rows():
        try:
            return catalog.read("museum_airport")
        except Exception:
            return []

    @router.get("/airports/{museum_id}")
    def museum_airports(museum_id: str):
        return airports_for(museum_id, airport_rows())

    @router.get("/search")
    def search_flights(
        origin: str = Query(min_length=3, max_length=3),
        museum_id: str = Query(min_length=1, max_length=80),
        outbound_date: str = Query(max_length=10),
        return_date: str | None = Query(default=None, max_length=10),
        adults: int = 1,
        currency: str = "USD",
    ):
        try:
            origin_c, out_d, ret_d = check_search(origin, outbound_date, return_date, adults, currency.upper())
            return engine.search(origin_c, airports_for(museum_id, airport_rows()), out_d, ret_d, adults, currency.upper())
        except FlightError as exc:
            raise HTTPException(exc.status, str(exc)) from exc

    return router
