"""Generate credential-free Databricks source notebooks from the backend sources."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(__file__).resolve().parent / "Databricks"


def main():
    OUT.mkdir(exist_ok=True)
    config = '''
import re
CATALOG = "udjat"
GOLD_SCHEMA = "gold"
if not all(re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", name) for name in (CATALOG, GOLD_SCHEMA)):
    raise ValueError("Use catalog/schema identifiers, without SQL expressions")
def target_sql(sql):
    for source, target in {"udjat.gold": f"`{CATALOG}`.`{GOLD_SCHEMA}`",
                           "udjat.accounts": f"`{CATALOG}`.`accounts`",
                           "udjat.analytics": f"`{CATALOG}`.`analytics`"}.items():
        sql = sql.replace(source, target)
    return sql
'''
    schema = (ROOT / "Backend/account_schema.sql").read_text(encoding="utf-8")
    initialize = '''# Databricks notebook source
# MAGIC %md
# MAGIC # Initialize Udjat account and analytics infrastructure
# MAGIC Run as a trusted workspace operator. No administrator or sample user is created.
# MAGIC Existing gold data is read only. Existing account tables are retained.

# COMMAND ----------
''' + config + '''
# COMMAND ----------
spark.sql(target_sql("SELECT museum_id,museum_name,city,artifact_count FROM udjat.gold.museum LIMIT 1")).collect()
SCHEMA_SQL = ''' + repr(schema) + '''
for statement in map(str.strip, SCHEMA_SQL.split(";")):
    if not statement:
        continue
    constraint = re.match(r"ALTER TABLE ([^ ]+) ADD CONSTRAINT ([^ ]+) CHECK ", statement)
    if constraint:
        table, name = constraint.groups()
        properties = spark.sql(target_sql(f"SHOW TBLPROPERTIES {table}")).collect()
        if any(row["key"].lower() == "delta.constraints." + name.lower() for row in properties):
            continue
    spark.sql(target_sql(statement)).collect()
for field in ("user_id", "username", "email"):
    duplicates = spark.sql(target_sql(f"SELECT {field} FROM udjat.accounts.users GROUP BY {field} HAVING COUNT(*) > 1 LIMIT 1")).collect()
    if duplicates:
        raise RuntimeError(f"Duplicate account {field}; resolve before enabling login")
for name in ("accounts.users", "accounts.sessions", "accounts.history", "accounts.preferences", "accounts.trips",
             "accounts.interest_models", "accounts.interest_predictions", "analytics.daily_activity",
             "analytics.interest_forecast", "analytics.model_health", "analytics.trip_activity"):
    print(name, spark.sql(target_sql(f"SELECT COUNT(*) AS rows FROM udjat.{name}")).collect()[0]["rows"])
print("Verified infrastructure. No admin accounts were added.")
'''
    (OUT / "01_initialize_accounts.py").write_text(initialize, encoding="utf-8")
    source = (ROOT / "Backend/interests.py").read_text(encoding="utf-8")
    training = '''# Databricks notebook source
# MAGIC %md
# MAGIC # Train and evaluate next-destination interests
# MAGIC Run initialization first. Uses real traveler history and never generates demo users.
# MAGIC This is a job entry point: schedule in Databricks Jobs if ongoing refresh is desired.

# COMMAND ----------
# MAGIC %pip install "scikit-learn>=1.5,<2" "numpy>=1.26,<3"

# COMMAND ----------
dbutils.library.restartPython()

# COMMAND ----------
''' + config + '''
# COMMAND ----------
''' + source + '''
# COMMAND ----------
class SparkStore:
    def rows(self, statement, **params):
        return [row.asDict() for row in spark.sql(target_sql(statement), args=params).collect()]
    def write(self, statement, **params):
        spark.sql(target_sql(statement), args=params).collect()

result = run_training(SparkStore())
print(json.dumps(result, indent=2))
# An insufficient_data result is valid: recommendations continue using rules.
'''
    (OUT / "02_train_interests.py").write_text(training, encoding="utf-8")
    print("Generated Databricks initialization and training notebooks")


if __name__ == "__main__":
    main()
