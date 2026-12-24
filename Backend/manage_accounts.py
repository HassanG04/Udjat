# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Apply the account schema or provision a named admin from a trusted terminal."""

import argparse
import getpass
import json
import os
from pathlib import Path
import re
import sys

from dotenv import load_dotenv

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
load_dotenv()

from account_store import SQL_FILE, SnapshotStore
from accounts import Registration, create_account, store
from interests import run_training


def apply_schema(sql, execute):
    for statement in map(str.strip, sql.split(";")):
        if not statement:
            continue
        constraint = re.match(r"ALTER TABLE (\S+) ADD CONSTRAINT (\w+) CHECK ", statement)
        if constraint:
            table, name = constraint.groups()
            properties = execute(f"SHOW TBLPROPERTIES {table}", read=True)
            if any(row["key"].lower() == "delta.constraints." + name.lower() for row in properties):
                continue
        execute(statement)


def migrate():
    if isinstance(store, SnapshotStore):
        store.migrate()
        print(f"Snapshot database: {store.path}")
    else:
        store.rows("SELECT museum_id, museum_name, city, artifact_count FROM udjat.gold.museum LIMIT 1")
        apply_schema(SQL_FILE.read_text(encoding="utf-8"), store.execute)
    for view in ("udjat.accounts.users", "udjat.accounts.sessions", "udjat.accounts.history",
                 "udjat.accounts.preferences", "udjat.accounts.trips", "udjat.accounts.interest_models",
                 "udjat.accounts.interest_predictions", "udjat.accounts.destinations",
                 "udjat.accounts.user_forecast", "udjat.analytics.daily_activity",
                 "udjat.analytics.destination_forecast", "udjat.analytics.interest_forecast",
                 "udjat.analytics.model_health", "udjat.analytics.trip_activity"):
        store.rows(f"SELECT COUNT(*) AS row_count FROM {view}")
    for field in ("user_id", "username", "email"):
        if store.rows(f"SELECT {field} FROM udjat.accounts.users GROUP BY {field} HAVING COUNT(*) > 1 LIMIT 1"):
            raise RuntimeError(f"Duplicate account {field}; resolve before enabling authentication.")
    print("Verified account, history, preferences, saved-trip, model and analytics objects. No admin was created.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("migrate")
    commands.add_parser("train-model", help="Train/evaluate next-destination interests from real traveler history")
    admin = commands.add_parser("create-admin")
    for field in ("username", "fname", "lname", "email"):
        admin.add_argument("--" + field, required=True)
    args = parser.parse_args()
    if not isinstance(store, SnapshotStore) and not ((os.getenv("DATABRICKS_HOST") or os.getenv("DATABRICKS_SERVER_HOSTNAME"))
            and (os.getenv("DATABRICKS_WAREHOUSE_ID") or os.getenv("DATABRICKS_HTTP_PATH"))
            and os.getenv("DATABRICKS_TOKEN")):
        parser.exit(2, "Configure the Databricks SQL host, HTTP path or warehouse ID, and server-side token.\n")
    if args.command == "migrate":
        migrate()
    elif args.command == "train-model":
        print(json.dumps(run_training(store), indent=2))
    else:
        password = getpass.getpass("New admin password: ")
        if password != getpass.getpass("Confirm password: "):
            parser.exit(2, "Passwords did not match.\n")
        details = {name: getattr(args, name) for name in ("username", "fname", "lname", "email")}
        try:
            registration = Registration(**details, password=password)
        except ValueError:
            parser.exit(2, "Invalid registration details. Use a 12–128 character password.\n")
        create_account(registration, "admin")
        print(f"Created administrator {registration.username}.")


if __name__ == "__main__":
    main()
