# 𓂀 Udjat — Egypt's Museums, One Journey

**Udjat** is an end-to-end data engineering project that turns scattered information about Egypt's museums and archaeological sites into a single, trustworthy platform for visitors. It collects collection data from open sources, refines it through a Medallion (Bronze → Silver → Gold) pipeline on Databricks, serves it through a FastAPI backend on Azure, and presents it in a bilingual (English / Arabic) website where visitors can explore museums, talk to the pharaohs and plan a trip on their budget.

Built as part of the **Digital Egypt Pioneers Initiative (DEPI)** data engineering track.

| | |
| --- | --- |
| 🌐 **Website** | https://udjatweb.z1.web.core.windows.net |
| ⚙️ **API** | https://udjat-museum-api-cad3fmd4cdhnb6bd.uaenorth-01.azurewebsites.net — interactive docs at [`/docs`](https://udjat-museum-api-cad3fmd4cdhnb6bd.uaenorth-01.azurewebsites.net/docs) |

---

## Highlights

- **17 museums and sites**, 95 historical people, 100+ artifacts, 300+ hotels, plus nearby attractions and restaurants.
- **Medallion architecture** on Databricks with Unity Catalog (`udjat.bronze`, `udjat.silver`, `udjat.gold`).
- **Evidence-based ingestion**: every extracted fact is tied to a source quotation and URL; nothing is invented to fill a gap.
- **Talking portraits**: people from the collections answer questions out loud with an animated face, running entirely in the visitor's browser.
- **Trip planner**: three ready-to-book packages within the visitor's budget, with hotels, tickets and restaurants.
- **Live weather**: current conditions and a 7-day forecast for every site, with a grade for how suitable each place is to visit.
- **Bilingual and accessible**: full English and Arabic support, light and dark themes, and reduced-motion support.

---

## Architecture

```text
 Wikipedia / Gemini / SerpApi
            │
            ▼
 ┌──────────────────────┐     ┌────────────────────────────────────────┐
 │ 1. Ingestion (Python)│ ──▶ │ 2. Databricks — Medallion pipeline     │
 │ raw · facts · params │     │ Bronze ─▶ Silver ─▶ Gold (udjat catalog)│
 └──────────────────────┘     └────────────────────────────────────────┘
                                               │  SQL warehouse
                                               ▼
                              ┌────────────────────────────────────────┐
                              │ 3. FastAPI backend — Azure App Service │
                              └────────────────────────────────────────┘
                                               │  JSON (REST)
                                               ▼
                              ┌────────────────────────────────────────┐
                              │ 4. Website — Azure Storage static site │
                              │    deployed by GitHub Actions          │
                              └────────────────────────────────────────┘
```

| Layer | Technology |
| --- | --- |
| Ingestion | Python, uv, Gemini (structured output), Wikipedia API |
| Data platform | Databricks Free Edition, Unity Catalog, Delta tables, serverless SQL warehouse |
| Enrichment | SerpApi (hotels, attractions, restaurants), OpenCV (face checks) |
| Backend | FastAPI, Databricks SQL connector, Azure App Service (Linux) |
| Frontend | HTML, CSS, vanilla JavaScript, Leaflet, MediaPipe Face Landmarker, WebGL, Open-Meteo |
| CI/CD | GitHub Actions → Azure Storage static website |

---

## Repository structure

```text
Data/
  notebooks/            Ingestion notebook and the museum assistant notebooks
  files/<museum_id>/    Raw, facts and parameter CSVs, source pages and audit trail per museum
  Gold/                 CSV exports of the Gold tables
Medallion Structure/    Databricks notebooks (Bronze → Silver → Gold, hotels, avatars)
Backend/                FastAPI application, trip planner and Azure deploy script
frontend/               The website (single-page app with hash routes such as #/museums)
src/udjat/              Reusable ingestion package, paths and database helpers
tests/                  Unit tests
.github/workflows/      Website deployment pipeline
```

---

## Getting started

### Prerequisites

- Python 3.14 (the version in `.python-version`) and [uv](https://docs.astral.sh/uv/); the deployed API runs on Python 3.12
- A Databricks workspace (Free Edition is enough) and a SQL warehouse
- Azure CLI, for deployments only

### 1. Set up the project

```powershell
git clone https://github.com/HassanG04/depi_museum.git
cd depi_museum
uv sync
copy .env.example .env   # then fill in your own keys
```

### 2. Run the ingestion pipeline

```powershell
uv run python -m udjat.ingestion                              # all configured museums
uv run python -m udjat.ingestion --museum "Coptic Museum"     # a single museum
uv run python -m unittest discover -s tests -v                # tests
```

Useful options: `--limit` (subjects per museum), `--workers` (parallel museums), `--no-enrich` (skip web research). Reruns reuse cached results and retry only failed steps.

### 3. Run the API locally

Create `Backend/.env` with your Databricks settings (see [Configuration](#configuration)), then:

```powershell
pip install -r Backend/requirements.txt
python -m uvicorn Backend.app:app --reload
```

### 4. Run the website locally

```powershell
cd frontend
python -m http.server 5500
```

Open `http://localhost:5500`. To point the site at a local API, add `?api=http://127.0.0.1:8000` to the address.

---

## Data pipeline

All notebooks are in `Medallion Structure/` and run in Databricks with **Run all**, in this order:

| Step | Notebook | Purpose |
| --- | --- | --- |
| 1 | `udjat_hotels_tables` | Creates any missing tables and columns (safe to rerun, never deletes data) |
| 2 | `udjat_workflow` | Runs the Bronze → Silver → Gold pipeline for every `<museum_id>_raw_data` volume |
| 3 | `udjat_hotels_notebook` | Collects hotels, attractions and restaurants near each museum |
| 4 | `udjat_person_avatars` | Downloads and checks people's photos for the talking portraits |

**Inputs:** one volume per museum (`udjat.bronze.<museum_id>_raw_data`) with its three CSV files, plus `museums_prices_locations.csv` for addresses, coordinates and ticket prices. API keys are stored as Databricks secrets and are never written in notebooks.

### Gold tables

| Table | Contents |
| --- | --- |
| `museum`, `museum_ticket` | Museums and sites with location, photo and ticket prices |
| `person`, `artifact`, `person_artifact` | People, artifacts and the links between them |
| `hotel`, `museum_hotel` | Hotels with price, rating, amenities and distance from each museum |
| `attraction`, `museum_attraction` | Popular places within 15 km of each museum |
| `restaurant`, `museum_restaurant` | Restaurants within 5 km of each museum |
| `person_avatar`, `person_media` | The photo each person speaks with and how the website shows it |

### Adding a new museum or site

1. Add its row to `museums_prices_locations.csv`.
2. Create the volume `<museum_id>_raw_data` and upload its three CSV files.
3. Run the four notebooks in order. No code changes are needed.

---

## API

The backend reads the Gold tables through the Databricks SQL warehouse and caches each table for five minutes, so data changes reach the website without a redeploy.

| Endpoint | Returns |
| --- | --- |
| `GET /museums`, `/museums/{id}` | Museums and sites |
| `GET /museums/{id}/artifacts` · `/people` · `/hotels` · `/attractions` · `/restaurants` | Everything linked to one museum |
| `GET /artifacts`, `/artifacts/{id}` | Artifacts |
| `GET /people`, `/people/{id}`, `/people/{id}/photos` | People, with their photos and speaking status |
| `GET /hotels`, `/attractions`, `/restaurants` | Places near every museum |
| `POST /assistant` | Answers from the museum assistant, grounded in the museum records |
| `POST /planner` | Budget trip plans |

---

## Website features

- **Home** — cinematic video, a scroll-driven journey along the Nile, a featured artifact and the people who speak.
- **Museums** — details, ticket prices, live weather, a map and tabs for artifacts, people, hotels, attractions and restaurants.
- **Artifacts and people** — searchable collections; people answer questions out loud with an animated portrait.
- **Hotels** — filter by museum, by your own budget or by price range, with today's weather in each city.
- **Weather** — live conditions and a 7-day forecast for every site, with a visit grade (*Excellent · Good · Fair · Not ideal*) based on temperature, sun and rain, and on whether a site is indoors or open-air.
- **Trip planner** — three packages within your budget, with clear cost breakdowns, booking links and a label for the best package for the coming weather.

---

## Configuration

Secrets are never committed. Set them as Azure App Service environment variables, or in `Backend/.env` and `.env` locally.

| Variable | Used by | Purpose |
| --- | --- | --- |
| `DATABRICKS_SERVER_HOSTNAME`, `DATABRICKS_HTTP_PATH`, `DATABRICKS_TOKEN` | API | Connection to the SQL warehouse |
| `ALLOWED_ORIGINS` | API | Websites allowed to call the API |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Ingestion | Fact extraction and the model to use |
| `GEMINI_SEARCH_ENABLED` | Ingestion | `false` to use Wikipedia search instead of Google Search grounding |

---

## Deployment

| Part | How it is deployed |
| --- | --- |
| **API** | `bash Backend/deploy_azure.sh` (Git Bash, after `az login`) packages and deploys to Azure App Service, then checks the live API. |
| **Website** | Every push to `main` that changes `frontend/` is uploaded to Azure Storage by GitHub Actions (secret `AZURE_STORAGE_CONNECTION_STRING`). |

After a website deploy, press **Ctrl+F5** to bypass the browser cache.

---

## Data quality and limitations

- Facts are extracted only from source text and stored with their quotation and URL; unknown values stay blank rather than guessed.
- Web enrichment fills only missing fields and never overwrites an existing value.
- Collections are not exhaustive: objects without a Wikipedia article are not included.
- Ticket prices come from the Ministry of Tourism and Antiquities list of November 2024 and should be confirmed on the official ticket site.
- People are only shown with photos from the database, never guessed, and photos of human remains are never animated.

---

## Credits and licences

- Text and photos from **Wikipedia / Wikimedia Commons** under their CC BY-SA and other free licences; credits are shown on the website.
- Weather data by **[Open-Meteo.com](https://open-meteo.com/)** (CC BY 4.0).
- Face landmarks by **MediaPipe**; maps by **Leaflet** and **OpenStreetMap** contributors.
- Optional MMS speech voices are licensed for non-commercial use only.

---

## Team

Developed by the Udjat team for the **Digital Egypt Pioneers Initiative (DEPI)**.

Contributors: pull the latest `main` before starting work, and never commit tokens, API keys or connection strings.
