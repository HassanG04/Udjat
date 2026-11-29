# Databricks notebook source
import requests, json, datetime as dt
from pyspark.sql import functions as F
from pyspark.sql.window import Window

API_KEY         = dbutils.secrets.get("udjat", "serpapi_key")
RAW_PATH        = "/Volumes/udjat/bronze/hotels_raw_data"
EXPORT_PATH     = "/Volumes/udjat/gold/exports"
CURRENCY        = "EGP"
MAX_PAGES       = 1        # 1 page ≈ 20 hotels per museum
MAX_DISTANCE_KM = 30       # keep only hotels within this distance of the museum

# NEW: places near each museum from Google Maps (SerpApi): most visited attractions + restaurants
COLLECT_PLACES  = True                                   # False = skip (saves 2 searches per museum)
PLACES_RAW_PATH = "/Volumes/udjat/bronze/serpapi_places"
PLACE_KINDS = {
    # kind:        (Google Maps search,    zoom,  keep top, max km from the museum)
    "attraction": ("tourist attractions", "14z", 10,       15),
    "restaurant": ("restaurants",         "15z", 10,       5),
}
FOOD_RE = r"(?i)breakfast|restaurant|room service|\bbar\b|dining|kitchen|buffet|cafe"   # NEW

run_date   = dt.date.today()
check_in   = run_date + dt.timedelta(days=30)
check_out  = check_in + dt.timedelta(days=1)
fetched_at = dt.datetime.now(dt.timezone.utc).isoformat()

print("Searches left:", requests.get("https://serpapi.com/account.json",
      params={"api_key": API_KEY}).json().get("plan_searches_left"))

# COMMAND ----------

museums = (spark.table("udjat.gold.museum")
           .select("museum_id", "museum_name", "city", "latitude", "longitude")   # NEW: lat/long
           # .where("museum_id = 'gem'")      # ← uncomment to test with GEM first
           .collect())
print(len(museums), "museums")

# COMMAND ----------

# MAGIC %md
# MAGIC # 🟤 BRONZE

# COMMAND ----------

for m in museums:
    params = {
        "engine": "google_hotels",
        "q": f"Hotels near {m.museum_name}, {m.city}, Egypt",
        "check_in_date": str(check_in), "check_out_date": str(check_out),
        "currency": CURRENCY, "gl": "eg", "hl": "en", "api_key": API_KEY,
    }
    for page in range(1, MAX_PAGES + 1):
        resp = requests.get("https://serpapi.com/search", params=params, timeout=60).json()
        if "error" in resp:
            print(m.museum_name, "→ ERROR:", resp["error"])
            break

        record = {
            "museum_id": m.museum_id, "query": params["q"], "page": page,
            "check_in_date": str(check_in), "check_out_date": str(check_out),
            "currency": CURRENCY, "fetched_at": fetched_at,
            "properties": resp.get("properties", []),
        }
        path = f"{RAW_PATH}/museum_{m.museum_id}/{run_date}_p{page}.json"
        dbutils.fs.put(path, json.dumps(record, ensure_ascii=False), overwrite=True)
        print(f"{m.museum_name} | page {page} → {len(record['properties'])} hotels")

        token = resp.get("serpapi_pagination", {}).get("next_page_token")
        if not token:
            break
        params["next_page_token"] = token

# COMMAND ----------

raw = (spark.read.option("multiLine", True)
       .json(f"{RAW_PATH}/*/{run_date}_p*.json")
       .withColumn("source_file", F.col("_metadata.file_path")))

exploded = (raw
    .select(F.col("museum_id").cast("string").alias("museum_id"),
            "query", "page", "currency", "source_file",
            F.col("fetched_at").cast("timestamp").alias("fetched_at"),
            F.col("check_in_date").cast("date").alias("check_in_date"),
            F.col("check_out_date").cast("date").alias("check_out_date"),
            F.posexplode("properties").alias("pos", "p"))
    .where("p.property_token IS NOT NULL"))

bronze = exploded.select(
    F.lit(run_date).cast("date").alias("run_date"),
    "museum_id", "query",
    F.col("page").cast("int").alias("page"),
    (F.col("pos") + 1).cast("int").alias("position"),
    "check_in_date", "check_out_date", "currency", "fetched_at",
    F.col("p.property_token").alias("property_token"),
    F.to_json("p").alias("hotel_json"),
    "source_file")

# rerun on the same day → replace that day's rows instead of duplicating
spark.sql(f"DELETE FROM udjat.bronze.hotels_raw WHERE run_date = '{run_date}'")
bronze.write.mode("append").saveAsTable("udjat.bronze.hotels_raw")
print(bronze.count(), "rows written to udjat.bronze.hotels_raw")

# COMMAND ----------

# MAGIC %md
# MAGIC
# MAGIC #⚪ SILVER

# COMMAND ----------

bronze_today = (spark.table("udjat.bronze.hotels_raw")
                .where(F.col("run_date") == F.lit(run_date)))

if bronze_today.limit(1).count() == 0:
    raise Exception(f"No Bronze rows for {run_date}. Run Cells 3 and 4 first.")

# build one JSON schema that covers every hotel row of today (no .rdd needed)
schema_str = spark.sql(f"""
    SELECT schema_of_json_agg(hotel_json) AS s
    FROM udjat.bronze.hotels_raw
    WHERE run_date = '{run_date}'
""").first()["s"]

# turn the JSON text back into columns
props = bronze_today.withColumn("p", F.from_json("hotel_json", schema_str))

def field(path, dtype="string"):
    try:
        props.select(f"p.{path}")
        return F.col(f"p.{path}").cast(dtype)
    except Exception:
        return F.lit(None).cast(dtype)

def list_field(path):
    try:
        props.select(f"p.{path}")
        return F.col(f"p.{path}")
    except Exception:
        return F.array()

def safe_list(path):   # NEW: a list of strings, or an empty list if today's data has no such field
    try:
        props.select(f"p.{path}").schema
        return F.col(f"p.{path}").cast("array<string>")
    except Exception:
        return F.array().cast("array<string>")

token = F.col("property_token")
print(props.count(), "hotel rows read from Bronze")

# COMMAND ----------

# hotel
hotel = (props.select(
        token,
        field("name").alias("name"),
        field("type").alias("type"),
        field("description").alias("description"),
        field("link").alias("link"),
        field("extracted_hotel_class", "int").alias("hotel_class"),
        field("overall_rating", "double").alias("overall_rating"),
        field("reviews", "int").alias("reviews"),
        field("location_rating", "double").alias("location_rating"),
        field("gps_coordinates.latitude", "double").alias("latitude"),
        field("gps_coordinates.longitude", "double").alias("longitude"),
        field("check_in_time").alias("check_in_time"),
        field("check_out_time").alias("check_out_time"),
        # NEW: price per night, food, beds, photo
        field("rate_per_night.extracted_lowest", "double").alias("price_per_night"),
        F.col("currency").alias("currency"),
        safe_list("amenities").alias("_amenities"),
        safe_list("essential_info").alias("_essential"),
        safe_list("images.original_image").alias("_img_full"),
        safe_list("images.thumbnail").alias("_img_thumb"))
    .withColumn("food", F.array_join(F.filter("_amenities", lambda a: a.rlike(FOOD_RE)), ", "))
    .withColumn("food", F.when(F.col("food") == "", None).otherwise(F.col("food")))
    .withColumn("has_breakfast", F.exists("_amenities", lambda a: F.lower(a).contains("breakfast")))
    .withColumn("has_restaurant", F.exists("_amenities", lambda a: F.lower(a).contains("restaurant")))
    .withColumn("_beds", F.regexp_extract(F.coalesce(F.array_join("_essential", " | "), F.lit("")), r"(\d+)\s+beds?\b", 1))
    .withColumn("number_beds", F.when(F.col("_beds") == "", None).otherwise(F.col("_beds").cast("int")))   # vacation rentals only
    .withColumn("photo_url", F.col("_img_full")[0])
    .withColumn("photo_thumb_url", F.coalesce(F.col("_img_thumb")[0], F.col("_img_full")[0]))
    .drop("_amenities", "_essential", "_img_full", "_img_thumb", "_beds")
    .dropDuplicates(["property_token"])
    .withColumn("updated_at", F.current_timestamp()))
hotel.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable("udjat.silver.hotel")   # NEW: overwriteSchema (new columns)

# amenities
amenity = (props.select(token, F.explode_outer(list_field("amenities")).alias("amenity"))
           .where("amenity IS NOT NULL")
           .dropDuplicates())
amenity.write.mode("overwrite").saveAsTable("udjat.silver.hotel_amenity")

# reviews breakdown
reviews = (props.select(token, F.explode_outer(list_field("reviews_breakdown")).alias("r"))
           .where("r IS NOT NULL")
           .select("property_token",
                   F.col("r.name").alias("topic"),
                   F.col("r.total_mentioned").cast("int").alias("total_mentioned"),
                   F.col("r.positive").cast("int").alias("positive"),
                   F.col("r.negative").cast("int").alias("negative"),
                   F.col("r.neutral").cast("int").alias("neutral"))
           .dropDuplicates(["property_token", "topic"]))
reviews.write.mode("overwrite").saveAsTable("udjat.silver.hotel_review_breakdown")

# nearby places
nearby = (props.select(token, F.explode_outer(list_field("nearby_places")).alias("n"))
          .where("n IS NOT NULL")
          .select("property_token",
                  F.col("n.name").alias("place_name"),
                  F.explode_outer("n.transportations").alias("t"))
          .select("property_token", "place_name",
                  F.col("t.type").alias("transport_type"),
                  F.col("t.duration").alias("duration"))
          .dropDuplicates())
nearby.write.mode("overwrite").saveAsTable("udjat.silver.hotel_nearby_place")

# prices (appended to keep history)
prices = props.select(
    token, "museum_id", "check_in_date", "check_out_date", "currency",
    field("rate_per_night.extracted_lowest", "double").alias("rate_per_night"),
    field("total_rate.extracted_lowest", "double").alias("total_rate"),
    "fetched_at")
spark.sql(f"DELETE FROM udjat.silver.hotel_price_snapshot WHERE CAST(fetched_at AS DATE) = '{run_date}'")
prices.write.mode("append").saveAsTable("udjat.silver.hotel_price_snapshot")

# search rank per museum
rank_window = Window.partitionBy("museum_id").orderBy("page", "position")
search = (props
    .withColumn("search_rank", F.row_number().over(rank_window))
    .select("museum_id", token, "search_rank")
    .dropDuplicates(["museum_id", "property_token"]))
search.write.mode("overwrite").saveAsTable("udjat.silver.museum_hotel_search")

print("Silver done")

# COMMAND ----------

# MAGIC %md
# MAGIC # 🟡 GOLD

# COMMAND ----------

# NEW: add the new columns to gold.hotel if they are not there yet (keeps all your data)
NEW_HOTEL_COLS = {"price_per_night": "DOUBLE", "currency": "STRING", "food": "STRING",
                  "has_breakfast": "BOOLEAN", "has_restaurant": "BOOLEAN", "number_beds": "INT",
                  "photo_url": "STRING", "photo_thumb_url": "STRING"}
existing = spark.table("udjat.gold.hotel").columns
missing = [f"{c} {t}" for c, t in NEW_HOTEL_COLS.items() if c not in existing]
if missing:
    spark.sql(f"ALTER TABLE udjat.gold.hotel ADD COLUMNS ({', '.join(missing)})")
    print("gold.hotel: added", missing)

# hotels: new ones get a new hotel_id, existing ones keep theirs
# (hotel_class = the number of stars; latitude/longitude as before)
spark.sql("""
MERGE INTO udjat.gold.hotel g
USING udjat.silver.hotel s
ON g.property_token = s.property_token
WHEN MATCHED THEN UPDATE SET
  name = s.name, type = s.type, hotel_class = s.hotel_class,
  overall_rating = s.overall_rating, reviews = s.reviews,
  latitude = s.latitude, longitude = s.longitude, link = s.link,
  check_in_time = s.check_in_time, check_out_time = s.check_out_time,
  -- NEW: a missing new value never erases the last known one
  price_per_night = coalesce(s.price_per_night, g.price_per_night),
  currency        = coalesce(s.currency, g.currency),
  food            = coalesce(s.food, g.food),
  has_breakfast   = coalesce(s.has_breakfast, g.has_breakfast),
  has_restaurant  = coalesce(s.has_restaurant, g.has_restaurant),
  number_beds     = coalesce(s.number_beds, g.number_beds),
  photo_url       = coalesce(s.photo_url, g.photo_url),
  photo_thumb_url = coalesce(s.photo_thumb_url, g.photo_thumb_url)
WHEN NOT MATCHED THEN INSERT
  (property_token, name, type, hotel_class, overall_rating, reviews,
   latitude, longitude, link, check_in_time, check_out_time,
   price_per_night, currency, food, has_breakfast, has_restaurant, number_beds, photo_url, photo_thumb_url)
VALUES
  (s.property_token, s.name, s.type, s.hotel_class, s.overall_rating, s.reviews,
   s.latitude, s.longitude, s.link, s.check_in_time, s.check_out_time,
   s.price_per_night, s.currency, s.food, s.has_breakfast, s.has_restaurant, s.number_beds, s.photo_url, s.photo_thumb_url)
""")

# museum <-> hotel links, only within MAX_DISTANCE_KM
spark.sql(f"""
INSERT OVERWRITE udjat.gold.museum_hotel
SELECT museum_id, hotel_id, distance_km, search_rank
FROM (
  SELECT s.museum_id, h.hotel_id, s.search_rank,
         ROUND(2 * 6371 * ASIN(SQRT(
           POWER(SIN(RADIANS(h.latitude - m.latitude) / 2), 2) +
           COS(RADIANS(m.latitude)) * COS(RADIANS(h.latitude)) *
           POWER(SIN(RADIANS(h.longitude - m.longitude) / 2), 2))), 2) AS distance_km
  FROM udjat.silver.museum_hotel_search s
  JOIN udjat.gold.hotel  h ON h.property_token = s.property_token
  JOIN udjat.gold.museum m ON m.museum_id      = s.museum_id
)
WHERE distance_km <= {MAX_DISTANCE_KM}
""")

print("Gold done")

# COMMAND ----------

# MAGIC %md
# MAGIC # 🗺️ PLACES NEAR EACH MUSEUM (NEW): attractions + restaurants
# MAGIC One Google Maps search per museum and kind, then the same Bronze → Silver → Gold steps as the hotels.
# MAGIC Places are ranked by number of Google reviews (= how visited they are).

# COMMAND ----------

def collect_places(kind, query, zoom, top_n, max_km):
    raw_dir = f"{PLACES_RAW_PATH}/{kind}"

    # ---- BRONZE: the Google Maps answer as it is, one file per museum
    for m in museums:
        if m.latitude is None or m.longitude is None:
            print(f"{kind} | {m.museum_name} → skipped (no latitude/longitude)")
            continue
        resp = requests.get("https://serpapi.com/search", timeout=60, params={
            "engine": "google_maps", "type": "search", "q": query,
            "ll": f"@{m.latitude},{m.longitude},{zoom}", "hl": "en", "api_key": API_KEY}).json()
        if "error" in resp:
            print(f"{kind} | {m.museum_name} → ERROR: {resp['error']}")
            continue
        record = {"museum_id": m.museum_id, "query": query, "fetched_at": fetched_at,
                  "local_results": resp.get("local_results", [])}
        dbutils.fs.put(f"{raw_dir}/museum_{m.museum_id}/{run_date}.json",
                       json.dumps(record, ensure_ascii=False), overwrite=True)
        print(f"{kind} | {m.museum_name} → {len(record['local_results'])} places")

    raw = (spark.read.option("multiLine", True).json(f"{raw_dir}/*/{run_date}.json")
           .withColumn("source_file", F.col("_metadata.file_path")))
    if "local_results" not in raw.columns:
        print(f"{kind}: no places returned today")
        return
    bronze_rows = (raw
        .select(F.col("museum_id").cast("string").alias("museum_id"),
                F.col("fetched_at").cast("timestamp").alias("fetched_at"), "source_file",
                F.posexplode("local_results").alias("pos", "r"))
        .where("r.place_id IS NOT NULL")
        .select(F.lit(run_date).cast("date").alias("run_date"), "museum_id",
                (F.col("pos") + 1).cast("int").alias("position"),
                F.col("r.place_id").alias("place_id"), F.to_json("r").alias("place_json"),
                "fetched_at", "source_file"))
    spark.sql(f"DELETE FROM udjat.bronze.{kind}s_raw WHERE run_date = '{run_date}'")
    bronze_rows.write.mode("append").saveAsTable(f"udjat.bronze.{kind}s_raw")

    # ---- SILVER: JSON → columns
    schema = spark.sql(f"""SELECT schema_of_json_agg(place_json) AS s FROM udjat.bronze.{kind}s_raw
                           WHERE run_date = '{run_date}'""").first()["s"]
    places = (spark.table(f"udjat.bronze.{kind}s_raw").where(F.col("run_date") == F.lit(run_date))
              .withColumn("r", F.from_json("place_json", schema)))

    def pf(path, dtype="string"):
        try:
            places.select(f"r.{path}").schema
            return F.col(f"r.{path}").cast(dtype)
        except Exception:
            return F.lit(None).cast(dtype)

    def pjson(path):
        try:
            places.select(f"r.{path}").schema
            return F.to_json(F.col(f"r.{path}"))
        except Exception:
            return F.lit(None).cast("string")

    silver_place = (places.select(
            "place_id",
            pf("title").alias("name"),
            pf("type").alias("category"),
            pf("gps_coordinates.latitude", "double").alias("latitude"),
            pf("gps_coordinates.longitude", "double").alias("longitude"),
            pf("rating", "double").alias("rating"),
            pf("reviews", "int").alias("reviews"),
            pf("price").alias("price_level"),                      # e.g. "$$" or "E£200–400"
            pjson("operating_hours").alias("opening_hours"),       # {"monday": "9 AM–5 PM", ...}
            pf("address").alias("address"),
            pf("description").alias("description"),
            pf("website").alias("website"),
            pf("thumbnail").alias("photo_url"))
        .dropDuplicates(["place_id"])
        .withColumn("updated_at", F.current_timestamp()))
    silver_place.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"udjat.silver.{kind}")
    (places.select("museum_id", "place_id", "position").dropDuplicates(["museum_id", "place_id"])
           .write.mode("overwrite").saveAsTable(f"udjat.silver.museum_{kind}_search"))

    # ---- GOLD: place table keeps its ids, link table = top places per museum
    gold_cols = spark.table(f"udjat.gold.{kind}").columns
    missing = [f"{c} STRING" for c in ["price_level", "opening_hours"] if c not in gold_cols]
    if missing:
        spark.sql(f"ALTER TABLE udjat.gold.{kind} ADD COLUMNS ({', '.join(missing)})")
    cols = ["place_id", "name", "category", "latitude", "longitude", "rating", "reviews", "price_level",
            "opening_hours", "address", "description", "website", "photo_url"]
    spark.sql(f"""
    MERGE INTO udjat.gold.{kind} g
    USING udjat.silver.{kind} s
    ON g.place_id = s.place_id
    WHEN MATCHED THEN UPDATE SET
      {", ".join(f"{c} = s.{c}" for c in cols if c not in ("place_id", "photo_url"))},
      photo_url = coalesce(s.photo_url, g.photo_url)
    WHEN NOT MATCHED THEN INSERT ({", ".join(cols)}) VALUES ({", ".join("s." + c for c in cols)})
    """)
    spark.sql(f"""
    INSERT OVERWRITE udjat.gold.museum_{kind}
    WITH near AS (
      SELECT s.museum_id, g.{kind}_id, g.name, g.reviews, g.rating, m.museum_name,
             ROUND(2 * 6371 * ASIN(SQRT(
               POWER(SIN(RADIANS(g.latitude - m.latitude) / 2), 2) +
               COS(RADIANS(m.latitude)) * COS(RADIANS(g.latitude)) *
               POWER(SIN(RADIANS(g.longitude - m.longitude) / 2), 2))), 2) AS distance_km
      FROM udjat.silver.museum_{kind}_search s
      JOIN udjat.gold.{kind}  g ON g.place_id  = s.place_id
      JOIN udjat.gold.museum  m ON m.museum_id = s.museum_id
    ),
    ranked AS (
      SELECT *, ROW_NUMBER() OVER (PARTITION BY museum_id
                                   ORDER BY reviews DESC NULLS LAST, rating DESC NULLS LAST) AS popularity_rank
      FROM near
      WHERE distance_km <= {max_km}
        AND lower(name) NOT LIKE concat('%', lower(trim(split(museum_name, '[(]')[0])), '%')   -- not the museum itself
    )
    SELECT museum_id, {kind}_id, distance_km, popularity_rank
    FROM ranked WHERE popularity_rank <= {top_n}
    """)
    print(f"{kind}: done")

# COMMAND ----------

if COLLECT_PLACES:
    for kind, (query, zoom, top_n, max_km) in PLACE_KINDS.items():
        collect_places(kind, query, zoom, top_n, max_km)

# COMMAND ----------

exports = {
    # bronze
    "bronze_hotels_raw":             "SELECT * FROM udjat.bronze.hotels_raw",
    # silver
    "silver_hotel":                  "SELECT * FROM udjat.silver.hotel",
    "silver_hotel_amenity":          "SELECT * FROM udjat.silver.hotel_amenity",
    "silver_hotel_review_breakdown": "SELECT * FROM udjat.silver.hotel_review_breakdown",
    "silver_hotel_nearby_place":     "SELECT * FROM udjat.silver.hotel_nearby_place",
    "silver_hotel_price_snapshot":   "SELECT * FROM udjat.silver.hotel_price_snapshot",
    "silver_museum_hotel_search":    "SELECT * FROM udjat.silver.museum_hotel_search",
    # gold
    "gold_hotel":                    "SELECT * FROM udjat.gold.hotel",
    "gold_museum_hotel":             "SELECT * FROM udjat.gold.museum_hotel",
    # NEW: places near each museum
    **{f"{layer}_{t}": f"SELECT * FROM udjat.{layer}.{t}"
       for kind in PLACE_KINDS
       for layer, t in [("bronze", f"{kind}s_raw"), ("silver", kind), ("silver", f"museum_{kind}_search"),
                        ("gold", kind), ("gold", f"museum_{kind}")]},
    **{f"gold_museum_{kind}s_full": f"""
        SELECT m.museum_id, m.museum_name, m.city, x.popularity_rank,
               p.{kind}_id, p.name AS {kind}_name, p.category, p.rating, p.reviews, p.price_level,
               p.latitude, p.longitude, x.distance_km, p.address, p.website, p.opening_hours, p.photo_url
        FROM udjat.gold.museum_{kind} x
        JOIN udjat.gold.{kind}  p ON p.{kind}_id  = x.{kind}_id
        JOIN udjat.gold.museum  m ON m.museum_id = x.museum_id
        ORDER BY m.museum_name, x.popularity_rank
    """ for kind in PLACE_KINDS},
    "gold_museum_hotels_full": """
        SELECT m.museum_id, m.museum_name, m.city,
               h.hotel_id, h.name AS hotel_name, h.type, h.hotel_class,
               h.overall_rating, h.reviews, h.latitude, h.longitude, h.link,
               h.check_in_time, h.check_out_time,
               h.price_per_night, h.currency, h.food, h.has_breakfast, h.number_beds, h.photo_url,  -- NEW
               mh.distance_km, mh.search_rank
        FROM udjat.gold.museum_hotel mh
        JOIN udjat.gold.hotel  h ON h.hotel_id  = mh.hotel_id
        JOIN udjat.gold.museum m ON m.museum_id = mh.museum_id
        ORDER BY m.museum_name, mh.distance_km
    """,
}

for name, query in exports.items():
    pdf = spark.sql(query).toPandas()
    pdf.to_csv(f"{EXPORT_PATH}/{name}.csv", index=False, encoding="utf-8-sig")
    print(f"{name}.csv → {len(pdf)} rows")

# COMMAND ----------

# MAGIC %sql
# MAGIC SELECT m.museum_name, m.city, h.name AS hotel, h.hotel_class AS stars, h.overall_rating,
# MAGIC        h.price_per_night, h.currency, h.food, h.number_beds, h.photo_url,
# MAGIC        mh.distance_km, mh.search_rank
# MAGIC FROM udjat.gold.museum_hotel mh
# MAGIC JOIN udjat.gold.hotel  h ON h.hotel_id  = mh.hotel_id
# MAGIC JOIN udjat.gold.museum m ON m.museum_id = mh.museum_id
# MAGIC ORDER BY m.museum_name, mh.distance_km

# COMMAND ----------

# MAGIC %sql
# MAGIC SELECT m.museum_name,
# MAGIC        (SELECT count(*) FROM udjat.gold.museum_hotel h      WHERE h.museum_id = m.museum_id) AS hotels,
# MAGIC        (SELECT count(*) FROM udjat.gold.museum_attraction a WHERE a.museum_id = m.museum_id) AS attractions,
# MAGIC        (SELECT count(*) FROM udjat.gold.museum_restaurant r WHERE r.museum_id = m.museum_id) AS restaurants
# MAGIC FROM udjat.gold.museum m
# MAGIC ORDER BY m.museum_name;