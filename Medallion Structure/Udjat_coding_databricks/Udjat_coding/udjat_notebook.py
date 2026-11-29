# Databricks notebook source
# MAGIC %md
# MAGIC # Bronze Layer

# COMMAND ----------

dbutils.widgets.text("catalog", "udjat")
dbutils.widgets.text("museum_id", "gem")
dbutils.widgets.text("ticket_file", "/Volumes/udjat/bronze/gem_raw_data/museums_prices_locations.csv")

catalog     = dbutils.widgets.get("catalog")
museum_id   = dbutils.widgets.get("museum_id").strip().lower()
ticket_file = dbutils.widgets.get("ticket_file")
landing_path = f"/Volumes/{catalog}/bronze/{museum_id}_raw_data"

print("Running for:", museum_id, "| folder:", landing_path)
spark.sql(f"USE CATALOG {catalog}")

# COMMAND ----------

import re
from pyspark.sql import functions as F
from pyspark.sql.window import Window
from pyspark.sql.types import StructType, StructField, IntegerType, BooleanType

def write_museum_slice(df, table):
    if spark.catalog.tableExists(table):
        (df.write.format("delta").mode("overwrite")
           .option("replaceWhere", f"museum_id = '{museum_id}'")
           .option("mergeSchema", "true")            # NEW: lets new columns (photo override) be added
           .saveAsTable(table))
    else:
        df.write.format("delta").mode("overwrite").saveAsTable(table)
    print(f"{table}: {spark.table(table).filter(F.col('museum_id') == museum_id).count()} rows for {museum_id}")

# COMMAND ----------

EXPECTED_COLUMNS = {
    "raw": ["subject", "about"],
    "parameters": ["type", "name", "date_of_birth", "date_of_death", "role", "dynasty", "reign_text", "about",
                   "artifact_type", "creator", "creation_date_text", "material", "findspot"],
    "facts": ["subject", "type", "dynasty", "role", "date_of_birth", "date_of_death", "reign_text",
              "artifact_type", "creator", "creation_date_text", "material", "findspot", "about_override", "web_sources",
              "photo_url", "photo_credit"],   # NEW: optional, a photo your team chooses (wins over Wikipedia)
}

def to_snake(name):
    return re.sub(r"[^0-9a-zA-Z]+", "_", name).strip("_").lower()

def read_museum_file(kind):
    path = f"{landing_path}/*_{kind}.csv"          # matches e.g. grand_egyptian_museum_raw.csv
    files = [f.name for f in dbutils.fs.ls(landing_path) if f.name.endswith(f"_{kind}.csv")]
    if len(files) != 1:
        raise ValueError(f"Expected exactly 1 file ending with _{kind}.csv in {landing_path}, found: {files}")
    df = (spark.read
          .option("header", True)
          .option("multiLine", True)     # raw "About" text spans many lines
          .option("quote", '"')
          .option("escape", '"')
          .option("encoding", "UTF-8")
          .option("inferSchema", False)  # keep everything as text in Bronze
          .csv(path)
          .select("*", F.col("_metadata.file_path").alias("_source_file")))
    df = df.toDF(*[c if c == "_source_file" else to_snake(c) for c in df.columns])

    expected = EXPECTED_COLUMNS[kind]
    for c in expected:                   # a museum file missing a column -> add it as NULL
        if c not in df.columns:
            print(f"WARNING {kind}: column '{c}' missing, filled with NULL")
            df = df.withColumn(c, F.lit(None).cast("string"))

    return df.select(F.lit(museum_id).alias("museum_id"),
                     *[F.col(c).cast("string") for c in expected],
                     "_source_file",
                     F.current_timestamp().alias("_ingested_at"))

# COMMAND ----------

raw_df    = read_museum_file("raw")
params_df = read_museum_file("parameters")
facts_df  = read_museum_file("facts")
print("raw:", raw_df.count(), " parameters:", params_df.count(), " facts:", facts_df.count())

# COMMAND ----------

write_museum_slice(raw_df,    "bronze.raw")
write_museum_slice(params_df, "bronze.parameters")
write_museum_slice(facts_df,  "bronze.facts")

# COMMAND ----------

# CELL 4b — Bronze: the ticket / location file (all museums, loaded as it is, all text)
TICKET_COLUMNS = ["museum_id", "museum_name", "city", "governorate", "country", "address", "latitude", "longitude",
                  "currency", "egyptian_adult", "egyptian_student", "foreign_adult", "foreign_student",
                  "price_note", "price_source_url", "last_checked"]

ticket_raw = (spark.read
              .option("header", True).option("multiLine", True)
              .option("quote", '"').option("escape", '"')
              .option("encoding", "UTF-8").option("inferSchema", False)
              .csv(ticket_file)
              .select("*", F.col("_metadata.file_path").alias("_source_file")))
ticket_raw = ticket_raw.toDF(*[c if c == "_source_file" else to_snake(c) for c in ticket_raw.columns])

missing = [c for c in TICKET_COLUMNS if c not in ticket_raw.columns]
if missing:
    raise ValueError(f"The ticket file is missing these columns: {missing}")

ticket_bronze = ticket_raw.select(*[F.col(c).cast("string") for c in TICKET_COLUMNS],
                                  "_source_file", F.current_timestamp().alias("_ingested_at"))

# every museum we load must exist in the ticket file (gold.artifact has a foreign key to gold.museum)
if ticket_bronze.filter(F.trim(F.lower("museum_id")) == museum_id).count() == 0:
    raise ValueError(f"museum_id '{museum_id}' is not in the ticket file — add a row for it first")

# one shared file -> the whole table is replaced on every run
(ticket_bronze.write.format("delta").mode("overwrite")
    .option("overwriteSchema", "true").saveAsTable("bronze.museum_reference"))
print("bronze.museum_reference:", spark.table("bronze.museum_reference").count(), "museums")

# COMMAND ----------

display(dbutils.fs.ls(landing_path))

# COMMAND ----------

# MAGIC %md
# MAGIC # Silver Layer

# COMMAND ----------

def bronze(table):
    return spark.table(f"bronze.{table}").filter(F.col("museum_id") == museum_id)

facts_b, params_b, raw_b = bronze("facts"), bronze("parameters"), bronze("raw")

# COMMAND ----------

NULL_TOKENS = ["", "nan", "null", "none", "n/a", "na", "unknown", "not available", "-", "?"]
TECH_COLS = {"museum_id", "_source_file", "_ingested_at"}

def clean_text(col_name, keep_newlines=False):
    c = F.col(col_name)
    if not keep_newlines:
        c = F.regexp_replace(c, r"\s+", " ")
    c = F.trim(c)
    c = F.regexp_replace(c, r"(?<=[0-9A-Z])\s*\?\s*(?=[0-9])", "–")
    return F.when(F.lower(c).isin(NULL_TOKENS), F.lit(None)).otherwise(c)

def clean_df(df, keep_newlines=()):
    return df.select(*[F.col(c) if c in TECH_COLS else clean_text(c, c in keep_newlines).alias(c)
                       for c in df.columns])

def dedupe(df, key):   # same subject twice in a file -> keep the latest
    w = Window.partitionBy("museum_id", key).orderBy(F.col("_ingested_at").desc())
    return df.withColumn("_rn", F.row_number().over(w)).filter("_rn = 1").drop("_rn")

facts  = dedupe(clean_df(facts_b), "subject")
params = dedupe(clean_df(params_b), "name")
raw    = dedupe(clean_df(raw_b, keep_newlines=("about",)), "subject")

# COMMAND ----------

f, p, r = facts.alias("f"), params.alias("p"), raw.alias("r")
joined = (f.join(p, F.col("f.subject") == F.col("p.name"), "full_outer")
           .join(r, F.coalesce(F.col("f.subject"), F.col("p.name")) == F.col("r.subject"), "left"))

def pick(c):
    return F.coalesce(F.col(f"f.{c}"), F.col(f"p.{c}"))

first_paragraph = F.trim(F.split(F.col("r.about"), r"\n\s*\n").getItem(0))

merged = joined.select(
    F.lit(museum_id).alias("museum_id"),
    F.coalesce(F.col("f.subject"), F.col("p.name")).alias("subject_name"),
    pick("type").alias("raw_type"),
    F.when(pick("type") == "1", "person").when(pick("type") == "0", "artifact").alias("subject_type"),
    pick("dynasty").alias("dynasty"),
    pick("role").alias("role"),
    pick("date_of_birth").alias("birth_text"),
    pick("date_of_death").alias("death_text"),
    pick("reign_text").alias("reign_text"),
    pick("artifact_type").alias("artifact_type"),
    pick("creator").alias("creator"),
    pick("creation_date_text").alias("creation_date_text"),
    pick("material").alias("material"),
    pick("findspot").alias("findspot"),
    F.coalesce(F.col("f.about_override"), F.col("p.about"), first_paragraph).alias("about_short"),
    F.when(F.col("f.about_override").isNotNull(), "curated")
     .when(F.col("p.about").isNotNull(), "parameters")
     .when(F.col("r.about").isNotNull(), "raw_first_paragraph").alias("about_source"),
    F.col("r.about").alias("about_full"),
    F.col("f.web_sources").alias("source_notes"),
    F.expr("regexp_extract_all(f.web_sources, 'https?://[^ ]+', 0)").alias("source_urls"),
    F.col("f.photo_url").alias("photo_url_override"),        # NEW
    F.col("f.photo_credit").alias("photo_credit_override"),  # NEW
)

# COMMAND ----------

rejects = (merged.filter(F.col("subject_name").isNull() | F.col("subject_type").isNull())
    .select("museum_id", "subject_name", "raw_type",
            F.when(F.col("subject_name").isNull(), "missing_subject_name")
             .otherwise(F.concat(F.lit("unknown_type: "), F.coalesce("raw_type", F.lit("NULL")))).alias("reject_reason"),
            F.current_timestamp().alias("_rejected_at")))

good = merged.filter(F.col("subject_name").isNotNull() & F.col("subject_type").isNotNull()).drop("raw_type")
print("good:", good.count(), " rejected:", rejects.count())

# COMMAND ----------

PERSON_ONLY   = ["role", "birth_text", "death_text", "reign_text"]
ARTIFACT_ONLY = ["artifact_type", "creator", "creation_date_text", "material", "findspot"]
for c in PERSON_ONLY:
    good = good.withColumn(c, F.when(F.col("subject_type") == "person", F.col(c)))
for c in ARTIFACT_ONLY:
    good = good.withColumn(c, F.when(F.col("subject_type") == "artifact", F.col(c)))

# COMMAND ----------

# CELL 13 — Quality flag + completeness score (dates stay as text, nothing is parsed)
issues = F.array(
    F.when(F.col("about_short").isNull(), F.lit("missing_about")),
)

PERSON_FIELDS   = ["dynasty", "role", "birth_text", "death_text", "about_short"]
ARTIFACT_FIELDS = ["dynasty", "artifact_type", "creator", "creation_date_text", "material", "findspot", "about_short"]

def pct_filled(cols):
    return F.round(sum(F.when(F.col(c).isNotNull(), 1).otherwise(0) for c in cols) * 100.0 / len(cols), 1)

silver = (good
    .withColumn("dq_issues", F.filter(issues, lambda x: x.isNotNull()))
    .withColumn("completeness_pct", F.when(F.col("subject_type") == "person", pct_filled(PERSON_FIELDS))
                                     .otherwise(pct_filled(ARTIFACT_FIELDS)).cast("double"))
    .withColumn("_processed_at", F.current_timestamp())
    .select("museum_id", "subject_name", "subject_type", "dynasty", "role",
            "birth_text", "death_text", "reign_text",
            "artifact_type", "creator", "creation_date_text",
            "material", "findspot", "about_short", "about_source", "about_full",
            "source_notes", "source_urls", "photo_url_override", "photo_credit_override",   # NEW
            "dq_issues", "completeness_pct", "_processed_at"))

# COMMAND ----------

profile_cols = ["dynasty", "role", "birth_text", "death_text", "reign_text", "artifact_type", "creator",
                "creation_date_text", "material", "findspot", "about_short"]
display(silver.groupBy("subject_type").agg(
    F.count("*").alias("rows"),
    *[F.sum(F.col(c).isNull().cast("int")).alias(f"null_{c}") for c in profile_cols]))
display(silver.filter(F.size("dq_issues") > 0)
              .select("subject_name", "dq_issues", "birth_text", "death_text", "creation_date_text"))

# COMMAND ----------

write_museum_slice(silver,  "silver.subject")
write_museum_slice(rejects, "silver.subject_rejects")

# COMMAND ----------

# CELL 15b — Silver: clean the ticket / location file (numbers as numbers, fake nulls -> NULL)
ref_b = spark.table("bronze.museum_reference")
PRICE_COLS = ["egyptian_adult", "egyptian_student", "foreign_adult", "foreign_student"]

museum_reference = (dedupe(clean_df(ref_b), "museum_id")
    .select(F.lower(F.trim("museum_id")).alias("museum_id"),
            "museum_name", "city", "governorate", "country", "address",
            F.expr("try_cast(latitude AS DOUBLE)").alias("latitude"),
            F.expr("try_cast(longitude AS DOUBLE)").alias("longitude"),
            F.upper("currency").alias("currency"),
            *[F.expr(f"try_cast(regexp_replace({c}, ',', '') AS INT)").alias(c) for c in PRICE_COLS],
            "price_note", "price_source_url",
            F.expr("to_date(try_to_timestamp(last_checked))").alias("last_checked"),
            F.current_timestamp().alias("_processed_at"))
    .filter(F.col("museum_id").isNotNull()))

display(museum_reference)
(museum_reference.write.format("delta").mode("overwrite")
    .option("overwriteSchema", "true").saveAsTable("silver.museum_reference"))
print("silver.museum_reference:", spark.table("silver.museum_reference").count(), "museums")

# COMMAND ----------

# MAGIC %sql
# MAGIC SELECT * FROM udjat.silver.subject ORDER BY subject_type DESC, subject_name;

# COMMAND ----------

# MAGIC %md
# MAGIC # Gold Layer

# COMMAND ----------

# MAGIC %sql
# MAGIC -- CELL 1 — Gold uses the same catalog + museum_id widgets as Python cell 1
# MAGIC USE CATALOG IDENTIFIER(:catalog);

# COMMAND ----------

# MAGIC %sql
# MAGIC -- CELL 2 — Create the 5 Gold tables (safe to re-run)
# MAGIC -- PRIMARY / FOREIGN KEYs need Unity Catalog. Databricks records them but does not enforce them,
# MAGIC -- so the checks in cell 9 make sure they really hold. Databricks has no UNIQUE constraint:
# MAGIC -- (museum_id, artifact_key) and person_key stay unique because cells 5 and 6 MERGE on them.
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS gold.museum (
# MAGIC   museum_id      STRING NOT NULL,
# MAGIC   museum_name    STRING,
# MAGIC   city           STRING,
# MAGIC   governorate    STRING,
# MAGIC   country        STRING,
# MAGIC   address        STRING,
# MAGIC   latitude       DOUBLE,
# MAGIC   longitude      DOUBLE,
# MAGIC   person_count   INT,
# MAGIC   artifact_count INT,
# MAGIC   last_loaded_at TIMESTAMP,                    -- NULL = this museum's files were not loaded yet
# MAGIC   photo_url       STRING,                      -- NEW: photo from Wikipedia
# MAGIC   photo_thumb_url STRING,                      -- NEW: small version for cards
# MAGIC   photo_credit    STRING,                      -- NEW: photographer / author (show it with the photo)
# MAGIC   photo_license   STRING,                      -- NEW: e.g. CC BY-SA 4.0, Public domain
# MAGIC   photo_page      STRING,                      -- NEW: Wikimedia Commons page of the photo
# MAGIC   CONSTRAINT pk_museum PRIMARY KEY (museum_id)
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS gold.museum_ticket (
# MAGIC   museum_id        STRING NOT NULL,
# MAGIC   currency         STRING,
# MAGIC   egyptian_adult   INT,
# MAGIC   egyptian_student INT,
# MAGIC   foreign_adult    INT,
# MAGIC   foreign_student  INT,
# MAGIC   price_note       STRING,
# MAGIC   price_source_url STRING,
# MAGIC   last_checked     DATE,
# MAGIC   CONSTRAINT pk_museum_ticket PRIMARY KEY (museum_id),
# MAGIC   CONSTRAINT fk_ticket_museum FOREIGN KEY (museum_id) REFERENCES gold.museum
# MAGIC );
# MAGIC
# MAGIC -- person_id / artifact_id are numbers given automatically (1, 2, 3 ...). Gaps are normal.
# MAGIC CREATE TABLE IF NOT EXISTS gold.person (
# MAGIC   person_id      BIGINT NOT NULL GENERATED ALWAYS AS IDENTITY,
# MAGIC   person_key     STRING NOT NULL,             -- readable, e.g. 'tutankhamun'
# MAGIC   person_name    STRING,
# MAGIC   role           STRING,
# MAGIC   dynasty        STRING,
# MAGIC   birth_text     STRING,                      -- text as in the source, NULL if not known
# MAGIC   death_text     STRING,
# MAGIC   reign_text     STRING,
# MAGIC   about          STRING,
# MAGIC   sources        STRING,                      -- 'Reign: https://...' from the facts file, or 'unknown'
# MAGIC   source_museums ARRAY<STRING>,               -- museums whose files mention this person (a list, not a key)
# MAGIC   updated_at     TIMESTAMP,
# MAGIC   photo_url       STRING,                      -- NEW: photo from Wikipedia
# MAGIC   photo_thumb_url STRING,                      -- NEW: small version for cards
# MAGIC   photo_credit    STRING,                      -- NEW: photographer / author (show it with the photo)
# MAGIC   photo_license   STRING,                      -- NEW: e.g. CC BY-SA 4.0, Public domain
# MAGIC   photo_page      STRING,                      -- NEW: Wikimedia Commons page of the photo
# MAGIC   CONSTRAINT pk_person PRIMARY KEY (person_id)
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS gold.artifact (
# MAGIC   artifact_id        BIGINT NOT NULL GENERATED ALWAYS AS IDENTITY,
# MAGIC   artifact_key       STRING NOT NULL,         -- readable, e.g. 'mask_of_tutankhamun' (unique within a museum)
# MAGIC   museum_id          STRING NOT NULL,
# MAGIC   artifact_name      STRING,
# MAGIC   artifact_type      STRING,
# MAGIC   dynasty            STRING,
# MAGIC   creator            STRING,
# MAGIC   creation_date_text STRING,                  -- text as in the source, NULL if not known
# MAGIC   material           STRING,
# MAGIC   findspot           STRING,
# MAGIC   about              STRING,
# MAGIC   sources            STRING,
# MAGIC   updated_at         TIMESTAMP,
# MAGIC   photo_url       STRING,                      -- NEW: photo from Wikipedia
# MAGIC   photo_thumb_url STRING,                      -- NEW: small version for cards
# MAGIC   photo_credit    STRING,                      -- NEW: photographer / author (show it with the photo)
# MAGIC   photo_license   STRING,                      -- NEW: e.g. CC BY-SA 4.0, Public domain
# MAGIC   photo_page      STRING,                      -- NEW: Wikimedia Commons page of the photo
# MAGIC   CONSTRAINT pk_artifact PRIMARY KEY (artifact_id),
# MAGIC   CONSTRAINT fk_artifact_museum FOREIGN KEY (museum_id) REFERENCES gold.museum
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS gold.person_artifact (
# MAGIC   person_id         BIGINT NOT NULL,
# MAGIC   artifact_id       BIGINT NOT NULL,
# MAGIC   museum_id         STRING NOT NULL,
# MAGIC   relationship_type STRING,   -- named_after | found_in_tomb_of | found_at_site_of | made_during_reign_of | not_sure
# MAGIC   confidence        STRING,   -- high (name in artifact name / findspot / date) | low (only in the description)
# MAGIC   note              STRING,   -- why they are linked (taken from the files)
# MAGIC   updated_at        TIMESTAMP,
# MAGIC   CONSTRAINT pk_person_artifact PRIMARY KEY (person_id, artifact_id),
# MAGIC   CONSTRAINT fk_pa_person   FOREIGN KEY (person_id)   REFERENCES gold.person,
# MAGIC   CONSTRAINT fk_pa_artifact FOREIGN KEY (artifact_id) REFERENCES gold.artifact,
# MAGIC   CONSTRAINT fk_pa_museum   FOREIGN KEY (museum_id)   REFERENCES gold.museum
# MAGIC );
# MAGIC
# MAGIC -- NEW: photos (Bronze = the Wikipedia answers as they are, Silver = one clean row per photo)
# MAGIC CREATE TABLE IF NOT EXISTS bronze.photo_raw (
# MAGIC   museum_id STRING, entity_type STRING, entity_id STRING, entity_name STRING,
# MAGIC   wiki_title STRING, summary_json STRING, commons_json STRING, fetched_at TIMESTAMP
# MAGIC );
# MAGIC
# MAGIC CREATE TABLE IF NOT EXISTS silver.photo (
# MAGIC   entity_type STRING,                          -- museum | artifact | person
# MAGIC   entity_id   STRING,
# MAGIC   entity_name STRING,
# MAGIC   wiki_title  STRING, wiki_url STRING,
# MAGIC   photo_url STRING, photo_thumb_url STRING, photo_credit STRING, photo_license STRING, photo_page STRING,
# MAGIC   photo_source STRING,                         -- team (facts file) | wikipedia_source_link | wikipedia_name
# MAGIC   updated_at TIMESTAMP
# MAGIC );

# COMMAND ----------

# CELL 2b — NEW: tables created before this change get the 5 photo columns (no data is changed)
PHOTO_COLS = {"photo_url": "STRING", "photo_thumb_url": "STRING", "photo_credit": "STRING",
              "photo_license": "STRING", "photo_page": "STRING"}
for table in ["gold.museum", "gold.person", "gold.artifact"]:
    missing = [f"{c} {t}" for c, t in PHOTO_COLS.items() if c not in spark.table(table).columns]
    if missing:
        spark.sql(f"ALTER TABLE {table} ADD COLUMNS ({', '.join(missing)})")
        print(table, "→ added", missing)
if "photo_source" not in spark.table("silver.photo").columns:
    spark.sql("ALTER TABLE silver.photo ADD COLUMNS (photo_source STRING)")

# COMMAND ----------

# MAGIC %sql
# MAGIC -- CELL 3 — museum: ALL museums from the ticket file, joined with the counts of what was loaded
# MAGIC MERGE INTO gold.museum t
# MAGIC USING (
# MAGIC   SELECT r.museum_id, r.museum_name, r.city, r.governorate, r.country, r.address, r.latitude, r.longitude,
# MAGIC          CAST(coalesce(c.person_count, 0)   AS INT) AS person_count,
# MAGIC          CAST(coalesce(c.artifact_count, 0) AS INT) AS artifact_count,
# MAGIC          c.last_loaded_at
# MAGIC   FROM silver.museum_reference r
# MAGIC   LEFT JOIN (
# MAGIC     SELECT museum_id,
# MAGIC            count_if(subject_type = 'person')   AS person_count,
# MAGIC            count_if(subject_type = 'artifact') AS artifact_count,
# MAGIC            max(_processed_at)                  AS last_loaded_at
# MAGIC     FROM silver.subject
# MAGIC     GROUP BY museum_id
# MAGIC   ) c ON c.museum_id = r.museum_id
# MAGIC ) s
# MAGIC ON t.museum_id = s.museum_id
# MAGIC -- NEW: columns listed by name (instead of *) so the photo columns keep their values
# MAGIC WHEN MATCHED THEN UPDATE SET
# MAGIC   museum_name = s.museum_name, city = s.city, governorate = s.governorate, country = s.country,
# MAGIC   address = s.address, latitude = s.latitude, longitude = s.longitude,
# MAGIC   person_count = s.person_count, artifact_count = s.artifact_count, last_loaded_at = s.last_loaded_at
# MAGIC WHEN NOT MATCHED THEN INSERT
# MAGIC   (museum_id, museum_name, city, governorate, country, address, latitude, longitude,
# MAGIC    person_count, artifact_count, last_loaded_at)
# MAGIC VALUES
# MAGIC   (s.museum_id, s.museum_name, s.city, s.governorate, s.country, s.address, s.latitude, s.longitude,
# MAGIC    s.person_count, s.artifact_count, s.last_loaded_at);

# COMMAND ----------

# MAGIC %sql
# MAGIC -- CELL 4 — museum_ticket: prices from the ticket file, one row per museum (joined to museum by museum_id)
# MAGIC MERGE INTO gold.museum_ticket t
# MAGIC USING (
# MAGIC   SELECT museum_id, currency, egyptian_adult, egyptian_student, foreign_adult, foreign_student,
# MAGIC          price_note, price_source_url, last_checked
# MAGIC   FROM silver.museum_reference
# MAGIC ) s
# MAGIC ON t.museum_id = s.museum_id
# MAGIC WHEN MATCHED THEN UPDATE SET *
# MAGIC WHEN NOT MATCHED THEN INSERT *;

# COMMAND ----------

# MAGIC %sql
# MAGIC -- CELL 5 — person: ONE row per person across ALL museums. Dates are text; unknown dates stay NULL.
# MAGIC -- New known values win; a NULL (or 'unknown' source) never erases a value we already know.
# MAGIC MERGE INTO gold.person t
# MAGIC USING (
# MAGIC   SELECT regexp_replace(regexp_replace(lower(trim(subject_name)), r'[^\p{L}\p{N}]+', '_'), r'^_+|_+$', '') AS person_key,   -- 'Tutankhamun' -> 'tutankhamun'
# MAGIC          subject_name AS person_name, role, dynasty,
# MAGIC          birth_text, death_text, reign_text,
# MAGIC          about_short AS about,
# MAGIC          coalesce(source_notes, 'unknown') AS sources,
# MAGIC          array(museum_id) AS source_museums,
# MAGIC          current_timestamp() AS updated_at
# MAGIC   FROM silver.subject
# MAGIC   WHERE museum_id = :museum_id AND subject_type = 'person'
# MAGIC ) s
# MAGIC ON t.person_key = s.person_key
# MAGIC WHEN MATCHED THEN UPDATE SET
# MAGIC   person_name    = coalesce(s.person_name, t.person_name),
# MAGIC   role           = coalesce(s.role, t.role),
# MAGIC   dynasty        = coalesce(s.dynasty, t.dynasty),
# MAGIC   birth_text     = coalesce(s.birth_text, t.birth_text),
# MAGIC   death_text     = coalesce(s.death_text, t.death_text),
# MAGIC   reign_text     = coalesce(s.reign_text, t.reign_text),
# MAGIC   about          = coalesce(s.about, t.about),
# MAGIC   sources        = coalesce(nullif(s.sources, 'unknown'), t.sources),
# MAGIC   source_museums = array_distinct(concat(t.source_museums, s.source_museums)),
# MAGIC   updated_at     = s.updated_at
# MAGIC WHEN NOT MATCHED THEN INSERT                  -- person_id is not listed: Databricks gives the next number
# MAGIC   (person_key, person_name, role, dynasty, birth_text, death_text, reign_text,
# MAGIC    about, sources, source_museums, updated_at)
# MAGIC VALUES
# MAGIC   (s.person_key, s.person_name, s.role, s.dynasty, s.birth_text, s.death_text, s.reign_text,
# MAGIC    s.about, s.sources, s.source_museums, s.updated_at);

# COMMAND ----------

# MAGIC %sql
# MAGIC -- CELL 6 — artifact: update in place so every artifact keeps its number on re-runs
# MAGIC DELETE FROM gold.person_artifact WHERE museum_id = :museum_id;   -- links are rebuilt in cell 7
# MAGIC
# MAGIC MERGE INTO gold.artifact t
# MAGIC USING (
# MAGIC   SELECT regexp_replace(regexp_replace(lower(trim(subject_name)), r'[^\p{L}\p{N}]+', '_'), r'^_+|_+$', '') AS artifact_key,   -- 'Mask of Tutankhamun' -> 'mask_of_tutankhamun'
# MAGIC          museum_id, subject_name AS artifact_name,
# MAGIC          artifact_type, dynasty, creator,
# MAGIC          creation_date_text,
# MAGIC          material, findspot, about_short AS about,
# MAGIC          coalesce(source_notes, 'unknown') AS sources,
# MAGIC          current_timestamp() AS updated_at
# MAGIC   FROM silver.subject
# MAGIC   WHERE museum_id = :museum_id AND subject_type = 'artifact'
# MAGIC ) s
# MAGIC ON t.museum_id = s.museum_id AND t.artifact_key = s.artifact_key
# MAGIC WHEN MATCHED THEN UPDATE SET
# MAGIC   artifact_name = s.artifact_name, artifact_type = s.artifact_type, dynasty = s.dynasty, creator = s.creator,
# MAGIC   creation_date_text = s.creation_date_text, material = s.material, findspot = s.findspot,
# MAGIC   about = s.about, sources = s.sources, updated_at = s.updated_at
# MAGIC WHEN NOT MATCHED THEN INSERT
# MAGIC   (artifact_key, museum_id, artifact_name, artifact_type, dynasty, creator, creation_date_text,
# MAGIC    material, findspot, about, sources, updated_at)
# MAGIC VALUES
# MAGIC   (s.artifact_key, s.museum_id, s.artifact_name, s.artifact_type, s.dynasty, s.creator, s.creation_date_text,
# MAGIC    s.material, s.findspot, s.about, s.sources, s.updated_at)
# MAGIC -- an artifact removed from this museum's files is removed here too
# MAGIC WHEN NOT MATCHED BY SOURCE AND t.museum_id = :museum_id THEN DELETE;

# COMMAND ----------

# MAGIC %sql
# MAGIC -- CELL 7 — person_artifact, built ONLY from the 3 files (no outside data)
# MAGIC -- The files have no link column, so we look for each person's name in the artifact's details:
# MAGIC --   name in the artifact's name          -> named_after                          (sure)
# MAGIC --   name in the findspot                 -> found_in_tomb_of / found_at_site_of  (sure)
# MAGIC --   name in the creation date ("Reign of ...") -> made_during_reign_of          (sure)
# MAGIC --   name only in the long description    -> not_sure
# MAGIC -- Whole-name match only ("Seti I" does not match "Seti II"). Persons come from ALL of gold.person.
# MAGIC INSERT INTO gold.person_artifact
# MAGIC WITH persons AS (
# MAGIC   SELECT person_id, person_name, match_key,
# MAGIC          concat(r'(?<![\w-])\Q', match_key, r'\E(?![\w-])') AS pattern,
# MAGIC          -- "Ahmose (queen)" -> "Ahmose" is too ambiguous to search in free text
# MAGIC          (match_key = person_name OR match_key LIKE '% %') AS safe_for_text
# MAGIC   FROM (
# MAGIC     SELECT person_id, person_name,
# MAGIC            trim(regexp_replace(regexp_replace(person_name, r'\s*\([^)]*\)', ''), r'^Prince\s+', '')) AS match_key
# MAGIC     FROM gold.person
# MAGIC   )
# MAGIC ),
# MAGIC artifacts AS (
# MAGIC   SELECT a.artifact_id, a.museum_id, a.artifact_name, a.findspot, a.creation_date_text, s.about_full
# MAGIC   FROM gold.artifact a
# MAGIC   LEFT JOIN silver.subject s
# MAGIC     ON s.museum_id = a.museum_id AND s.subject_name = a.artifact_name AND s.subject_type = 'artifact'
# MAGIC   WHERE a.museum_id = :museum_id
# MAGIC ),
# MAGIC pairs AS (
# MAGIC   SELECT * FROM artifacts CROSS JOIN persons
# MAGIC ),
# MAGIC hits AS (
# MAGIC   SELECT person_id, artifact_id, museum_id, 1 AS prio, 'named_after' AS rel, 'high' AS conf,
# MAGIC          concat('The artifact is named after ', person_name) AS why
# MAGIC   FROM pairs WHERE artifact_name RLIKE pattern
# MAGIC   UNION ALL
# MAGIC   SELECT person_id, artifact_id, museum_id, 2,
# MAGIC          CASE WHEN lower(findspot) LIKE '%tomb%' THEN 'found_in_tomb_of' ELSE 'found_at_site_of' END, 'high',
# MAGIC          concat('Found in: ', findspot)
# MAGIC   FROM pairs WHERE findspot RLIKE pattern
# MAGIC   UNION ALL
# MAGIC   SELECT person_id, artifact_id, museum_id, 3,
# MAGIC          CASE WHEN lower(creation_date_text) LIKE '%reign%' THEN 'made_during_reign_of' ELSE 'not_sure' END,
# MAGIC          CASE WHEN lower(creation_date_text) LIKE '%reign%' THEN 'high' ELSE 'low' END,
# MAGIC          concat('Dated: ', creation_date_text)
# MAGIC   FROM pairs WHERE creation_date_text RLIKE pattern
# MAGIC   UNION ALL
# MAGIC   SELECT person_id, artifact_id, museum_id, 4, 'not_sure', 'low',
# MAGIC          concat(person_name, ' is only mentioned in the artifact''s description')
# MAGIC   FROM pairs WHERE safe_for_text AND about_full RLIKE pattern
# MAGIC )
# MAGIC , best AS (
# MAGIC   SELECT person_id, artifact_id, museum_id,
# MAGIC          min_by(rel, prio)  AS relationship_type,   -- the strongest place the name was found
# MAGIC          min_by(conf, prio) AS confidence,
# MAGIC          min_by(why, prio)  AS note
# MAGIC   FROM hits
# MAGIC   GROUP BY person_id, artifact_id, museum_id
# MAGIC )
# MAGIC SELECT b.person_id, b.artifact_id, b.museum_id, b.relationship_type, b.confidence, b.note,
# MAGIC        current_timestamp() AS updated_at
# MAGIC FROM best b
# MAGIC JOIN persons p ON p.person_id = b.person_id
# MAGIC -- NEW: if a longer name that contains this one also matched the same artifact, keep only the longer one
# MAGIC -- ("Mummy of Ahmose I" -> Ahmose I, not "Ahmose (queen)")
# MAGIC WHERE NOT EXISTS (
# MAGIC   SELECT 1 FROM best b2 JOIN persons p2 ON p2.person_id = b2.person_id
# MAGIC   WHERE b2.artifact_id = b.artifact_id
# MAGIC     AND length(p2.match_key) > length(p.match_key)
# MAGIC     AND p2.match_key RLIKE p.pattern
# MAGIC );

# COMMAND ----------

# CELL 7b — NEW: photos for this museum, its artifacts and its people (Wikipedia → Bronze → Silver → Gold)
# The photo is chosen in this order:
#   1. "Photo URL" your team typed in the facts file              (always wins)
#   2. the Wikipedia page in the facts file's sources, if it is about THIS item
#      (a page shared by several items, or the museum's own page, is skipped)
#   3. a Wikipedia page with the item's own name (without the part in brackets)
#   4. nothing → no photo (the website shows "photo not found")
# Only rows without a photo are looked up again, so re-runs are quick. REFRESH_PHOTOS = True looks again for all.
# If Wikipedia can't be reached from this workspace, the team photos are still applied and the rest is skipped.
import json, re, time, urllib.parse, requests
from collections import Counter

REFRESH_PHOTOS = False
HEADERS = {"User-Agent": "UdjatMuseumProject/1.0 (student project)"}

def get_json(url, params=None):
    try:
        r = requests.get(url, params=params, headers=HEADERS, timeout=30)
        return r.json() if r.ok else None
    except Exception:
        return None

def wiki_titles(text):
    """Wikipedia page titles mentioned in a sources text."""
    out = []
    for t in re.findall(r"https?://en\.wikipedia\.org/wiki/([^\s,;)\]]+)", text or ""):
        out.append(urllib.parse.unquote(t.split("#")[0]).replace("_", " ").strip())
    return list(dict.fromkeys(out))

def name_titles(name):
    name = (name or "").strip()
    return list(dict.fromkeys(t for t in [name, name.split("(")[0].strip()] if t))   # never the text in brackets

def credit(commons_json):
    try:
        info = next(iter(json.loads(commons_json)["query"]["pages"].values()))["imageinfo"][0]
        meta = info.get("extmetadata", {})
        text = lambda k: re.sub(r"<[^>]+>", "", meta.get(k, {}).get("value") or "").strip() or None
        return (text("Artist") or "")[:300] or None, text("LicenseShortName"), info.get("descriptionurl")
    except Exception:
        return None, None, None

items = spark.sql(f"""
    SELECT 'museum' AS entity_type, museum_id AS entity_id, museum_name AS entity_name,
           CAST(NULL AS STRING) AS sources, photo_url
    FROM gold.museum WHERE museum_id = '{museum_id}'
    UNION ALL
    SELECT 'artifact', CAST(artifact_id AS STRING), artifact_name, sources, photo_url
    FROM gold.artifact WHERE museum_id = '{museum_id}'
    UNION ALL
    SELECT 'person', CAST(person_id AS STRING), person_name, sources, photo_url
    FROM gold.person WHERE array_contains(source_museums, '{museum_id}')
""").collect()
museum_name = next((i.entity_name for i in items if i.entity_type == "museum"), "") or ""

# photos your team typed in the facts file
team = {(r.subject_type, r.subject_name): (r.photo_url_override, r.photo_credit_override)
        for r in spark.table("silver.subject")
                      .where(f"museum_id = '{museum_id}' AND photo_url_override IS NOT NULL").collect()}

# a Wikipedia page used by 2+ items of this museum (or the museum's own page) is a general page, not about one item
shared = Counter(t for i in items for t in wiki_titles(i.sources))
def specific(t):
    return shared[t] < 2 and t.lower() != museum_name.split("(")[0].strip().lower()

online = get_json("https://en.wikipedia.org/api/rest_v1/page/summary/Egypt") is not None
if not online:
    print("Wikipedia cannot be reached from this workspace: only the team's photos are applied this time.")

raw_rows, clean_rows = [], []
for i in items:
    key = (i.entity_type, i.entity_name)
    if key in team:                                                   # 1. team photo
        url, who = team[key]
        clean_rows.append((i.entity_type, i.entity_id, i.entity_name, None, None, url, url, who, None, None, "team"))
        continue
    if not online or (i.photo_url and not REFRESH_PHOTOS):
        continue
    tries = [(t, "wikipedia_source_link") for t in wiki_titles(i.sources) if specific(t)] + \
            [(t, "wikipedia_name") for t in name_titles(i.entity_name)]
    for title, how in tries:                                          # 2. source link, 3. own name
        summary = get_json("https://en.wikipedia.org/api/rest_v1/page/summary/" + urllib.parse.quote(title.replace(" ", "_")))
        if not summary or summary.get("type") == "disambiguation":
            continue
        full = (summary.get("originalimage") or {}).get("source")
        thumb = (summary.get("thumbnail") or {}).get("source") or full
        if not (full or thumb):
            continue
        img = full or thumb
        file_name = urllib.parse.unquote(img.split("/")[-2 if "/thumb/" in img else -1])
        commons = get_json("https://commons.wikimedia.org/w/api.php", {
            "action": "query", "format": "json", "prop": "imageinfo",
            "titles": f"File:{file_name}", "iiprop": "extmetadata|url"})
        raw_rows.append((museum_id, i.entity_type, i.entity_id, i.entity_name, title,
                         json.dumps(summary, ensure_ascii=False), json.dumps(commons or {}, ensure_ascii=False)))
        clean_rows.append((i.entity_type, i.entity_id, i.entity_name, summary.get("title"),
                           ((summary.get("content_urls") or {}).get("desktop") or {}).get("page"),
                           img, thumb) + credit(json.dumps(commons or {})) + (how,))
        break
    time.sleep(0.2)                                                   # 4. nothing found → stays empty

# ---- BRONZE: Wikipedia's answers as they are
if raw_rows:
    (spark.createDataFrame(raw_rows, "museum_id string, entity_type string, entity_id string, entity_name string, "
                                     "wiki_title string, summary_json string, commons_json string")
          .withColumn("fetched_at", F.current_timestamp())
          .write.mode("append").saveAsTable("bronze.photo_raw"))

# ---- SILVER + GOLD
if clean_rows:
    (spark.createDataFrame(clean_rows, "entity_type string, entity_id string, entity_name string, wiki_title string, "
                                       "wiki_url string, photo_url string, photo_thumb_url string, photo_credit string, "
                                       "photo_license string, photo_page string, photo_source string")
          .withColumn("updated_at", F.current_timestamp())
          .createOrReplaceTempView("new_photos"))
    spark.sql("""
        MERGE INTO silver.photo t USING new_photos s
        ON t.entity_type = s.entity_type AND t.entity_id = s.entity_id
        WHEN MATCHED THEN UPDATE SET *
        WHEN NOT MATCHED THEN INSERT *""")
    for table, id_col, etype in [("gold.museum", "museum_id", "museum"),
                                 ("gold.artifact", "artifact_id", "artifact"),
                                 ("gold.person", "person_id", "person")]:
        spark.sql(f"""
            MERGE INTO {table} t
            USING (SELECT * FROM new_photos WHERE entity_type = '{etype}') s
            ON CAST(t.{id_col} AS STRING) = s.entity_id
            WHEN MATCHED THEN UPDATE SET
              photo_url = s.photo_url, photo_thumb_url = s.photo_thumb_url,
              photo_credit = s.photo_credit, photo_license = s.photo_license, photo_page = s.photo_page""")

by_how = Counter(r[-1] for r in clean_rows)
missing_now = spark.sql(f"""
    SELECT (SELECT count(*) FROM gold.museum   WHERE museum_id = '{museum_id}' AND photo_url IS NULL)
         + (SELECT count(*) FROM gold.artifact WHERE museum_id = '{museum_id}' AND photo_url IS NULL)
         + (SELECT count(*) FROM gold.person   WHERE array_contains(source_museums, '{museum_id}') AND photo_url IS NULL) AS n
""").first().n
print(f"{museum_id}: {len(items)} items | team photos {by_how['team']} | from source link {by_how['wikipedia_source_link']} "
      f"| from own name {by_how['wikipedia_name']} | still without photo {missing_now}")

# COMMAND ----------

# MAGIC %sql
# MAGIC -- CELL 8 — Checks. GEM expectation: 7 museums, 7 tickets, 49 persons, 12 artifacts, 24 links,
# MAGIC -- and every ORPHAN row = 0 (this is how we make sure the foreign keys really hold)
# MAGIC SELECT 'museum (all)' AS check_name, count(*) AS n FROM gold.museum
# MAGIC UNION ALL SELECT 'museum_ticket (all)', count(*) FROM gold.museum_ticket
# MAGIC UNION ALL SELECT 'person', count(*) FROM gold.person WHERE array_contains(source_museums, :museum_id)
# MAGIC UNION ALL SELECT 'artifact', count(*) FROM gold.artifact WHERE museum_id = :museum_id
# MAGIC UNION ALL SELECT 'person_artifact', count(*) FROM gold.person_artifact WHERE museum_id = :museum_id
# MAGIC UNION ALL SELECT 'ORPHAN ticket -> museum', count(*)
# MAGIC   FROM gold.museum_ticket k LEFT ANTI JOIN gold.museum m ON k.museum_id = m.museum_id
# MAGIC UNION ALL SELECT 'ORPHAN artifact -> museum', count(*)
# MAGIC   FROM gold.artifact a LEFT ANTI JOIN gold.museum m ON a.museum_id = m.museum_id
# MAGIC UNION ALL SELECT 'ORPHAN link -> person', count(*)
# MAGIC   FROM gold.person_artifact pa LEFT ANTI JOIN gold.person p ON pa.person_id = p.person_id
# MAGIC UNION ALL SELECT 'ORPHAN link -> artifact', count(*)
# MAGIC   FROM gold.person_artifact pa LEFT ANTI JOIN gold.artifact a ON pa.artifact_id = a.artifact_id
# MAGIC UNION ALL SELECT 'ORPHAN link -> museum', count(*)
# MAGIC   FROM gold.person_artifact pa LEFT ANTI JOIN gold.museum m ON pa.museum_id = m.museum_id
# MAGIC UNION ALL SELECT 'DUPLICATE artifact_key in a museum', count(*) FROM (
# MAGIC   SELECT museum_id, artifact_key FROM gold.artifact GROUP BY 1, 2 HAVING count(*) > 1)
# MAGIC UNION ALL SELECT 'DUPLICATE person_key', count(*) FROM (
# MAGIC   SELECT person_key FROM gold.person GROUP BY 1 HAVING count(*) > 1)
# MAGIC -- NEW: how many have a photo
# MAGIC UNION ALL SELECT 'museum with photo', count(*) FROM gold.museum WHERE museum_id = :museum_id AND photo_url IS NOT NULL
# MAGIC UNION ALL SELECT 'artifact with photo', count(*) FROM gold.artifact WHERE museum_id = :museum_id AND photo_url IS NOT NULL
# MAGIC UNION ALL SELECT 'person with photo', count(*) FROM gold.person
# MAGIC   WHERE array_contains(source_museums, :museum_id) AND photo_url IS NOT NULL;

# COMMAND ----------

# MAGIC %sql
# MAGIC -- CELL 9 — See the links with names (GEM: 10 high, 14 low / 'not_sure')
# MAGIC SELECT a.artifact_name, p.person_name, pa.relationship_type, pa.confidence, pa.note
# MAGIC FROM gold.person_artifact pa
# MAGIC JOIN gold.person   p ON pa.person_id = p.person_id
# MAGIC JOIN gold.artifact a ON pa.artifact_id = a.artifact_id
# MAGIC WHERE pa.museum_id = :museum_id
# MAGIC ORDER BY a.artifact_name, pa.confidence, p.person_name;

# COMMAND ----------

# MAGIC %sql
# MAGIC SELECT * FROM udjat.gold.museum;

# COMMAND ----------

# MAGIC %sql
# MAGIC SELECT * FROM udjat.gold.museum_ticket;

# COMMAND ----------

# MAGIC %sql
# MAGIC -- Museums with their ticket prices (the join between the two tables)
# MAGIC SELECT m.museum_id, m.museum_name, m.city, t.currency,
# MAGIC        t.egyptian_adult, t.egyptian_student, t.foreign_adult, t.foreign_student, t.last_checked
# MAGIC FROM udjat.gold.museum m
# MAGIC JOIN udjat.gold.museum_ticket t ON t.museum_id = m.museum_id
# MAGIC ORDER BY m.museum_id;

# COMMAND ----------

# MAGIC %sql
# MAGIC SELECT * FROM udjat.gold.person
# MAGIC ORDER BY person_id;

# COMMAND ----------

# MAGIC %sql
# MAGIC SELECT * FROM udjat.gold.artifact
# MAGIC ORDER BY artifact_id;

# COMMAND ----------

# MAGIC %sql
# MAGIC SELECT * FROM udjat.gold.person_artifact
# MAGIC ORDER BY artifact_id, confidence, person_id;

# COMMAND ----------

# MAGIC %sql
# MAGIC DROP TABLE IF EXISTS udjat.bronze.person_artifact_verified;

# COMMAND ----------

dbutils.notebook.exit(museum_id)