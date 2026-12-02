"""Real sklearn fits on test-only interaction fixtures, never production events."""
import json
import unittest

import numpy as np

import interests


class InterestTests(unittest.TestCase):
    def setUp(self):
        self.now = 1800000000
        self.destinations = {mid: {"museum_id": mid, "museum_name": mid, "city": city, "interest": topic, "artifact_count": count}
                             for mid, city, topic, count in [("a", "Cairo", "Museum collections", 5),
                                                            ("b", "Luxor", "Temples", 10),
                                                            ("c", "Luxor", "Temples", 2)]}

    def event(self, uid, mid, at, action="wishlist", eid=None):
        return {"user_id": uid, "museum_id": mid, "occurred_at": at, "action": action, "event_id": eid or f"{uid}-{mid}-{at}"}

    def history(self):
        return [self.event(f"u{user}", "abc"[(day + user) % 3], self.now - (30-day) * 86400 + user)
                for day in range(25) for user in range(6)]

    def test_no_history_does_not_invent_learned_metrics(self):
        artifact, metrics = interests.train([], self.destinations, self.now)
        self.assertIsNone(artifact)
        self.assertEqual(metrics["status"], "insufficient_data")
        self.assertIsNone(metrics["hit_rate_at_3"])
        ranking = interests.recommend(self.destinations, [], self.now)
        self.assertEqual(ranking["source"], "catalog")
        self.assertTrue(all(r["interest_share"] is None for r in ranking["destinations"]))

    def test_forecast_trains_and_evaluates_chronologically(self):
        artifact, metrics = interests.train(self.history(), self.destinations, self.now)
        self.assertEqual(metrics["status"], "trained", metrics)
        self.assertGreater(metrics["validation_rows"], 0)
        rows = interests.examples(self.history(), self.destinations, self.now)
        earlier = [r for r in rows if r["at"] < metrics["cutoff"]]
        later = [r for r in rows if r["at"] >= metrics["cutoff"]]
        self.assertLess(max(r["at"] for r in earlier), min(r["at"] for r in later))
        restored = json.loads(json.dumps(artifact))
        distribution = interests.learned_distribution(restored, rows[-1]["x"])
        self.assertAlmostEqual(sum(distribution.values()), 1)
        self.assertTrue(all(np.isfinite(v) for v in distribution.values()))
        self.assertNotIn("user_id", json.dumps(restored))

    def test_binary_model_numeric_serialization(self):
        events = [self.event(f"u{u}", "ab"[(d+u)%2], self.now - (30-d)*86400+u) for d in range(25) for u in range(6)]
        artifact, metrics = interests.train(events, self.destinations, self.now)
        self.assertEqual(metrics["status"], "trained")
        self.assertEqual(len(artifact["coef"]), 1)
        self.assertAlmostEqual(sum(interests.learned_distribution(artifact, {"last:a": 1}).values()), 1)

    def test_history_features_never_include_the_current_target(self):
        events = [self.event("u", "a", self.now-20), self.event("u", "b", self.now-10)]
        rows = interests.examples(events, self.destinations, self.now)
        self.assertEqual(len(rows), 1)
        self.assertIn("place:a", rows[0]["x"])
        self.assertNotIn("place:b", rows[0]["x"])

    def test_repeat_views_future_and_expired_events_do_not_bias_training(self):
        first = self.event("u", "a", self.now-100, action="view")
        events = [first, self.event("u", "a", self.now-50, action="view"),
                  self.event("u", "b", self.now+1), self.event("u", "c", self.now-interests.HORIZON-1)]
        self.assertEqual(interests.eligible_events(events, self.destinations, self.now), [first])

    def test_new_user_preferences_and_explanations(self):
        result = interests.recommend(self.destinations, [], self.now, preferences={"cities": ["Luxor"]})
        self.assertEqual(result["source"], "preferences")
        self.assertEqual(result["destinations"][0]["city"], "Luxor")
        self.assertIn("Matches a city you selected", result["destinations"][0]["reasons"])

    def test_unknown_places_do_not_become_recommendations(self):
        self.assertEqual(interests.eligible_events([self.event("u", "invented", self.now)], self.destinations, self.now), [])

    def test_tied_timestamp_view_does_not_leak_target(self):
        events = [self.event("u", "a", self.now-20), self.event("u", "b", self.now-10, "view", "aaa"),
                  self.event("u", "b", self.now-10, "wishlist", "zzz")]
        row, = interests.examples(events, self.destinations, self.now)
        self.assertNotIn("place:b", row["x"])


if __name__ == "__main__":
    unittest.main()
