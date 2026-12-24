# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Visitor release checks using temporary accounts and the local catalog."""
import io
import os
from pathlib import Path
import tempfile
import tokenize
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from fastapi.testclient import TestClient

import accounts
import app
import package_release
import protection
from account_store import SnapshotStore


class VisitorTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, UDJAT_SKIP_WARMUP="1", UDJAT_DATA_SOURCE="snapshot",
                                    UDJAT_REDIS_URL=""))
        temp = self.enterContext(tempfile.TemporaryDirectory())
        store = SnapshotStore(Path(temp) / "accounts.sqlite3")
        store.migrate()
        self.enterContext(patch.object(accounts, "store", store))
        self.enterContext(patch.object(app, "catalog", app.Catalog(app.ROOT)))
        self.client = self.enterContext(TestClient(app.create_app()))

    def login(self):
        data = dict(username="Traveler", fname="Test", lname="Visitor", email="test@example.test",
                    password="example test password")
        self.assertEqual(self.client.post("/auth/register", json=data).status_code, 201)
        login = self.client.post("/auth/login", json=dict(identifier=data["username"], password=data["password"]))
        self.assertEqual(login.status_code, 200)
        self.client.headers["Authorization"] = "Bearer " + login.json()["access_token"]

    def test_default_deny_and_hidden_routes(self):
        for router in (app.routes, accounts.router):
            for route in router.routes:
                if route.path in protection.ENTRY:
                    continue
                for method in route.methods:
                    result = self.client.request(method, route.path)
                    self.assertEqual(result.status_code, 401, route.path)
                    self.assertIn("no-store", result.headers["cache-control"])
        for path in ("/docs", "/docs/oauth2-redirect", "/redoc", "/openapi.json"):
            self.assertEqual(self.client.get(path).status_code, 404)
        self.login()
        for path in ("/admin/dashboard", "/admin/exports/daily_activity", "/docs", "/openapi.json"):
            self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(self.client.post("/admin/model/train").status_code, 404)

    def test_pages_and_cors(self):
        origin = "https://udjatweb.z1.web.core.windows.net"
        preflight = self.client.options("/hotels", headers={"Origin": origin,
            "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization"})
        self.assertEqual(preflight.status_code, 200)
        self.login()
        self.assertTrue(any(row["ticket"] for row in self.client.get("/museums").json()))
        page = self.client.get("/hotels", headers={"Origin": origin})
        self.assertEqual(len(page.json()), 50)
        self.assertEqual(page.headers["x-next-offset"], "50")
        self.assertIn("X-Next-Offset", page.headers["access-control-expose-headers"])
        self.assertEqual(self.client.get("/hotels?offset=50&limit=1").json(), app.hotels()[50:51])
        self.assertEqual(self.client.get("/hotels?limit=101").status_code, 422)
        self.assertEqual(self.client.get("/me/history?limit=101").status_code, 422)
        self.assertEqual(self.client.post("/assistant", content=b"a" * 32769).status_code, 413)
        with patch.object(protection, "MAX_RESPONSE", 64):
            self.assertEqual(self.client.get("/hotels").status_code, 413)

    def test_limits_and_expiry(self):
        limits = protection.RateLimits()
        with patch("protection.time.monotonic", return_value=1):
            self.assertTrue(limits.take("test", 1))
            self.assertFalse(limits.take("test", 1))
        with patch("protection.time.monotonic", return_value=62):
            self.assertTrue(limits.take("test", 1))
        self.login()
        for _ in range(15):
            self.assertEqual(self.client.post("/assistant", json={}).status_code, 422)
        self.assertEqual(self.client.post("/planner", json={}).status_code, 429)
        self.assertEqual(self.client.get("/me").status_code, 200)
        for _ in range(10):
            self.assertEqual(self.client.post("/auth/login", json={}).status_code, 422)
        response = self.client.post("/auth/register", json={})
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.headers["Retry-After"], "60")


class PackageTests(unittest.TestCase):
    def test_server_archive(self):
        buffer = io.BytesIO()
        package_release.build(buffer)
        with ZipFile(buffer) as archive:
            names = archive.namelist()
            self.assertIn("Backend/protection.py", names)
            self.assertIn("src/udjat/private_prompts.py", names)
            for name in names:
                self.assertNotRegex(name, r"internal|\.map$|manage_accounts|openapi|prompts\.json|\.env|frontend")
                if name.endswith(".py"):
                    tokens = tokenize.tokenize(io.BytesIO(archive.read(name)).readline)
                    self.assertFalse(any(t.type == tokenize.COMMENT for t in tokens), name)
