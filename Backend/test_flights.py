"""Tests for the flight search helpers (no network: SerpApi is replaced by a fake)."""

from datetime import date

import pytest

import flights as F

TODAY = date(2026, 12, 5)
FAKE = {
    "search_metadata": {"google_flights_url": "https://www.google.com/travel/flights?x"},
    "best_flights": [{"flights": [{"departure_airport": {"id": "JED", "time": "2027-01-10 08:15"},
                                   "arrival_airport": {"id": "CAI", "time": "2027-01-10 10:20"},
                                   "airline": "EgyptAir", "flight_number": "MS 640"}],
                      "total_duration": 125, "price": 210}],
    "other_flights": [{"flights": [{"departure_airport": {"id": "JED"}, "arrival_airport": {"id": "RUH"}, "airline": "flynas"},
                                   {"departure_airport": {"id": "RUH"}, "arrival_airport": {"id": "SPX"}, "airline": "flynas"}],
                       "layovers": [{"id": "RUH"}], "total_duration": 300, "price": 160}],
}


def test_airports_prefer_gold_table_then_defaults():
    rows = [{"museum_id": "gem", "airport_code": "SPX", "airport_name": "Sphinx", "is_primary": "false"},
            {"museum_id": "gem", "airport_code": "CAI", "airport_name": "Cairo", "is_primary": True}]
    assert [a["code"] for a in F.airports_for("gem", rows)] == ["CAI", "SPX"]
    assert F.airports_for("karnak", [])[0]["code"] == "LXR"
    assert F.airports_for("unknown", []) == []


@pytest.mark.parametrize("args", [
    ("JE", "2027-01-10", None, 1, "USD"),
    ("JED", "2026-12-01", None, 1, "USD"),
    ("JED", "2027-01-10", "2027-01-01", 1, "USD"),
    ("JED", "2027-01-10", None, 10, "USD"),
    ("JED", "2027-01-10", None, 1, "GBP"),
    ("JED", "not-a-date", None, 1, "USD"),
])
def test_bad_input_is_rejected(args):
    with pytest.raises(F.FlightError):
        F.check_search(*args, today=TODAY)


def test_search_simplifies_sorts_and_caches():
    calls = []
    engine = F.FlightSearch(fetch=lambda p: (calls.append(p), FAKE)[1])
    airports = F.airports_for("gem", [])
    result = engine.search("JED", airports, "2027-01-10", "2027-01-17", 1, "USD")
    assert [f["price"] for f in result["flights"]] == [160, 210]
    assert result["flights"][0]["cheapest"] and result["flights"][0]["stops"] == 1
    assert calls[0]["arrival_id"] == "CAI,SPX" and calls[0]["type"] == "1"
    engine.search("JED", airports, "2027-01-10", "2027-01-17", 1, "USD")
    assert len(calls) == 1


def test_no_results_and_missing_key(monkeypatch):
    engine = F.FlightSearch(fetch=lambda p: {"error": "Google Flights hasn't returned any results"})
    assert engine.search("JED", [{"code": "CAI"}], "2027-01-10")["flights"] == []
    monkeypatch.delenv("SERPAPI_API_KEY", raising=False)
    with pytest.raises(F.FlightError) as err:
        F.FlightSearch().search("JED", [{"code": "CAI"}], "2027-01-10")
    assert err.value.status == 503
