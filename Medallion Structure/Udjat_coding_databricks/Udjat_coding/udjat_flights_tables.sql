-- Databricks notebook source
-- Udjat flights: the nearest airport(s) for each museum.
-- Flight prices are NOT stored here: the website searches them live (SerpApi Google Flights) through the API.
-- Run once. Same data as Data/Gold/gold_museum_airport.csv in the repo.

-- COMMAND ----------

CREATE TABLE IF NOT EXISTS udjat.gold.museum_airport (
  museum_id    STRING  NOT NULL COMMENT 'Same text id as gold.museum.museum_id',
  airport_code STRING  NOT NULL COMMENT 'IATA code, e.g. CAI',
  airport_name STRING,
  is_primary   BOOLEAN COMMENT 'true = main airport for this site'
)
COMMENT 'Nearest airports for each museum or site, used by the website flight search';

-- COMMAND ----------

MERGE INTO udjat.gold.museum_airport AS t
USING (
  SELECT * FROM VALUES
  ('abu_simbel',          'ABS', 'Abu Simbel Airport',         true),
  ('abu_simbel',          'ASW', 'Aswan International',        false),
  ('coptic',              'CAI', 'Cairo International',        true),
  ('deir_el_bahari',      'LXR', 'Luxor International',        true),
  ('dendera',             'LXR', 'Luxor International',        true),
  ('edfu',                'LXR', 'Luxor International',        true),
  ('edfu',                'ASW', 'Aswan International',        false),
  ('egyptian_museum',     'CAI', 'Cairo International',        true),
  ('gem',                 'CAI', 'Cairo International',        true),
  ('gem',                 'SPX', 'Sphinx International',       false),
  ('giza_pyramids',       'CAI', 'Cairo International',        true),
  ('giza_pyramids',       'SPX', 'Sphinx International',       false),
  ('graeco_roman',        'HBE', 'Borg El Arab International', true),
  ('islamic_art',         'CAI', 'Cairo International',        true),
  ('karnak',              'LXR', 'Luxor International',        true),
  ('luxor_museum',        'LXR', 'Luxor International',        true),
  ('luxor_temple',        'LXR', 'Luxor International',        true),
  ('nmec',                'CAI', 'Cairo International',        true),
  ('nubia',               'ASW', 'Aswan International',        true),
  ('saqqara',             'CAI', 'Cairo International',        true),
  ('saqqara',             'SPX', 'Sphinx International',       false),
  ('valley_of_the_kings', 'LXR', 'Luxor International',        true)
  AS v(museum_id, airport_code, airport_name, is_primary)
) AS s
ON t.museum_id = s.museum_id AND t.airport_code = s.airport_code
WHEN MATCHED THEN UPDATE SET t.airport_name = s.airport_name, t.is_primary = s.is_primary
WHEN NOT MATCHED THEN INSERT (museum_id, airport_code, airport_name, is_primary)
  VALUES (s.museum_id, s.airport_code, s.airport_name, s.is_primary);

-- COMMAND ----------

-- Check: every museum has an airport (should return no rows)
SELECT m.museum_id, m.museum_name
FROM udjat.gold.museum m
LEFT ANTI JOIN udjat.gold.museum_airport a ON a.museum_id = m.museum_id;
