"""Persistence for account, recommendation and reporting queries."""

from contextlib import closing
import csv
from datetime import date, timedelta
import logging
import math
import os
from pathlib import Path
import re
import sqlite3
import time

from catalog import Catalog, DatabaseUnavailable, database_error_code, identifier
from db_pool import ConnectionPool

ROOT = Path(__file__).resolve().parents[1]
SQL_FILE = Path(__file__).with_name("account_schema.sql")


class Queries:
    def rows(self, sql, **params):
        return self.execute(sql, params, read=True)

    def write(self, sql, **params):
        self.execute(sql, params)


def schema_names():
    gold = os.getenv("UDJAT_SCHEMA", "udjat.gold")
    catalog = gold.split(".")[0]
    names = {"udjat.gold": gold, "udjat.accounts": f"{catalog}.accounts",
             "udjat.analytics": f"{catalog}.analytics"}
    if len(gold.split(".")) != 2:
        raise ValueError("UDJAT_SCHEMA must name a catalog and schema.")
    return {key: identifier(name) for key, name in names.items()}


class DatabricksStore(Queries):
    pool = ConnectionPool(Catalog._connect)

    def set_preferences(self, **params):
        self.write("""MERGE INTO udjat.accounts.preferences AS target
            USING (SELECT :uid AS user_id, :cities AS cities_json,
                          :interests AS interests_json, :now AS updated_at) AS incoming
            ON target.user_id = incoming.user_id
            WHEN MATCHED THEN UPDATE SET cities_json=incoming.cities_json,
                interests_json=incoming.interests_json, updated_at=incoming.updated_at
            WHEN NOT MATCHED THEN INSERT (user_id,cities_json,interests_json,updated_at)
                VALUES (incoming.user_id,incoming.cities_json,incoming.interests_json,incoming.updated_at)""",
            **params)

    def execute(self, sql, params=None, *, read=False):
        for source, target in schema_names().items():
            sql = sql.replace(source, target)
        def work(conn):
            with conn.cursor() as cur:
                cur.execute(sql, params or {})
                return [row.asDict() for row in cur.fetchall()] if read else None

        for attempt in range(3):
            try:
                # Reuse an open connection; only reads are retried on a dropped connection.
                return self.pool.run(work, retry=read)
            except Exception as exc:
                # Retry only conflicts that Delta explicitly rolled back.
                message = str(exc).upper()
                if attempt < 2 and any(code in message for code in (
                    "40001", "DELTA_CONCURRENT_APPEND", "DELTA_CONCURRENT_DELETE",
                    "CONCURRENTAPPENDEXCEPTION", "CONCURRENTDELETEREADEXCEPTION",
                )):
                    time.sleep(0.1 * (attempt + 1))
                    continue
                logging.getLogger(__name__).warning("Account database error (%s)", database_error_code(exc))
                raise DatabaseUnavailable("The account database is unavailable.") from exc


class SnapshotStore(Queries):
    """Persistent SQLite account database for the museum's snapshot mode."""

    def __init__(self, path):
        self.path = Path(path).resolve()

    def set_preferences(self, **params):
        self.write("""INSERT INTO udjat.accounts.preferences (user_id,cities_json,interests_json,updated_at)
            VALUES (:uid,:cities,:interests,:now) ON CONFLICT(user_id) DO UPDATE SET
            cities_json=excluded.cities_json, interests_json=excluded.interests_json,
            updated_at=excluded.updated_at""", **params)

    @staticmethod
    def local_sql(sql):
        for schema in ("gold", "accounts", "analytics"):
            sql = sql.replace(f"udjat.{schema}.", schema + "_")
        return sql

    def connect(self, *, create=False):
        mode = "rwc" if create else "rw"
        db = sqlite3.connect(f"{self.path.as_uri()}?mode={mode}", uri=True, timeout=15)
        db.row_factory = sqlite3.Row
        db.create_function("UNIX_TIMESTAMP", 0, lambda: int(time.time()))
        db.create_function("DATE_FROM_UNIX_DATE", 1, lambda day: (date(1970, 1, 1) + timedelta(days=day)).isoformat())
        db.create_function("FLOOR", 1, math.floor)
        db.create_function("POWER", 2, pow)
        return db

    def execute(self, sql, params=None, *, read=False):
        try:
            with closing(self.connect()) as db, db:
                cursor = db.execute(self.local_sql(sql), params or {})
                return [dict(row) for row in cursor] if read else None
        except sqlite3.OperationalError as exc:
            raise DatabaseUnavailable("Local account database unavailable. Check the snapshot database path and run the migration.") from exc

    def migrate(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        scripts = self.local_sql(SQL_FILE.read_text(encoding="utf-8"))
        checks = dict(re.findall(r"ALTER TABLE (\w+) ADD (CONSTRAINT [^;]+);", scripts))
        with closing(self.connect(create=True)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("""CREATE TABLE IF NOT EXISTS gold_museum
                (museum_id TEXT PRIMARY KEY, museum_name TEXT NOT NULL, city TEXT NOT NULL, artifact_count INTEGER)""")
            # Synchronize only the catalog projection. Traveler data persists across migrations.
            with (ROOT / "Data/Gold/gold_museum.csv").open(encoding="utf-8-sig", newline="") as museums:
                db.execute("DELETE FROM gold_museum")
                db.executemany("""INSERT INTO gold_museum VALUES
                    (:museum_id, :museum_name, :city, :artifact_count)""", csv.DictReader(museums))
            for statement in map(str.strip, scripts.split(";")):
                if not statement or statement.startswith(("CREATE SCHEMA", "ALTER TABLE")):
                    continue
                table = re.match(r"CREATE TABLE IF NOT EXISTS (\w+)", statement)
                if table:
                    statement = statement.partition(" USING DELTA")[0].replace(" STRING ", " TEXT ")
                    if table[1] in checks:
                        statement = statement[:-1] + ", " + checks[table[1]] + ")"
                view = re.match(r"CREATE OR REPLACE VIEW (\w+)", statement)
                if view:
                    db.execute(f"DROP VIEW IF EXISTS {view[1]}")
                    statement = statement.replace("CREATE OR REPLACE VIEW", "CREATE VIEW", 1)
                db.execute(statement)
            for table, fields in (
                ("users", ("user_id",)), ("users", ("username",)), ("users", ("email",)),
                ("sessions", ("token_hash",)), ("history", ("user_id", "event_id")),
                ("preferences", ("user_id",)), ("trips", ("trip_id",)),
                ("interest_models", ("model_id",)),
                ("interest_predictions", ("model_id", "user_id", "museum_id")),
            ):
                name = table + "_" + "_".join(fields)
                db.execute(f"CREATE UNIQUE INDEX IF NOT EXISTS {name} ON accounts_{table} ({','.join(fields)})")


def configured_store():
    if os.getenv("UDJAT_DATA_SOURCE") == "snapshot":
        return SnapshotStore(os.getenv("UDJAT_ACCOUNTS_DB") or ROOT / "Backend/instance/accounts.sqlite3")
    return DatabricksStore()
