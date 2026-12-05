-- Databricks notebook source
-- Udjat: Arabic translations of the catalog (museum, artifact and person names, types, dates, descriptions).
-- Source file in the repo: Data/Gold/gold_translation_ar.csv (one row per entity + field).
-- Before running: Catalog > udjat > gold > exports > "Upload to this volume" > choose gold_translation_ar.csv
-- The website reads the same translations from frontend/data_ar.js (built by Backend/build_data_ar.py).

-- COMMAND ----------

CREATE OR REPLACE TABLE udjat.gold.translation_ar
COMMENT 'Arabic text for catalog fields, used by the website in Arabic mode'
AS SELECT entity, entity_id, field, text_en, text_ar
FROM read_files('/Volumes/udjat/gold/exports/gold_translation_ar.csv',
                format => 'csv', header => true, multiLine => true, escape => '"');

-- COMMAND ----------

-- Check: how many fields are translated for each kind of record
SELECT entity, field, COUNT(*) AS rows_translated
FROM udjat.gold.translation_ar
GROUP BY entity, field
ORDER BY entity, field;
