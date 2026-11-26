# Udjat

DEPI museum data engineering project. The ingestion pipeline discovers museum collection subjects,
saves English Wikipedia articles, extracts facts with Gemini, and researches missing values through
Google Search grounding. If Google Search is unavailable, discovery and enrichment fall back to
live Wikipedia search and article HTML (including infobox data absent from plain-text extracts).
Outputs retain the original GEM facts and parameter column layouts.

## Layout

```text
Data/
  notebooks/
    data_extraction_pipeline.ipynb   # maintained ingestion entry point
    archive/                        # previous exploratory notebooks, paths updated
  files/
    <museum_slug>/
      <museum_slug>_raw.csv          # unchanged Subject/About article content
      <museum_slug>_facts.csv        # facts in the original GEM schema
      <museum_slug>_parameters.csv   # 13-column downstream format
      pages/                        # Wikipedia text + source URL/revision/time
      audit/                        # discovery, model responses, field evidence
      run_manifest.json             # counts, errors, remaining nulls
    _legacy/                        # previous Graeco-Roman scrape, preserved
    _cache/                         # reusable Wikipedia responses and API diagnostics
    ingestion_summary.json          # exact completion/pending status for this run
    bronze_load_manifest.json        # loaded files and verified checksums
Medallion Structure/
  database_connector.ipynb          # SQLAlchemy connection + raw-document loading
src/udjat/
  ingestion.py                     # reusable extraction/enrichment and CLI
  paths.py                         # one source of truth for paths
  database.py                      # SQL Server engine and schema creation
tests/
```

The three original GEM files were renamed to `grand_egyptian_museum_{raw,facts,parameters}.csv`
without changing their contents. These are legacy data, not newly verified museum membership.
The earlier Graeco-Roman CSV is preserved separately because its subjects were not verified.

## Run

From the project directory, run `uv sync`. Configure `.env` using `.env.example` and select
`.venv/Scripts/python.exe` as the notebook kernel. The API key is never kept in notebook source.
The notebook works from any working directory when the project is installed in its uv environment.

```powershell
uv run python -m udjat.ingestion
uv run python -m udjat.ingestion --museum "Coptic Museum"
uv run python -m udjat.ingestion --museum "Coptic Museum" --existing
uv run python -m unittest discover -s tests -v
```

The default run processes the six requested museums, up to 30 verified candidates each. Use
`--limit` to change that cap, `--workers` for museum concurrency, and `--no-enrich` to skip web
research. Discovery and model outputs are cached using a prompt/model/version fingerprint.
Wikipedia pages are retained as dated snapshots; remove a museum's `pages/` cache deliberately
if a fresh scrape is required. Reruns reuse successful calls and retry failed stages.
API requests may incur costs under your Gemini account.
Set `GEMINI_SEARCH_ENABLED=false` to use Wikipedia web search directly. This is the setting used
for the initial run because the supplied key's Google Search calls returned quota-exceeded errors.
Gemini text extraction remains enabled. Wikipedia fallback evidence must match fetched text exactly.

## Data rules and limitations

- `type=1`: historical person; `type=0`: artifact. Person-only and artifact-only fields are separated.
- Dates remain text, preserving BCE/CE, circa, ranges and disagreements. Blank CSV fields mean
  unknown or inapplicable. The pipeline does not invent values to make every field non-null.
- Local facts require quotations found in the input article and matching source URLs. The model
  still interprets these quotations; evidence matching is not proof of historical correctness.
- Web enrichment fills only missing applicable fields, with a quote and a URL present in the
  provider's search citations. It never replaces an existing non-null value. Grounded quotations
  are model-provided and should be reviewed for high-stakes use.
- Museum membership is researched separately and recorded in discovery and page metadata.
  Discovery is not an exhaustive catalogue: some objects have no Wikipedia article and are omitted.
- Raw CSVs preserve the original `Subject,About` shape; provenance is in adjacent page JSON files.
  Wikipedia content is subject to its attribution/share-alike licensing; retain source metadata.
- Facts retain `web_sources` for source URLs, and parameters keep the original 13 columns.
  Descriptions are populated for both people and artifacts.
- Failures are recorded in `run_manifest.json`; failed/partial CLI runs return a nonzero exit status.
  Do not interpret missing files or a failed museum as a completed ingestion.

Implementation references: [Gemini structured output](https://aistudio.google.com/docs/structured-output),
[Google Search grounding](https://aistudio.google.com/docs/google-search),
[Wikipedia TextExtracts](https://www.mediawiki.org/wiki/Extension:TextExtracts).

## Bronze database

The connector uses SQLAlchemy + pyodbc and the local `Udjat` database with Windows authentication.
Connection settings can be overridden in `.env`. `create_bronze_schema()` is idempotent and creates
no tables. With the subsequently approved storage choice, `load_raw_documents()` creates one table,
`bronze.raw_documents`, containing entire raw CSV files as `VARBINARY(MAX)`, museum/file metadata,
SHA-256 hashes and UTC load timestamps. No person/artifact tables are created, and no facts or
parameters are loaded. Original raw bytes are read back and verified after insertion. Repeated
loads of the same filename/checksum do not duplicate documents; changed files retain version history.
The preserved legacy GEM raw file is included; `_legacy/` exploration files are excluded.

## Museum assistant demo

The assistant reads the five Udjat Gold museum tables. The ingestion pipeline and
SQL Server Bronze loader continue to produce and store their original data. With no
cloud configuration, the assistant uses the bundled Gold export of 108 artifacts,
81 people, and 14 museums or sites.

```powershell
uv run python -m udjat.assistant.demo_server
```

Open [the local demo](http://127.0.0.1:8787). The default engine answers from cited
fields in the museum records. Try the Dendera Zodiac, the sky question, and the false
premise example. The assistant checks input and output for profanity in English and
Arabic, declines questions outside its scope or without evidence, and enables speech
for accepted answers. The default demo uses Windows or browser voices. For
model-generated answers and Arabic translation, install the dependencies in
`Data/notebooks/assistant/requirements.txt` into a compatible environment and run
with `--engine hf`. Set `MUSEUM_SPEECH_ENGINE=hf` to use the English and Arabic MMS
voices. The MMS checkpoints are licensed for noncommercial use.

The default demo also runs directly from the checkout with stock Python on Windows.

```powershell
$env:PYTHONPATH = (Resolve-Path src).Path
python -m udjat.assistant.demo_server
```

### Azure Databricks

Set the following environment variables for the demo process and run
`python -m udjat.assistant.demo_server --check-data` to verify the connection and
read counts. Azure mode loads the configured tables at startup.

| Variable | Value |
| --- | --- |
| `MUSEUM_DATA_SOURCE` | `azure-databricks` |
| `DATABRICKS_HOST` | `https://<workspace>.azuredatabricks.net` |
| `DATABRICKS_WAREHOUSE_ID` | SQL warehouse ID |
| `DATABRICKS_GOLD_SCHEMA` | Target catalog and schema, defaults to `udjat.gold` |
| `DATABRICKS_CLIENT_ID`, `DATABRICKS_CLIENT_SECRET` | Workspace service principal for OAuth. A server-side `DATABRICKS_TOKEN` is an alternative. |
| `MUSEUM_REGRESSOR_ENDPOINT` | Optional serving endpoint name. Expects `image_base64` and `mime_type` and returns a single finite number. |

The app identity needs access to the warehouse, the catalog and schema, and read
access to the five Gold tables. To populate an existing empty Azure schema from
the bundled snapshot, use `Data/notebooks/assistant/import_azure_snapshot.py`.
For the standalone Databricks notebooks, see the
[first-run guide](Data/notebooks/assistant/START_HERE.md). Regenerate them with
`python Data/notebooks/assistant/build_notebooks.py` after editing the assistant core.

### Hotel data preview

The Hotels tab previews CSV files from `Data/hotels/` or `Data/hotels.csv`. It also
supports `MUSEUM_HOTELS_CSV` for an explicit CSV path and `MUSEUM_HOTELS_TABLE` for
a comma-separated list of three-part Databricks table names. Refresh the preview
after adding a CSV. Hotel data stays outside the museum retrieval index.

The downloaded hotel notebooks define these fields. They are Databricks source
files, so coverage and null rates require the exported table rows.

| Requested field | Notebook output |
| --- | --- |
| Latitude and longitude | `latitude` and `longitude` in `udjat.gold.hotel` |
| Number of beds | No dedicated bed-count column in the hotel tables |
| Stars | `hotel_class` in `udjat.gold.hotel`. `overall_rating` holds guest ratings. |
| Food availability | Food services can appear as text in `udjat.silver.hotel_amenity.amenity`. No dedicated availability or meal-inclusion field. |
| Price | `rate_per_night` and `total_rate` in `udjat.silver.hotel_price_snapshot`, with currency, stay dates and fetch time. Join to hotels on `property_token`. |

## Current run checkpoint

Resumed on 22 November 2026. All six pipeline museums now have raw, facts, parameter,
evidence and completion-manifest files. Grand Egyptian Museum's 61 legacy records remain preserved.
Hydrogen and 3.8 Flash returned service-unavailable errors; the resumed extraction used
`gemini-3.1-flash-lite`, now selected in the local `.env`. Google Search remains disabled;
Wikipedia search and HTML supply enrichment sources.

| Museum | Raw/facts/parameter rows | Status |
| --- | ---: | --- |
| Egyptian Museum | 24 | Complete |
| National Museum of Egyptian Civilization | 20 | Complete |
| Graeco-Roman Museum | 2 | Complete, existing outputs |
| Nubia Museum | 5 | Complete |
| Museum of Islamic Art | 1 | Complete |
| Coptic Museum | 7 | Complete |
| Grand Egyptian Museum | 61 | Preserved legacy |

These counts cover accepted subjects with retrieved Wikipedia articles and collection evidence,
not exhaustive museum inventories. Rejected candidate titles are recorded in each resumed museum's
`audit/rejected_subjects.json`. Cached source pages are retained even if a candidate was not accepted.
Unknown and inapplicable fields remain blank; a complete run does not mean every fact is known.

Invalid classification quotations are rejected before caching and retried. Short minute-rate limits
are retried within the existing attempt limit. When a generated description has no valid quotation,
the source article's lead paragraph is used verbatim. Reviewed field corrections live in
`audit/review_overrides.json` and are applied after extraction/enrichment so reruns preserve them.

Use `uv run python -m udjat.ingestion --workers 1` to reuse checkpoints. The database was not
reloaded during this parameter-extraction run; its previous raw-document snapshots remain unchanged.
