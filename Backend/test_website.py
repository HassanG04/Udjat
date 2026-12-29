"""Regression checks using the checked-in Databricks exports."""

from pathlib import Path
import unittest
from unittest.mock import patch

import app
from catalog import Catalog
from trip_planner import MAX_DISTANCE_KM, HotelRegressor, _collect_booking_links, build_trip, coordinates, distance_km


class WebsiteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with patch.dict("os.environ", UDJAT_DATA_SOURCE="snapshot"):
            cls.catalog = Catalog(Path(__file__).resolve().parents[1])
        cls.museums = cls.catalog.read("museum")
        cls.tickets = {row["museum_id"]: row for row in cls.catalog.read("museum_ticket")}
        cls.model = HotelRegressor(cls.catalog.read("hotel"))

    def setUp(self):
        self.addCleanup(app.assistant_engine.cache_clear)
        self.addCleanup(app.hotel_model.cache_clear)
        self.enterContext(patch.object(app, "catalog", self.catalog))

    def test_link_tables_supply_museum_tabs(self):
        for get in (app.museum_people, app.museum_hotels):
            rows = get("graeco_roman")
            self.assertTrue(rows)
        self.assertTrue(all("graeco_roman" in p["museum_ids"] for p in app.museum_people("graeco_roman")))
        self.assertTrue(all(h["museum_id"] == "graeco_roman" for h in app.museum_hotels("graeco_roman")))

    def test_assistant_answers_with_evidence(self):
        answer = app.assistant(app.AssistantRequest(question="What is the Dendera Zodiac?"))
        self.assertEqual(answer["status"], "answer")
        self.assertTrue(answer["citations"][0]["quote"])
        self.assertTrue(answer["citations"][0]["sources"])

    def test_itinerary_pairs_museums_with_nearby_hotels(self):
        req = app.PlanRequest(currency="EGP", budget=18000, days=2, travelers=2,
                              museum_ids=["graeco_roman", "nubia"])
        plan = app.planner(req)
        self.assertGreater(self.model.training_rows, 100)
        first, second = plan["days"]
        self.assertNotEqual(first["hotel"]["id"], second["hotel"]["id"])
        by_id = {m["museum_id"]: m for m in self.museums}
        for day in (first, second):
            museum = by_id[day["items"][0]["id"]]
            self.assertLessEqual(distance_km(coordinates(museum), coordinates(day["hotel"])), MAX_DISTANCE_KM)
            self.assertIsNotNone(day["hotel"]["predicted_rating"])
        self.assertIsNone(plan["remaining_budget"])

    def test_budget_and_proximity_are_both_enforced(self):
        museum = next(m for m in self.museums if m["museum_id"] == "graeco_roman")
        close = {"hotel_id": "close", "name": "Close", "latitude": museum["latitude"],
                 "longitude": museum["longitude"], "overall_rating": 4}
        far = {**close, "hotel_id": "far", "latitude": 29.99, "longitude": 31.12}
        model = HotelRegressor([close, far])
        prices = [{"hotel_id": "close", "currency": "EGP", "rate_per_night": 2000},
                  {"hotel_id": "far", "currency": "EGP", "rate_per_night": 10}]
        req = app.PlanRequest(budget=2400, currency="EGP", days=1, travelers=2,
                              museum_ids=["graeco_roman"])
        low_budget = build_trip(req, [museum], self.tickets, model, prices, 1)
        self.assertIsNone(low_budget["days"][0]["hotel"])
        high_budget = build_trip(req.model_copy(update={"budget": 4000}), [museum], self.tickets, model, prices, 1)
        self.assertEqual(high_budget["days"][0]["hotel"]["id"], "close")
        self.assertEqual(high_budget["remaining_budget"], 1200)

    def test_booking_links_keep_all_branches_and_skip_repeated_stops(self):
        venues = [{"name": "Cafe", "menu_url": f"https://example.org/menu/{i}"} for i in range(4)]
        day = {"day": 1, "items": [], "restaurants": venues,
               "attractions": [{"name": "Park", "maps_url": "https://example.org/park"}]}
        links = _collect_booking_links([day, {**day, "day": 2}])
        self.assertEqual([p["booking_url"] for p in links["places"]],
                         [v["menu_url"] for v in venues] + ["https://example.org/park"])

    def test_planner_returns_three_packages_with_booking_links(self):
        req = app.PlanRequest(budget=800, currency="USD", days=3, travelers=2)
        plan = app.planner(req)
        packages = plan.get("packages") or []
        self.assertEqual([pkg["id"] for pkg in packages], ["saver", "balanced", "premium"])
        signatures = {
            tuple((d["items"][0].get("id"), d["hotel"].get("id") if d.get("hotel") else None) for d in pkg["days"])
            for pkg in packages
        }
        self.assertGreaterEqual(len(signatures), 2)
        for pkg in packages:
            self.assertTrue(pkg["single_hotel"])
            self.assertEqual(pkg["hotel_count"], 1)
            links = pkg["booking_links"]
            self.assertEqual(len(links["hotels"]), 1)
            self.assertEqual(len(links["tickets"]), len(pkg["days"]))
            for h in links["hotels"]:
                self.assertTrue(str(h["booking_url"]).startswith(("http://", "https://")))
                self.assertTrue(str(h["maps_url"]).startswith("https://"))
            for t in links["tickets"]:
                self.assertIn(t["booking_url"], ("https://tickets.gem.eg/", "https://egymonuments.com/"))
            for pl in links["places"]:
                if pl["kind"] == "restaurant":
                    self.assertTrue(str(pl["menu_url"]).startswith(("http://", "https://")))

        multi = app.planner(app.PlanRequest(budget=800, currency="USD", days=3, travelers=2, allow_multi_hotel=True))
        self.assertGreater(multi["packages"][1]["hotel_count"], 1)


if __name__ == "__main__":
    unittest.main()
