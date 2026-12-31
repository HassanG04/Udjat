# Databricks notebook source
# MAGIC %md
# MAGIC # Grant the Udjat API access to its account tables and reporting views
# MAGIC Run as a Unity Catalog grantor after initializing the account database.
# MAGIC Copy the result of SELECT session_user() from the Azure application's connection.

# COMMAND ----------

API_PRINCIPAL = ""

# COMMAND ----------

import re
from uuid import UUID

principal = API_PRINCIPAL.strip()
if not re.fullmatch(r"[^\s@`]+@[^\s@`]+", principal):
    try:
        UUID(principal)
    except ValueError:
        raise ValueError("Set API_PRINCIPAL to the email or application UUID returned by the Azure connection.") from None

def grant(privileges, object_type, object_name):
    spark.sql(f"GRANT {privileges} ON {object_type} {object_name} TO `{principal}`").collect()
    print(f"Granted {privileges} on {object_name}")

grant("USE CATALOG", "CATALOG", "udjat")
for schema in ("udjat.accounts", "udjat.analytics"):
    grant("USE SCHEMA", "SCHEMA", schema)

for table in ("users", "sessions", "history", "preferences", "trips", "interest_models", "interest_predictions"):
    grant("SELECT, MODIFY", "TABLE", f"udjat.accounts.{table}")

for schema, views in (
    ("accounts", ("destinations", "user_forecast")),
    ("analytics", ("daily_activity", "destination_forecast", "interest_forecast", "model_health", "trip_activity")),
):
    for view in views:
        grant("SELECT", "VIEW", f"udjat.{schema}.{view}")

print("Backend grants applied. Verify access through the live API.")
