# Copyright (c) 2026 Udjat contributors. All rights reserved.
# Databricks notebook source
"""Import the Udjat gold export into an existing Azure Unity Catalog schema."""
import csv
import json
from pathlib import Path
import re

from pyspark.sql import functions as F


# Set both values in the Azure Databricks workspace before running this notebook.
SNAPSHOT = "/Volumes/<catalog>/<schema>/<volume>/udjat_gold_export.csv"
TARGET_SCHEMA = "<catalog>.<schema>"
TABLES = ("artifact", "person", "person_artifact", "museum", "museum_ticket")

if not SNAPSHOT.startswith("/Volumes/") or "<" in SNAPSHOT:
    raise ValueError("Set SNAPSHOT to the CSV in an Azure Unity Catalog volume")
if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*\.[A-Za-z_][A-Za-z0-9_]*", TARGET_SCHEMA):
    raise ValueError("Set TARGET_SCHEMA to an existing catalog.schema")

rows = {table: [] for table in TABLES}
expected = {}
with Path(SNAPSHOT).open(encoding="utf-8-sig", newline="") as stream:
    reader = csv.DictReader(stream)
    if reader.fieldnames != ["source_table", "row_json", "source_row_count"]:
        raise ValueError("Expected the three Udjat export columns")
    for item in reader:
        table = item["source_table"]
        count = int(item["source_row_count"])
        record = json.loads(item["row_json"])
        if table not in TABLES or not isinstance(record, dict) or expected.setdefault(table, count) != count:
            raise ValueError(f"Invalid Udjat row on CSV line {reader.line_num}")
        rows[table].append(record)
if any(not data or len(data) != expected.get(table) for table, data in rows.items()):
    raise ValueError("The Udjat export is incomplete")

pending = {}
for table, data in rows.items():
    fields = set(data[0])
    if any(set(record) != fields for record in data):
        raise ValueError(f"Inconsistent exported columns for {table}")
    sample = {key: next((record[key] for record in data if record[key] is not None), "") for key in fields}
    ddl = F.schema_of_json(F.lit(json.dumps(sample)))
    raw = spark.createDataFrame([(json.dumps(record),) for record in data], "record STRING")
    frame = raw.select(F.from_json("record", ddl, {"mode": "FAILFAST"}).alias("row")).select("row.*")
    name = f"{TARGET_SCHEMA}.{table}"
    if not spark.catalog.tableExists(name):
        pending[name] = frame
        continue
    existing = spark.table(name)
    if set(existing.columns) != fields or not all(dict(existing.dtypes)[key] == dtype for key, dtype in frame.dtypes):
        raise ValueError(f"{name} has a different schema. Choose a clean target schema")
    existing = existing.select(*frame.columns)
    if frame.exceptAll(existing).limit(1).count() or existing.exceptAll(frame).limit(1).count():
        raise ValueError(f"{name} contains a different snapshot. Choose a clean target schema")

for name, frame in pending.items():
    frame.write.format("delta").mode("errorifexists").saveAsTable(name)
    print("Created", name)
print("Verified Udjat source row counts:", expected)
