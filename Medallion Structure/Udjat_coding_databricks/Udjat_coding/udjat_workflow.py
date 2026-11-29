# Databricks notebook source
# RUNNER — runs udjat_notebook once for every museum folder in udjat.bronze
catalog  = "udjat"
PIPELINE = "./udjat_notebook"

museum_ids = [r.volume_name[:-len("_raw_data")] for r in spark.sql(f"""
    SELECT volume_name FROM {catalog}.information_schema.volumes
    WHERE volume_schema = 'bronze' AND volume_name LIKE '%\\_raw\\_data'
    ORDER BY volume_name""").collect()]
NOT_MUSEUMS = {"hotels", "attractions", "restaurants"}   # NEW: these *_raw_data volumes hold hotel/place files, not museums
museum_ids = [m for m in museum_ids if m not in NOT_MUSEUMS]
print("Museums found:", museum_ids)

results = []
for m in museum_ids:
    print(f"--- running {m} ---")
    try:
        msg = dbutils.notebook.run(PIPELINE, 3600, {"catalog": catalog, "museum_id": m})
        results.append((m, "OK", msg))
    except Exception as e:
        results.append((m, "FAILED", str(e)[:500]))

display(spark.createDataFrame(results, "museum_id string, status string, message string"))

# COMMAND ----------

# NEW (optional): also refresh hotels + most visited places for all museums.
# Uses about 2 SerpApi searches per museum, so it is off by default.
RUN_HOTELS = False
if RUN_HOTELS:
    dbutils.notebook.run("./udjat_hotels_notebook", 3600)
    print("hotels + attractions refreshed")

# COMMAND ----------

catalog = "udjat"
spark.sql(f"CREATE VOLUME IF NOT EXISTS {catalog}.gold.exports")
out = f"/Volumes/{catalog}/gold/exports"

tables = spark.sql(f"""
    SELECT table_schema, table_name FROM {catalog}.information_schema.tables
    WHERE table_schema IN ('bronze', 'silver', 'gold') AND table_type <> 'VIEW'
    ORDER BY table_schema, table_name""").collect()

for t in tables:
    name = f"{t.table_schema}.{t.table_name}"
    pdf = spark.table(f"{catalog}.{name}").toPandas()
    for c in pdf.columns:                       # lists (e.g. source_museums) -> "gem, nmec"
        if pdf[c].map(lambda v: isinstance(v, (list, tuple))).any():
            pdf[c] = pdf[c].map(lambda v: ", ".join(map(str, v)) if isinstance(v, (list, tuple)) else v)
    pdf.to_csv(f"{out}/{t.table_schema}_{t.table_name}.csv", index=False, encoding="utf-8-sig")
    print("saved", name, len(pdf), "rows")

# COMMAND ----------

# MAGIC %sql
# MAGIC SELECT museum_id, count(*) FROM udjat.silver.subject GROUP BY museum_id ORDER BY museum_id;

# COMMAND ----------

# MAGIC %sql
# MAGIC SELECT * FROM udjat.silver.subject

# COMMAND ----------

import os
out = "/Volumes/udjat/gold/exports"
os.makedirs(out, exist_ok=True)
for t in ["museum", "museum_ticket", "person", "artifact", "person_artifact", "person_media"]:
    pdf = spark.table(f"udjat.gold.{t}").toPandas()
    pdf.to_csv(f"{out}/gold_{t}.csv", index=False, encoding="utf-8-sig")
    print(f"gold_{t}.csv → {len(pdf)} rows")