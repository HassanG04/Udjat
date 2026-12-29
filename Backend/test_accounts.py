# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Exercise the real route handlers, account statements and forecast views locally."""

import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient

import app
import accounts
import internal_analytics
from account_store import SnapshotStore
from catalog import Catalog


ROOT = Path(__file__).resolve().parents[1]


class AccountsTests(unittest.TestCase):
    def setUp(self):
        tmp = self.enterContext(TemporaryDirectory())
        self.store = SnapshotStore(Path(tmp) / "accounts.db")
        self.store.migrate()
        self.enterContext(patch.object(accounts, "store", self.store))
        self.enterContext(patch.dict(os.environ, UDJAT_SKIP_WARMUP="1", UDJAT_DATA_SOURCE="snapshot"))
        self.enterContext(patch.object(app, "catalog", Catalog(ROOT)))
        self.client = self.enterContext(TestClient(app.create_app(extra_routes=internal_analytics.router)))
        self.data = dict(username="Traveler", fname="Test", lname="Visitor", email="T@Example.test",
                         password="private example for tests")

    def create(self, **changes):
        return self.client.post("/auth/register", json={**self.data, **changes})

    def session(self, identifier="TRAVELER"):
        res = self.client.post("/auth/login", json={"identifier": identifier, "password": self.data["password"]})
        self.assertEqual(res.status_code, 200, res.text)
        return {"Authorization": "Bearer " + res.json()["access_token"]}

    def test_account_lifecycle_and_boundaries(self):
        self.assertEqual(self.client.get("/admin/analytics").status_code, 401)
        invalid = self.create(role="admin")
        self.assertEqual(invalid.status_code, 422)
        self.assertNotIn(self.data["password"], invalid.text)
        invalid = self.create(password="short")
        self.assertNotIn("short", invalid.text)
        self.assertEqual(self.create().status_code, 201)
        self.assertEqual(self.create(username="other").status_code, 409)
        self.assertEqual(self.create(email="other@example.test").status_code, 409)
        session = self.session("t@example.test")
        profile = self.client.get("/me", headers=session)
        self.assertEqual(set(profile.json()), set(accounts.PUBLIC))
        self.assertEqual(profile.json()["role"], "user")
        self.assertIn("no-store", profile.headers["cache-control"])
        self.assertEqual(self.client.get("/admin/analytics", headers=session).status_code, 403)
        user, = self.store.rows("SELECT password_hash FROM udjat.accounts.users")
        self.assertNotEqual(user["password_hash"], self.data["password"])
        row, = self.store.rows("SELECT token_hash FROM udjat.accounts.sessions")
        self.assertEqual(row["token_hash"], accounts.token_digest(session["Authorization"][7:]))
        self.assertEqual(self.client.post("/auth/logout", headers=session).status_code, 204)
        self.assertEqual(self.client.get("/me", headers=session).status_code, 401)
        session = self.session()
        self.store.write("UPDATE udjat.accounts.sessions SET expires_at = 0")
        self.assertEqual(self.client.get("/me", headers=session).status_code, 401)

    def test_identity_isolation_personalized_planner_and_reporting(self):
        self.create()
        self.create(username="another", email="other@example.test")
        session = self.session()
        other = self.session("another")
        self.assertEqual(self.client.get("/me/recommendations", headers=other).json()["source"], "catalog")
        event = {"event_id": str(uuid4()), "museum_id": "graeco_roman", "action": "wishlist"}
        send = lambda body: self.client.post("/me/history", headers=session, json=body)
        self.assertEqual(send(event).status_code, 200)
        self.assertEqual(send(event).status_code, 200)
        self.assertEqual(send({**event, "action": "visit"}).status_code, 409)
        self.assertEqual(send({**event, "museum_id": "unknown"}).status_code, 404)
        self.assertEqual(self.client.get("/me/history", headers=other).json(), [])
        rank = self.client.get("/me/recommendations", headers=session).json()
        self.assertEqual(rank["destinations"][0]["museum_id"], "graeco_roman")
        self.assertAlmostEqual(sum(row["interest_share"] for row in rank["destinations"]), 1)
        params = {"days": 1, "budget": 9000, "currency": "EGP"}
        plan = self.client.post("/me/planner", headers=session, json=params)
        self.assertEqual(plan.status_code, 200, plan.text)
        self.assertEqual(plan.json()["days"][0]["items"][0]["id"], "graeco_roman")
        self.assertLessEqual(plan.json()["days"][0]["hotel"]["distance_km"], 10)
        limited = self.client.post("/me/planner", headers=session, json={**params,"museum_ids":["nubia"]})
        self.assertEqual(limited.json()["days"][0]["items"][0]["id"], "nubia")
        accounts.create_account(accounts.Registration(**{**self.data,"username":"curator","email":"a@b.test"}), "admin")
        analytics = self.client.get("/admin/analytics", headers=self.session("curator")).json()
        daily, = analytics["daily_activity"]
        self.assertEqual((daily["events"], daily["signups"], daily["wishlists"], daily["active_users"]), (1,2,1,1))
        self.assertEqual(analytics["destination_forecast"][0]["museum_id"], "graeco_roman")
        self.assertNotIn("user_id", json.dumps(analytics))

    def test_forecast_learns_transitions_and_forgets_old_history(self):
        for name in ("alpha", "bravo", "charlie"):
            self.create(username=name, email=name+"@example.test")
        users = {r["username"]:r["user_id"] for r in self.store.rows("SELECT * FROM udjat.accounts.users")}
        now = int(time.time())
        def event(name, mid, at):
            self.store.write("INSERT INTO udjat.accounts.history VALUES (:uid,:eid,:mid,'wishlist',:at)",
                             uid=users[name], eid=str(uuid4()), mid=mid, at=at)
        event("charlie", "karnak", now - 1000)
        event("charlie", "nubia", now - 200*86400)
        def score(mid):
            return next(r["interest_share"] for r in accounts.ranking(users["charlie"])["destinations"]
                        if r["museum_id"] == mid)
        before = score("graeco_roman")
        for peer in ("alpha", "bravo"):
            event(peer, "karnak", now-200)
            event(peer, "graeco_roman", now-100)
        self.assertGreater(score("graeco_roman"), before)
        self.assertLess(score("nubia"), score("graeco_roman"))

    def test_preferences_are_owned_and_help_cold_start(self):
        self.create()
        self.create(username="another", email="another@example.test")
        session, other = self.session(), self.session("another")
        self.assertEqual(self.client.get("/preferences/options").status_code, 401)
        options = self.client.get("/preferences/options", headers=session).json()
        preference = {"cities": [options["cities"][0]], "interests": []}
        self.assertEqual(self.client.put("/me/preferences", headers=session, json=preference).status_code, 200)
        rank = self.client.get("/me/recommendations", headers=session).json()
        self.assertEqual(rank["source"], "preferences")
        self.assertEqual(rank["destinations"][0]["city"], preference["cities"][0])
        self.assertEqual(self.client.get("/me/preferences", headers=other).json()["cities"], [])
        self.assertEqual(self.client.put("/me/preferences", headers=session, json={"cities": ["invented"]}).status_code, 422)
        self.assertEqual(self.client.put("/me/preferences", json=preference).status_code, 401)

    def test_save_uses_selected_package_and_planning_mode(self):
        self.create()
        session = self.session()
        request = {"budget": 800, "days": 4, "travelers": 2}
        for route, tier in (("/planner", "premium"), ("/me/planner", "saver")):
            packages = self.client.post(route, headers=session, json=request).json()["packages"]
            expected = next(p for p in packages if p["id"] == tier)
            saved = self.client.post("/me/trips", headers=session, json={
                **request, "package_id": tier, "personalized": route == "/me/planner",
            })
            self.assertEqual(saved.status_code, 201, saved.text)
            self.assertEqual(saved.json()["plan"], expected)
        invalid = self.client.post("/me/trips", headers=session, json={**request, "package_id": "other"})
        self.assertEqual(invalid.status_code, 422)

    def test_saved_trip_cannot_be_read_or_deleted_by_another_user(self):
        self.create()
        self.create(username="another", email="another@example.test")
        session, other = self.session(), self.session("another")
        request = {"title": "Alexandria collection", "budget": 9000, "currency": "EGP", "days": 1, "museum_ids": ["graeco_roman"]}
        response = self.client.post("/me/trips", headers=session, json=request)
        self.assertEqual(response.status_code, 201, response.text)
        trip_id = response.json()["trip_id"]
        self.assertEqual(len(self.client.get("/me/trips", headers=session).json()), 1)
        self.assertEqual(self.client.get("/me/trips", headers=other).json(), [])
        self.assertEqual(self.client.get(f"/me/trips/{trip_id}", headers=other).status_code, 404)
        self.assertEqual(self.client.delete(f"/me/trips/{trip_id}", headers=other).status_code, 404)
        saved = self.client.get(f"/me/trips/{trip_id}", headers=session).json()
        self.assertEqual(saved["plan"]["days"][0]["items"][0]["id"], "graeco_roman")
        self.assertEqual(self.client.delete(f"/me/trips/{trip_id}", headers=session).status_code, 204)
        self.assertEqual(self.client.get(f"/me/trips/{trip_id}", headers=session).status_code, 404)

    def test_admin_model_empty_state_exports_and_unique_active_users(self):
        self.create()
        accounts.create_account(accounts.Registration(**{**self.data, "username": "curator", "email": "admin@example.test"}), "admin")
        session, administrator = self.session(), self.session("curator")
        for route in ("/admin/model", "/admin/dashboard", "/admin/exports/daily_activity"):
            self.assertEqual(self.client.get(route, headers=session).status_code, 403)
            self.assertEqual(self.client.get(route).status_code, 401)
        self.assertEqual(self.client.post("/admin/model/train", headers=session).status_code, 403)
        self.assertEqual(self.client.get("/admin/model", headers=administrator).json()["status"], "not_trained")
        run = self.client.post("/admin/model/train", headers=administrator)
        self.assertEqual(run.status_code, 200, run.text)
        self.assertEqual(run.json()["status"], "insufficient_data")
        self.assertIsNone(run.json()["hit_rate_at_3"])
        for _ in range(2):
            self.client.post("/me/history", headers=session, json={"event_id": str(uuid4()), "museum_id": "gem", "action": "view"})
        report = self.client.get("/admin/dashboard", headers=administrator).json()
        self.assertEqual(report["summary"]["active_travelers"], 1)
        self.assertEqual(report["summary"]["events"], 2)
        self.assertEqual(report["summary"]["total_travelers"], 1)
        first = report["interest_forecast"][0]
        self.assertEqual((first["museum_id"], first["modeled_travelers"]), ("gem", 1))
        self.assertIsNone(first["snapshot_at"])
        for dataset in internal_analytics.EXPORTS:
            export = self.client.get("/admin/exports/" + dataset, headers=administrator)
            self.assertEqual(export.status_code, 200, export.text)
            self.assertIn("no-store", export.headers["cache-control"])
            self.assertNotIn("password_hash", export.text)
            self.assertNotIn("token_hash", export.text)
            self.assertNotIn("@example", export.text)
        self.assertEqual(self.client.get("/admin/exports/users", headers=administrator).status_code, 404)

    def test_malformed_password_digest_fails_closed(self):
        for digest in ("corrupt", "pbkdf2_sha256$600000$xx$invalid", "pbkdf2_sha256$999999999999$a$b"):
            self.assertFalse(accounts.password_matches("password", digest))

    def test_migration_preserves_accounts_and_enforces_unique_identity(self):
        from concurrent.futures import ThreadPoolExecutor
        from fastapi import HTTPException
        registration = accounts.Registration(**self.data)

        def register(_):
            try:
                return accounts.create_account(registration, "user")["role"]
            except HTTPException as error:
                return error.status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertCountEqual(pool.map(register, range(2)), ["user", 409])
        self.store.migrate()
        self.assertEqual(self.store.rows("SELECT role FROM udjat.accounts.users"), [{"role": "user"}])
        self.assertEqual(self.client.get("/me", headers=self.session()).status_code, 200)

    def test_training_publishes_a_complete_snapshot_from_real_stored_events(self):
        # Fixture travelers exist only in the temporary test warehouse.
        import interests
        now = int(time.time())
        mids = ("gem", "karnak", "graeco_roman")
        for user in range(6):
            uid = f"fixture-{user}"
            self.store.write("""INSERT INTO udjat.accounts.users VALUES
                (:uid,:uid,'Test','Traveler',:email,'unused-test-digest','user',:now,0,0)""",
                uid=uid, email=uid+"@example.test", now=now)
            for day in range(25):
                self.store.write("INSERT INTO udjat.accounts.history VALUES (:uid,:eid,:mid,'wishlist',:at)",
                    uid=uid, eid=str(uuid4()), mid=mids[(day+user)%3], at=now-(30-day)*86400+user)
        result = interests.run_training(self.store, now=now)
        self.assertEqual(result["status"], "trained", result)
        self.assertEqual(result["modeled_travelers"], 6)
        rows = self.store.rows("SELECT * FROM udjat.analytics.interest_forecast")
        self.assertTrue(all(r["modeled_travelers"] == 6 for r in rows))
        self.assertAlmostEqual(sum(r["forecast_share"] for r in rows), 1)
        ranked = accounts.ranking("fixture-0")
        self.assertEqual(ranked["source"], "learned_history")
        self.assertEqual(ranked["model_id"], result["model_id"])

    def test_partial_prediction_snapshot_is_not_visible(self):
        import interests
        self.store.write("INSERT INTO udjat.accounts.interest_predictions VALUES ('unfinished','someone','gem',1)")
        self.assertEqual(interests.latest_model(self.store)["status"], "not_trained")
        rows = self.store.rows("SELECT * FROM udjat.analytics.interest_forecast")
        self.assertTrue(all(r["modeled_travelers"] == 0 and r["model_status"] == "not_trained" for r in rows))


if __name__ == "__main__":
    unittest.main()
