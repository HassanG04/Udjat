# Udjat

DEPI museum data engineering project. The ingestion pipeline discovers museum collection subjects,
saves English Wikipedia articles, extracts facts with Gemini, and researches missing values through
Google Search grounding. If Google Search is unavailable, discovery and enrichment fall back to
live Wikipedia search and article HTML (including infobox data absent from plain-text extracts).
Outputs retain the original GEM facts and parameter column layouts.

The project now runs end to end:

1. **Ingestion** (this pipeline) writes raw, facts and parameter CSVs for each museum or site.
2. **Databricks Free Edition** loads them through Bronze, Silver and Gold tables in the `udjat` catalog,
   and adds ticket prices, hotels, nearby attractions and restaurants, and photos of people, artifacts
   and museums.
3. **A FastAPI backend** on Azure App Service reads the Gold tables and serves them to the website.
4. **The website** (plain HTML, CSS and JavaScript) is hosted as an Azure Storage static website and
   updates automatically from GitHub. People on the site answer questions out loud with an animated face.

| Part | Address |
| --- | --- |
| Website | https://udjatweb.z1.web.core.windows.net |
| API | https://udjat-museum-api-cad3fmd4cdhnb6bd.uaenorth-01.azurewebsites.net (interactive docs at `/docs`) |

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
  udjat_notebook                    # Databricks: per-museum Bronze → Silver → Gold pipeline
  udjat_workflow                    # Databricks: runs udjat_notebook for every *_raw_data volume
  udjat_hotels_tables               # Databricks: creates the hotel, attraction and restaurant tables (safe to rerun)
  udjat_hotels_notebook             # Databricks: hotels, attractions and restaurants from SerpApi
  udjat_person_avatars              # Databricks: photos of people and which ones can talk
Backend/
  app.py                           # FastAPI endpoints (museums, people, artifacts, hotels, places, photos, assistant, planner)
  catalog.py                       # reads the Gold tables, 5-minute cache, offline snapshot mode
  trip_planner.py                  # budget planner
  deploy_azure.sh                  # packs and deploys the API, then uploads the website
  requirements.txt
frontend/
  index.html, app.js, styles.css   # the website (single page, hash routes such as #/people)
  config.js                        # API address
  photos.js                        # hand-picked museum photos
.github/workflows/
  deploy-website.yml               # uploads frontend/ to Azure Storage on every push to main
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

The hotel notebooks now produce these fields in `udjat.gold.hotel` (also in `udjat.silver.hotel`):

| Requested field | Column |
| --- | --- |
| Latitude and longitude | `latitude`, `longitude` |
| Number of beds | `number_beds` (from the hotel's essential information, when Google lists it) |
| Stars | `hotel_class`. `overall_rating` holds guest ratings. |
| Food | `food` (food-related amenities), `has_breakfast`, `has_restaurant` |
| Price per night | `price_per_night` and `currency` (EGP). The full history stays in `udjat.silver.hotel_price_snapshot`. |
| Photo | `photo_url`, `photo_thumb_url` |

Hotels are linked to museums through `udjat.gold.museum_hotel` (`distance_km`, `search_rank`, up to 30 km away).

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

## Databricks pipeline (Free Edition)

Everything runs in Databricks Free Edition: serverless compute, one SQL warehouse and the `udjat`
catalog with `bronze`, `silver` and `gold` schemas. The notebooks are in `Medallion Structure/`.

### Inputs

- One volume per museum or site, named `<museum_id>_raw_data` in `udjat.bronze`, holding
  `<museum_id>_raw.csv`, `<museum_id>_facts.csv` and `<museum_id>_parameters.csv`.
  The facts file can carry optional `Photo URL` and `Photo Credit` columns to choose a photo by hand.
- `/Volumes/udjat/bronze/gem_raw_data/museums_prices_locations.csv`: one row per museum or site with
  address, coordinates and ticket prices (Egyptian and foreign, adult and student). Every museum in it is
  added to `gold.museum`, and a museum without a row here stops the pipeline.
- The SerpApi key is a Databricks secret (`udjat` scope, `serpapi_key`), never written in a notebook
  or saved in raw responses.

### Run order

Run each notebook with **Run all**, one after the other:

1. `udjat_hotels_tables`: creates missing tables and columns. Uses `CREATE TABLE IF NOT EXISTS`,
   so it never deletes data.
2. `udjat_workflow`: runs `udjat_notebook` for every `*_raw_data` volume (volumes named hotels,
   attractions or restaurants are skipped).
3. `udjat_hotels_notebook`: hotels, attractions and restaurants for every museum
   (about 3 SerpApi searches per museum). Also writes CSV copies to `/Volumes/udjat/gold/exports`.
4. `udjat_person_avatars`: photos of people (see below).

### Gold tables

| Table | Contents |
| --- | --- |
| `museum`, `museum_ticket` | Museums and sites with location, photo and ticket prices |
| `person`, `artifact`, `person_artifact` | People (one row per person, `source_museums` lists their museums), artifacts and the links between them |
| `hotel`, `museum_hotel` | Hotels and their distance from each museum |
| `attraction`, `museum_attraction` | Up to 10 popular places within 15 km of each museum, with rating, reviews, category, opening hours and photo |
| `restaurant`, `museum_restaurant` | Up to 10 restaurants within 5 km, with rating, price level and photo |
| `person_avatar_candidate` | Up to 6 downloaded photos per person, with credit, licence and face check results |
| `person_avatar`, `person_media` (views) | The photo each person talks with, and what the website shows: `animate`, `photo_only` or `no_photo` |

People, artifacts and museums also have `photo_url`, `photo_thumb_url`, `photo_credit`,
`photo_license` and `photo_page`. Photos come from the team's `Photo URL` first, then from a specific
Wikipedia page in the sources, then from the subject's own Wikipedia page (never from the text in
brackets, such as "official" in "Ti (official)").

### Current data

17 museums and sites, 95 people, 309 hotel links, 147 attractions and 170 restaurants.
92 of the 95 people have photos.

| Museum or site | `museum_id` | City | Hotels | Attractions | Restaurants | Group |
| --- | --- | --- | ---: | ---: | ---: | --- |
| Grand Egyptian Museum | `gem` | Giza | 18 | 10 | 10 | Museums from the ingestion pipeline |
| Egyptian Museum | `egyptian_museum` | Cairo | 20 | 10 | 10 | Museums from the ingestion pipeline |
| National Museum of Egyptian Civilization | `nmec` | Cairo | 20 | 10 | 10 | Museums from the ingestion pipeline |
| Graeco-Roman Museum | `graeco_roman` | Alexandria | 20 | 10 | 10 | Museums from the ingestion pipeline |
| Nubia Museum | `nubia` | Aswan | 20 | 10 | 10 | Museums from the ingestion pipeline |
| Museum of Islamic Art | `islamic_art` | Cairo | 20 | 10 | 10 | Museums from the ingestion pipeline |
| Coptic Museum | `coptic` | Cairo | 20 | 10 | 10 | Museums from the ingestion pipeline |
| Karnak Temple Complex | `karnak` | Luxor | 20 | 10 | 10 | Temples and sites |
| Luxor Temple | `luxor_temple` | Luxor | 20 | 10 | 10 | Temples and sites |
| Deir el-Bahari (Temple of Hatshepsut) | `deir_el_bahari` | Luxor | 20 | 10 | 10 | Temples and sites |
| Abu Simbel Temples | `abu_simbel` | Abu Simbel | 20 | 2 | 10 | Temples and sites |
| Dendera Temple Complex | `dendera` | Dendera | 11 | 5 | 10 | Temples and sites |
| Temple of Horus at Edfu | `edfu` | Edfu | 4 | 3 | 10 | Temples and sites |
| Giza Pyramids Complex | `giza_pyramids` | Giza | 18 | 10 | 10 | Temples and sites |
| Valley of the Kings | `valley_of_the_kings` | Luxor | 18 | 10 | 10 | New sites (November 2026) |
| Saqqara Necropolis | `saqqara` | Saqqara | 20 | 7 | 10 | New sites (November 2026) |
| Luxor Museum | `luxor_museum` | Luxor | 20 | 10 | 10 | New sites (November 2026) |

The new sites added 14 people (among them Howard Carter, Imhotep, Ramesses I, Unas and Twosret) and linked
existing people such as Tutankhamun, Ramesses II and Djoser to them. Small towns and remote sites (Edfu,
Abu Simbel, Dendera) have fewer hotels and attractions nearby; the numbers reflect what is actually there.
Philae, Kom Ombo, Medinet Habu and Valley of the Queens were prepared too and can be added later with the
steps below.

Ticket prices for the new sites come from the Ministry of Tourism and Antiquities list of November 2024
and should be checked on the official ticket site before publishing.

### Adding a museum or site

1. Add its row to `museums_prices_locations.csv` (upload it without a `(1)` in the name).
2. Create the volume `<museum_id>_raw_data` and upload its three CSV files.
3. Run the four notebooks in the order above. No code changes are needed.

### Exports

CSV copies of the Gold tables can be written to `/Volumes/udjat/gold/exports` (existing files with the
same name are replaced). The hotel notebook exports the hotel, attraction and restaurant tables itself.

## Talking portraits

People speak on the website with their own photo.

**In Databricks**, `udjat_person_avatars` downloads up to 6 Wikipedia photos per person into the
`udjat.gold.person_avatars` volume, records credit and licence, and checks each for one clear front-facing
face (OpenCV, `opencv-python-headless==4.10.0.84`). Photos of human remains (mummies, skulls) and of objects
(coffins, stelae, reliefs, group statues) are never animated. It waits and retries when Wikipedia asks it to
slow down. A `rules_version` column makes it redo everyone automatically when the photo rules change;
otherwise it only processes new people.

**In the browser**, the website finds about 470 points on the face with MediaPipe Face Landmarker
(free, runs on the visitor's device) and animates a WebGL face mesh: the jaw opens from its hinge, the lips
take the shape of each letter, the inside of the mouth and the upper teeth appear in the statue's own colour,
the eyes blink and the head turns slightly. The voice is the browser's speech synthesis, and answers come
from the museum assistant.

- If the main photo has no usable face, the person's other photos are tried.
- Without WebGL, a simpler jaw movement is used at the exact mouth position. Without speech support, the face
  still talks, timed to the text.
- With "reduce motion" switched on, nothing moves by itself; the mouth moves only while the person speaks.
- If no face can be found, the person gets the voice only and no "Speaks" label.
- Add `?points=1` to a person's address (for example `#/person/24?points=1`) to see where the face was found.

**Face check (for the team):** open `#/face-check` on the website and click **Check all photos**. It finds the
best talking photo for every person and gives SQL to paste in the Databricks SQL Editor. Run it, then run
`udjat_person_avatars` once, so every visitor sees the same people as "Speaks".

To change one person's photo by hand:

```sql
SELECT candidate_no, good_for_animation, face_size, image_url
FROM udjat.gold.person_avatar_candidate WHERE person_key = 'tutankhamun' ORDER BY candidate_no;

UPDATE udjat.gold.person_avatar_candidate SET chosen = (candidate_no = 3) WHERE person_key = 'tutankhamun';  -- talk with photo 3
UPDATE udjat.gold.person_avatar_candidate SET chosen = false WHERE person_key = 'tutankhamun';               -- photo only
```

The website labels animations as an animated portrait with a computer voice and shows each photo's credit.

## Backend API

FastAPI in `Backend/`, deployed to Azure App Service (Linux, Python 3.12, plan B1, region UAE North,
resource group `museum-rg`). It reads the Gold tables through the Databricks SQL warehouse and caches each
table for 5 minutes, so Databricks changes reach the site within 5 minutes without a redeploy. Optional
tables (attractions, restaurants, person media, photos) return empty lists if they are missing.

| Endpoint | Returns |
| --- | --- |
| `/museums`, `/museums/{id}` | Museums and sites |
| `/museums/{id}/artifacts`, `…/people`, `…/hotels`, `…/attractions`, `…/restaurants` | What belongs to one museum |
| `/artifacts`, `/artifacts/{id}`, `/artifacts/{id}/people` | Artifacts |
| `/people`, `/people/{id}`, `/people/{id}/artifacts` | People, with `media_status`, photo and face position |
| `/people/{id}/photos`, `/photos` | Every downloaded photo per person |
| `/hotels`, `/attractions`, `/restaurants` | Everything near every museum |
| `POST /assistant`, `POST /planner` | Museum assistant answers and budget trip plans |

Settings (Azure **Environment variables**, or `Backend/.env` locally, which is never committed):
`DATABRICKS_SERVER_HOSTNAME`, `DATABRICKS_HTTP_PATH`, `DATABRICKS_TOKEN`, `ALLOWED_ORIGINS`
(defaults to the website address) and `SCM_DO_BUILD_DURING_DEPLOYMENT=true`.

### Deploying the API

From the repository root, in Git Bash, after `az login`:

```bash
bash Backend/deploy_azure.sh
```

The script sets the startup command (`python -m uvicorn Backend.app:app --host 0.0.0.0 --port 8000`),
waits 90 seconds for the settings to apply, uploads the package and checks the live API. It works on
Windows: Python makes the zip when `zip` is missing, and `MSYS_NO_PATHCONV=1` keeps Azure IDs intact.
If it reports a failure after "Starting the site", check `/` on the API: a new `release` value means the
deploy went through. The final website upload needs a Storage Blob Data role; the GitHub Action uploads the
website anyway. Changing settings in the Azure Portal during a deploy stops the deploy.

## Website

The `frontend/` folder is uploaded to the `$web` container of the `udjatweb` storage account by
`.github/workflows/deploy-website.yml` on every push to `main` that changes `frontend/`
(secret `AZURE_STORAGE_CONNECTION_STRING`). Press Ctrl+F5 after a deploy to skip the browser cache.

Pages: home (Nile journey, featured artifact, people who speak, trip teaser), museums with tabs for
artifacts, people, hotels, things to see nearby and where to eat (with a map), artifacts, people, hotels,
the museum assistant, the budget planner, photo credits and the team's face check. People's photos come
only from the database, never guessed, so a person is never shown with someone else's face.

## Team access

- **GitHub:** repository `HassanG04/depi_museum`. Use `git pull` on `main` before starting work.
- **Azure:** team members are added to `museum-rg` with the Contributor role (Access control (IAM)).
- **Databricks:** each member uses their own token. Tokens, the SerpApi key and the storage connection
  string are never committed.
