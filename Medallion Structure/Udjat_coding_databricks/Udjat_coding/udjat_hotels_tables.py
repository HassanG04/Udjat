# Databricks notebook source
# MAGIC %md
# MAGIC **NEW: safe to Run all.** Every table uses `CREATE TABLE IF NOT EXISTS`, so existing tables and their data are never deleted.

# COMMAND ----------

# MAGIC %sql
# MAGIC CREATE VOLUME IF NOT EXISTS udjat.bronze.hotels_raw_data;
# MAGIC CREATE VOLUME IF NOT EXISTS udjat.gold.exports;
# MAGIC CREATE VOLUME IF NOT EXISTS udjat.bronze.serpapi_places;   -- NEW: attractions + restaurants (not named *_raw_data, so the workflow doesn't take it for a museum)

# COMMAND ----------

# MAGIC %sql
# MAGIC CREATE TABLE IF NOT EXISTS udjat.bronze.hotels_raw (
# MAGIC   run_date       DATE,
# MAGIC   museum_id      STRING,
# MAGIC   query          STRING,
# MAGIC   page           INT,
# MAGIC   position       INT,
# MAGIC   check_in_date  DATE,
# MAGIC   check_out_date DATE,
# MAGIC   currency       STRING,
# MAGIC   fetched_at     TIMESTAMP,
# MAGIC   property_token STRING,
# MAGIC   hotel_json     STRING,
# MAGIC   source_file    STRING
# MAGIC );

# COMMAND ----------

# MAGIC %sql
# MAGIC CREATE TABLE IF NOT EXISTS udjat.silver.hotel (
# MAGIC   property_token STRING, name STRING, type STRING, description STRING, link STRING,
# MAGIC   hotel_class INT, overall_rating DOUBLE, reviews INT, location_rating DOUBLE,
# MAGIC   latitude DOUBLE, longitude DOUBLE, check_in_time STRING, check_out_time STRING,
# MAGIC   price_per_night DOUBLE, currency STRING, food STRING, has_breakfast BOOLEAN,   -- NEW
# MAGIC   has_restaurant BOOLEAN, number_beds INT, photo_url STRING, photo_thumb_url STRING,   -- NEW
# MAGIC   updated_at TIMESTAMP
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS udjat.silver.hotel_amenity (
# MAGIC   property_token STRING, amenity STRING
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS udjat.silver.hotel_review_breakdown (
# MAGIC   property_token STRING, topic STRING, total_mentioned INT,
# MAGIC   positive INT, negative INT, neutral INT
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS udjat.silver.hotel_nearby_place (
# MAGIC   property_token STRING, place_name STRING, transport_type STRING, duration STRING
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS udjat.silver.hotel_price_snapshot (
# MAGIC   property_token STRING, museum_id STRING, check_in_date DATE, check_out_date DATE,
# MAGIC   currency STRING, rate_per_night DOUBLE, total_rate DOUBLE, fetched_at TIMESTAMP
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS udjat.silver.museum_hotel_search (
# MAGIC   museum_id STRING, property_token STRING, search_rank INT
# MAGIC );

# COMMAND ----------

# MAGIC %sql
# MAGIC CREATE TABLE IF NOT EXISTS udjat.gold.hotel (
# MAGIC   hotel_id BIGINT GENERATED ALWAYS AS IDENTITY,
# MAGIC   property_token STRING, name STRING, type STRING, hotel_class INT,
# MAGIC   overall_rating DOUBLE, reviews INT, latitude DOUBLE, longitude DOUBLE,
# MAGIC   link STRING, check_in_time STRING, check_out_time STRING,
# MAGIC   price_per_night DOUBLE, currency STRING, food STRING, has_breakfast BOOLEAN,   -- NEW
# MAGIC   has_restaurant BOOLEAN, number_beds INT, photo_url STRING, photo_thumb_url STRING   -- NEW
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS udjat.gold.museum_hotel (
# MAGIC   museum_id STRING, hotel_id BIGINT, distance_km DOUBLE, search_rank INT
# MAGIC );

# COMMAND ----------

# MAGIC %md
# MAGIC ## NEW: places near each museum (attractions + restaurants)
# MAGIC `IF NOT EXISTS` = safe to run again, it never deletes data.

# COMMAND ----------

# MAGIC %sql
# MAGIC CREATE TABLE IF NOT EXISTS udjat.bronze.attractions_raw (
# MAGIC   run_date DATE, museum_id STRING, position INT, place_id STRING,
# MAGIC   place_json STRING, fetched_at TIMESTAMP, source_file STRING
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS udjat.silver.attraction (
# MAGIC   place_id STRING, name STRING, category STRING, latitude DOUBLE, longitude DOUBLE,
# MAGIC   rating DOUBLE, reviews INT, price_level STRING, opening_hours STRING,
# MAGIC   address STRING, description STRING, website STRING, photo_url STRING, updated_at TIMESTAMP
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS udjat.silver.museum_attraction_search (
# MAGIC   museum_id STRING, place_id STRING, position INT
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS udjat.gold.attraction (
# MAGIC   attraction_id BIGINT GENERATED ALWAYS AS IDENTITY,
# MAGIC   place_id STRING, name STRING, category STRING, latitude DOUBLE, longitude DOUBLE,
# MAGIC   rating DOUBLE, reviews INT COMMENT 'number of Google reviews = how visited the place is',
# MAGIC   price_level STRING, opening_hours STRING,
# MAGIC   address STRING, description STRING, website STRING, photo_url STRING
# MAGIC ) COMMENT 'Most visited places near each museum (SerpApi Google Maps)';
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS udjat.gold.museum_attraction (
# MAGIC   museum_id STRING, attraction_id BIGINT, distance_km DOUBLE,
# MAGIC   popularity_rank INT COMMENT '1 = most reviewed attraction near this museum'
# MAGIC );

# COMMAND ----------

# MAGIC %sql
# MAGIC CREATE TABLE IF NOT EXISTS udjat.bronze.restaurants_raw (
# MAGIC   run_date DATE, museum_id STRING, position INT, place_id STRING,
# MAGIC   place_json STRING, fetched_at TIMESTAMP, source_file STRING
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS udjat.silver.restaurant (
# MAGIC   place_id STRING, name STRING, category STRING, latitude DOUBLE, longitude DOUBLE,
# MAGIC   rating DOUBLE, reviews INT, price_level STRING, opening_hours STRING,
# MAGIC   address STRING, description STRING, website STRING, photo_url STRING, updated_at TIMESTAMP
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS udjat.silver.museum_restaurant_search (
# MAGIC   museum_id STRING, place_id STRING, position INT
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS udjat.gold.restaurant (
# MAGIC   restaurant_id BIGINT GENERATED ALWAYS AS IDENTITY,
# MAGIC   place_id STRING, name STRING, category STRING, latitude DOUBLE, longitude DOUBLE,
# MAGIC   rating DOUBLE, reviews INT COMMENT 'number of Google reviews = how visited the place is',
# MAGIC   price_level STRING, opening_hours STRING,
# MAGIC   address STRING, description STRING, website STRING, photo_url STRING
# MAGIC ) COMMENT 'Most reviewed restaurants near each museum (SerpApi Google Maps)';
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS udjat.gold.museum_restaurant (
# MAGIC   museum_id STRING, restaurant_id BIGINT, distance_km DOUBLE,
# MAGIC   popularity_rank INT COMMENT '1 = most reviewed restaurant near this museum'
# MAGIC );

# COMMAND ----------

# MAGIC %md
# MAGIC ## NEW: upgrade the hotel tables you already have (keeps all rows)
# MAGIC Adds the new columns to existing tables. Safe to run again.

# COMMAND ----------

NEW_HOTEL_COLS = {"price_per_night": "DOUBLE", "currency": "STRING", "food": "STRING",
                  "has_breakfast": "BOOLEAN", "has_restaurant": "BOOLEAN", "number_beds": "INT",
                  "photo_url": "STRING", "photo_thumb_url": "STRING"}
for table in ["udjat.silver.hotel", "udjat.gold.hotel"]:
    existing = spark.table(table).columns
    missing = [f"{c} {t}" for c, t in NEW_HOTEL_COLS.items() if c not in existing]
    if missing:
        spark.sql(f"ALTER TABLE {table} ADD COLUMNS ({', '.join(missing)})")
    print(table, "→ added:", missing or "nothing (already up to date)")