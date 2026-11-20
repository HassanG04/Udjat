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

## Current run checkpoint

The first key reached its 20-request daily model limit. The replacement key was rejected because
its project requires billing. At the user's request, fetching and parameterization stopped until
quota is available. The original key is restored in the ignored `.env` for the next run.

| Museum | Raw subjects | Facts/parameters |
| --- | ---: | --- |
| Egyptian Museum | 30 | Pending |
| National Museum of Egyptian Civilization | 25 | Pending |
| Graeco-Roman Museum | 2 | Complete |
| Nubia Museum | Pending | Pending |
| Museum of Islamic Art | Pending | Pending |
| Coptic Museum | Pending | Pending |
| Grand Egyptian Museum | 61 | Original files preserved |

All four available raw CSVs are stored and byte-verified in `Udjat.bronze.raw_documents`.
Resume with `uv run python -m udjat.ingestion --workers 2`, or run the extraction notebook.
Successful discovery/page/model checkpoints are reused; incomplete model batches are rejected and
retried rather than treated as completed facts. After the run, rerun the database connector notebook
to ingest newly available raw files. No unattended schedule has been created.
