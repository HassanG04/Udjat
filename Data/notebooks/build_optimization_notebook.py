# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Build an importable Azure Databricks notebook for Gold data optimization and regression checks."""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
OPT_CORE = HERE.parents[1] / "src" / "udjat" / "data_optimization.py"


def md(text: str) -> dict:
    return {"cell_type": "markdown", "metadata": {}, "source": text.strip().splitlines(True)}


def code(text: str) -> dict:
    return {
        "cell_type": "code",
        "metadata": {},
        "source": text.strip().splitlines(True),
        "execution_count": None,
        "outputs": [],
    }


cells = [
    md("""
# Udjat — Azure Databricks Gold Data Optimization & ML Readiness

Cleans, deduplicates, and engineers ML/NLP features across all four domains in `udjat.gold`:
- **Hotels (`hotel`, `museum_hotel`)** + latest rates from `udjat.silver.hotel_price_snapshot`
- **Restaurants (`restaurant`, `museum_restaurant`)**
- **Activities (`attraction`, `museum_attraction`)**
- **Museums, Artifacts & People (`museum`, `artifact`, `person`)**

Writes optimized Delta tables (`*_optimized`) without overwriting raw source tables until verified.
"""),
    code("""
CATALOG_SCHEMA = "udjat.gold"
SILVER_PRICE_TABLE = "udjat.silver.hotel_price_snapshot"
WRITE_OPTIMIZED_TABLES = False  # Set True after inspecting the validation summary
"""),
    md("## Shared Optimization Core\nEmbeds `src/udjat/data_optimization.py` so this notebook runs standalone on Databricks compute."),
    code(OPT_CORE.read_text(encoding="utf-8")),
    code("""
def read_delta_dicts(table_name: str) -> list[dict]:
    if not spark.catalog.tableExists(table_name):
        return []
    return [row.asDict(recursive=True) for row in spark.table(table_name).collect()]

museums_raw = read_delta_dicts(f"{CATALOG_SCHEMA}.museum")
artifacts_raw = read_delta_dicts(f"{CATALOG_SCHEMA}.artifact")
people_raw = read_delta_dicts(f"{CATALOG_SCHEMA}.person")
hotels_raw = read_delta_dicts(f"{CATALOG_SCHEMA}.hotel")
museum_hotel_raw = read_delta_dicts(f"{CATALOG_SCHEMA}.museum_hotel")
restaurants_raw = read_delta_dicts(f"{CATALOG_SCHEMA}.restaurant")
museum_rest_raw = read_delta_dicts(f"{CATALOG_SCHEMA}.museum_restaurant")
attractions_raw = read_delta_dicts(f"{CATALOG_SCHEMA}.attraction")
museum_attr_raw = read_delta_dicts(f"{CATALOG_SCHEMA}.museum_attraction")

# Merge hotel + museum_hotel links + latest silver price if available
hotel_by_id = {str(r["hotel_id"]): dict(r) for r in hotels_raw}
if spark.catalog.tableExists(SILVER_PRICE_TABLE):
    latest_prices = spark.sql(f\"\"\"
        SELECT h.hotel_id, UPPER(p.currency) AS currency, p.rate_per_night
        FROM {SILVER_PRICE_TABLE} p
        JOIN {CATALOG_SCHEMA}.hotel h ON h.property_token = p.property_token
        WHERE p.rate_per_night > 0 AND UPPER(p.currency) = 'EGP'
        QUALIFY ROW_NUMBER() OVER (PARTITION BY h.hotel_id ORDER BY p.fetched_at DESC, p.check_in_date DESC, p.rate_per_night ASC) = 1
    \"\"\").collect()
    for pr in latest_prices:
        hid = str(pr["hotel_id"])
        if hid in hotel_by_id and not hotel_by_id[hid].get("price_per_night"):
            hotel_by_id[hid]["price_per_night"] = pr["rate_per_night"]
            hotel_by_id[hid]["currency"] = pr["currency"]

combined_hotels = []
for link in museum_hotel_raw:
    hid = str(link["hotel_id"])
    if hid in hotel_by_id:
        combined_hotels.append({**hotel_by_id[hid], **link})
linked_hids = {str(link["hotel_id"]) for link in museum_hotel_raw}
for hid, row in hotel_by_id.items():
    if hid not in linked_hids:
        combined_hotels.append(row)

combined_restaurants = [
    {**next((r for r in restaurants_raw if str(r["restaurant_id"]) == str(l["restaurant_id"])), {}), **l}
    for l in museum_rest_raw
] + [r for r in restaurants_raw if str(r["restaurant_id"]) not in {str(l["restaurant_id"]) for l in museum_rest_raw}]

combined_attractions = [
    {**next((a for a in attractions_raw if str(a["attraction_id"]) == str(l["attraction_id"])), {}), **l}
    for l in museum_attr_raw
] + [a for a in attractions_raw if str(a["attraction_id"]) not in {str(l["attraction_id"]) for l in museum_attr_raw}]

opt_artifacts = optimize_artifacts(artifacts_raw)
opt_people = optimize_people(people_raw)
opt_museums = optimize_museums(museums_raw, opt_artifacts, opt_people)
opt_hotels, opt_museum_hotels = optimize_hotels(combined_hotels, opt_museums)
opt_restaurants, opt_museum_restaurants = optimize_restaurants(combined_restaurants, opt_museums)
opt_attractions, opt_museum_attractions = optimize_attractions(combined_attractions, opt_museums)

summary = {
    "museums": len(opt_museums),
    "artifacts": len(opt_artifacts),
    "people": len(opt_people),
    "hotels_unique": len(opt_hotels),
    "hotels_primary": sum(h["is_primary_listing"] for h in opt_hotels),
    "restaurants_unique": len(opt_restaurants),
    "attractions_unique": len(opt_attractions),
    "attractions_valid": sum(a["is_valid_activity"] for a in opt_attractions),
}
print(json.dumps(summary, indent=2))
"""),
    code("""
if WRITE_OPTIMIZED_TABLES:
    import pandas as pd
    targets = {
        "museum_optimized": opt_museums,
        "artifact_optimized": opt_artifacts,
        "person_optimized": opt_people,
        "hotel_optimized": opt_hotels,
        "museum_hotel_optimized": opt_museum_hotels,
        "restaurant_optimized": opt_restaurants,
        "museum_restaurant_optimized": opt_museum_restaurants,
        "attraction_optimized": opt_attractions,
        "museum_attraction_optimized": opt_museum_attractions,
    }
    for name, records in targets.items():
        if not records:
            continue
        pdf = pd.DataFrame(records)
        spark.createDataFrame(pdf).write.format("delta").mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{CATALOG_SCHEMA}.{name}")
        print(f"Wrote {CATALOG_SCHEMA}.{name}: {len(records)} rows")
else:
    print("Dry run complete. Set WRITE_OPTIMIZED_TABLES = True to materialize Delta tables.")
"""),
]

for idx, cell in enumerate(cells):
    cell["id"] = f"opt-{idx:03d}"

notebook = {
    "cells": cells,
    "nbformat": 4,
    "nbformat_minor": 5,
    "metadata": {
        "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
        "language_info": {"name": "python"},
    },
}
out = HERE / "02_Databricks_Gold_Optimization.ipynb"
out.write_text(json.dumps(notebook, ensure_ascii=False, indent=1), encoding="utf-8")
print("Built", out)
