# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Bounded, read-only Databricks SQL adapter for the demo's Azure workspace."""
from base64 import b64encode
from http.client import HTTPSConnection, HTTPException
import json
import os
import re
from sys import float_info
from threading import Lock
import time
from urllib.parse import urlencode, urlsplit

from .museum_chat import FILES, REQUIRED, _text_fields


def qualified_name(name, parts):
    names = name.split(".")
    if len(names) != parts or any(not re.fullmatch(r"[a-zA-Z_][a-zA-Z0-9_-]*", part) for part in names):
        raise ValueError(f"Use a {parts}-part Unity Catalog name")
    return ".".join(f"`{part}`" for part in names)


class AzureDatabricks:
    def __init__(self):
        raw = os.environ.get("DATABRICKS_HOST", "").strip()
        url = urlsplit(raw if "://" in raw else "https://" + raw)
        self.host = url.hostname
        self.token = os.environ.get("DATABRICKS_TOKEN", "").strip()
        self.client_id = os.environ.get("DATABRICKS_CLIENT_ID", "").strip()
        self.client_secret = os.environ.get("DATABRICKS_CLIENT_SECRET", "").strip()
        self.warehouse = os.environ.get("DATABRICKS_WAREHOUSE_ID", "").strip()
        if (url.scheme != "https" or not self.host or not self.host.endswith(".azuredatabricks.net")
                or url.port not in (None, 443) or url.username is not None or url.password is not None
                or url.path not in ("", "/") or url.query or url.fragment):
            raise ValueError("Set DATABRICKS_HOST to an Azure Databricks workspace URL")
        if self.token and (not self.token.isascii() or any(char.isspace() for char in self.token)):
            raise ValueError("The configured Azure Databricks bearer token is invalid")
        if not self.token and not (self.client_id and self.client_secret):
            raise ValueError("Configure an Azure Databricks service principal or server-side token")
        self.oauth_lock = Lock()
        self.oauth_token, self.oauth_expires = "", 0.0

    def _access_token(self):
        if self.token:
            return self.token
        with self.oauth_lock:
            if time.monotonic() < self.oauth_expires:
                return self.oauth_token
            credentials = b64encode(f"{self.client_id}:{self.client_secret}".encode()).decode("ascii")
            response = self._exchange("POST", "/oidc/v1/token",
                                      urlencode({"grant_type": "client_credentials", "scope": "all-apis"}).encode(),
                                      "Basic " + credentials, "application/x-www-form-urlencoded")
            token, seconds = response.get("access_token"), response.get("expires_in")
            if (not isinstance(token, str) or not token or any(char.isspace() for char in token)
                    or type(seconds) is not int or seconds <= 0):
                raise RuntimeError("Azure Databricks returned an invalid OAuth token response")
            self.oauth_token = token
            self.oauth_expires = time.monotonic() + max(0, seconds - 60)
            return token

    def _exchange(self, method, path, body, authorization, content_type):
        connection = HTTPSConnection(self.host, timeout=25)
        try:
            connection.request(method, path, body, {"Authorization": authorization, "Content-Type": content_type})
            response = connection.getresponse()
            if not 200 <= response.status < 300:
                raise RuntimeError(f"Azure Databricks returned HTTP {response.status}")
            data = response.read(12 * 1024 * 1024 + 1)
            if len(data) > 12 * 1024 * 1024:
                raise RuntimeError("Azure Databricks result exceeds the demo's data limit")
            try:
                result = json.loads(data)
            except (ValueError, UnicodeError) as exc:
                raise RuntimeError("Azure Databricks returned an unreadable response") from exc
            if not isinstance(result, dict):
                raise RuntimeError("Azure Databricks returned an unexpected response")
            return result
        except HTTPException as exc:
            raise RuntimeError("Azure Databricks connection failed") from exc
        finally:
            connection.close()

    def _request(self, method, path, payload=None):
        body = json.dumps(payload).encode() if payload is not None else None
        return self._exchange(method, path, body, f"Bearer {self._access_token()}", "application/json")

    def query(self, sql, *, max_rows=10001):
        if not self.warehouse:
            raise ValueError("Set DATABRICKS_WAREHOUSE_ID for the SQL warehouse")
        path = "/api/2.0/sql/statements/"
        deadline = time.monotonic() + 100
        result = self._request("POST", path, {"warehouse_id": self.warehouse, "statement": sql,
                               "wait_timeout": "10s", "disposition": "INLINE", "format": "JSON_ARRAY",
                               "row_limit": max_rows, "byte_limit": 10 * 1024 * 1024})
        statement = result.get("statement_id", "")
        valid_id = isinstance(statement, str) and re.fullmatch(r"[a-zA-Z0-9-]{1,100}", statement)
        status = result.get("status", {}).get("state")
        while status in {"PENDING", "RUNNING"}:
            if not valid_id or time.monotonic() >= deadline:
                raise RuntimeError("Azure Databricks SQL did not complete in time")
            time.sleep(2)
            result = self._request("GET", path + statement)
            status = result.get("status", {}).get("state")
        if status != "SUCCEEDED":
            raise RuntimeError("Azure Databricks SQL query did not succeed. Check the warehouse, names, and permissions")
        manifest = result.get("manifest", {})
        expected = manifest.get("total_row_count")
        if manifest.get("truncated") or type(expected) is not int or not 0 <= expected <= max_rows:
            raise RuntimeError("Azure Databricks result is truncated. Supply a bounded demo dataset")
        chunk, rows, index = result.get("result") or {}, [], 0
        while True:
            data = chunk.get("data_array", [])
            if (not isinstance(data, list) or chunk.get("row_offset", len(rows)) != len(rows)
                    or len(rows) + len(data) > expected):
                raise RuntimeError("Azure Databricks returned an inconsistent result chunk")
            rows.extend(data)
            next_index = chunk.get("next_chunk_index")
            if next_index is None:
                break
            if not data or not valid_id or next_index != index + 1 or time.monotonic() >= deadline:
                raise RuntimeError("Azure Databricks result chunks could not be read in order")
            index = next_index
            chunk = self._request("GET", f"{path}{statement}/result/chunks/{index}")
        if len(rows) != expected:
            raise RuntimeError("Azure Databricks returned an incomplete result")
        return rows

    def gold_tables(self, schema):
        schema = qualified_name(schema, 2)
        sql = " UNION ALL ".join(
            f"SELECT '{key}', to_json(struct(*), map('ignoreNullFields', 'false')), "
            f"count(*) OVER () FROM {schema}.`{key}`" for key in FILES
        )
        raw_rows = self.query(sql + " LIMIT 10001")
        tables = {key: [] for key in FILES}
        expected = {}
        for name, raw, row_count in raw_rows:
            row = json.loads(raw)
            count = int(row_count)
            if name not in tables or not isinstance(row, dict) or not REQUIRED[name].issubset(row):
                raise ValueError("Azure Databricks gold tables have an unexpected schema")
            if expected.setdefault(name, count) != count:
                raise ValueError("Azure Databricks reported inconsistent row counts")
            tables[name].append(_text_fields(row))
        if any(not rows or len(rows) != expected.get(name) for name, rows in tables.items()) or len(raw_rows) > 10000:
            raise ValueError("Azure Databricks gold data was incomplete or exceeds 10,000 rows")
        return tables

    def hotel_preview(self, table):
        name = qualified_name(table, 3)
        rows = self.query(f"SELECT to_json(struct(*), map('ignoreNullFields', 'false')), "
                          f"count(*) OVER () FROM {name} LIMIT 8", max_rows=8)
        records = [json.loads(raw) for raw, _ in rows]
        columns = list(records[0]) if records else [row[0] for row in self.query(f"SHOW COLUMNS IN {name}")]
        return {"source": table, "total": int(rows[0][1]) if rows else 0,
                "rows": records, "columns": columns}

    def regress(self, endpoint, image, mime_type):
        if not re.fullmatch(r"[a-zA-Z0-9_-]{1,100}", endpoint):
            raise ValueError("Invalid Databricks regressor endpoint name")
        result = self._request("POST", f"/serving-endpoints/{endpoint}/invocations", {
            "dataframe_records": [{"image_base64": image, "mime_type": mime_type}],
        })
        predictions = result.get("predictions")
        if not isinstance(predictions, list) or len(predictions) != 1:
            raise RuntimeError("The regressor must return one prediction per input")
        value = predictions[0]
        if isinstance(value, dict):
            value = value.get("prediction")
        if type(value) not in (float, int) or not -float_info.max <= value <= float_info.max:
            raise RuntimeError("The regressor must return a finite numeric prediction")
        return {"prediction": value}
