<div align="center">

# Udjat

**Egypt's museums and temples, one journey**

DEPI Data Engineering graduation project · Team 19 · ALX5_AIS5_S1

[Live website](https://udjatweb.z1.web.core.windows.net) · [API explorer](https://udjat-museum-api-cad3fmd4cdhnb6bd.uaenorth-01.azurewebsites.net/docs) · [Project documentation](Deliverables/Udjat-Deliverables/Udjat-Documentation.docx) · [Presentation](Deliverables/Udjat-Deliverables/Udjat-Project-Discussion.pptx)

</div>

![Udjat project infographic](Deliverables/Architecture-Diagrams/Udjat-Infographic.png)

## Overview

Udjat is a bilingual (Arabic and English) platform for exploring Egypt's museums and archaeological sites and planning a visit to them. Information about Egyptian heritage and travel is scattered across many websites, so Udjat brings it together in one place, backed by an end-to-end data engineering pipeline:

- **Collection.** Python discovers subjects on Wikipedia, saves the source pages and extracts structured fields with Gemini. Every value keeps its supporting quotation and URL.
- **Lakehouse.** Databricks refines the data through a Bronze, Silver and Gold medallion architecture on Delta Lake and Unity Catalog.
- **Serving.** A FastAPI backend reads the Gold tables through a Databricks SQL warehouse. The same records power the catalog, the museum assistant and the trip planner.
- **Experience.** A static HTML, CSS and JavaScript website on Azure Storage, with the API on Azure App Service.

## Architecture and designs

### Overall architecture

![Udjat overall architecture](Deliverables/Architecture-Diagrams/Udjat-Overall-Architecture.png)

### 1. System architecture

![System architecture](Deliverables/Architecture-Diagrams/1-System-Architecture.png)

### 2. Data sources and collection

![Data sources and collection](Deliverables/Architecture-Diagrams/2-Data-Sources-and-Collection.png)

### 3. Medallion pipeline

![Medallion pipeline](Deliverables/Architecture-Diagrams/3-Medallion-Pipeline.png)

### 4. Gold data model

![Gold data model](Deliverables/Architecture-Diagrams/4-Gold-Data-Model.png)

### 5. Modules and features

![Modules and features](Deliverables/Architecture-Diagrams/5-Modules-and-Features.png)

### 6. Deployment and hosting

![Deployment and hosting](Deliverables/Architecture-Diagrams/6-Deployment-and-Hosting.png)

### 7. Accounts, learning and reporting

![Accounts, learning and reporting](Deliverables/Architecture-Diagrams/7-Accounts-Learning-and-Reporting.png)

## Features

| Feature | Description |
| --- | --- |
| Explore a collection | Browse museums and archaeological sites, search historical people and artifacts, and follow the recorded relationship between an object and a person. Museum pages include tickets, a Leaflet map, nearby places and a seven-day Open-Meteo forecast. |
| Museum assistant | Answers questions about a selected object using the stored record, lexical retrieval, aliases and optional dense representations. Replies cite their sources or explain that an attribute is missing. |
| Talking portraits | Historical figures can speak through synthesized audio or browser speech. MediaPipe landmarks and WebGL animate suitable portraits. Images of human remains are excluded from animation. |
| Trip planner | Saver, balanced and premium strategies rank nearby hotels by location, rating and available rates, with live flight fares. Estimates assume two travelers per room, one night per day and foreign-adult admission. Food and local transport are separate. |
| Accounts and personalization | Signed-in travelers can set preferences, receive destination recommendations, and save, edit and replan itineraries. |
| Bilingual interface | Full Arabic and English content, including museum, artifact and people names, with light and dark themes and reduced motion. |

## Data pipeline

| Stage | Tools and output | Engineering decision |
| --- | --- | --- |
| Discovery and extraction | Python, uv, Wikipedia, Gemini, saved source pages and per-museum CSVs | Keep quotations and URLs as evidence. Leave unresolved values blank instead of guessing. |
| Bronze | Unity Catalog museum volumes and Delta tables for raw text, facts and parameters | Load one museum at a time so each source slice can be refreshed independently. |
| Silver | Spark and Spark SQL normalize subjects and write rejected rows with reasons | Keep invalid names or types for review instead of discarding them. |
| Gold | Delta merges produce museum, ticket, person and artifact entities plus bridge tables | Match people by normalized person key and artifacts by museum plus object key. Store relationship meaning on the bridge. |
| Enrichment | SerpApi for nearby hotels, restaurants and attractions; OpenCV for portrait checks | Keep destination links and media suitability separate from object descriptions. |
| Serving | FastAPI on Azure App Service, Databricks SQL warehouse, static website on Azure Storage | Catalog reads are cached (3,600 seconds by default) and can serve the previous result during a background refresh. |

### Load or refresh a museum

1. Configure the extraction provider and run `uv run python -m udjat.ingestion --museum "Coptic Museum"`. Inspect the museum's source pages, evidence, manifest and raw, facts and parameters CSVs. Use `--limit` for a smaller run or `--no-enrich` to skip web enrichment.
2. Add or update the destination in `museums_prices_locations.csv` and upload the three source CSVs to its `udjat.bronze.<museum_id>_raw_data` volume.
3. In Databricks, run `udjat_hotels_tables`, `udjat_workflow`, `udjat_hotels_notebook` and `udjat_person_avatars`, in that order. The workflow discovers eligible volumes and runs the per-museum notebook.
4. Check Silver rejects, duplicate keys, Gold counts and a sample of source-backed fields, then check the museum's endpoints after the service cache refreshes.

## Catalog coverage

Counts refer to the [checked-in Gold exports](Data/Gold) at revision `7a04a8a`. A destination can be a museum or an archaeological site.

| Entity | Rows | Relationship or supporting table | Rows |
| --- | ---: | --- | ---: |
| Museums and sites | 17 | Museum ticket records | 14 |
| Historical people | 95 | Person–artifact relationships | 127 |
| Artifacts | 133 | | |
| Hotels | 324 | Museum–hotel links | 309 |
| Attractions | 78 | Museum–attraction links | 147 |
| Restaurants | 121 | Museum–restaurant links | 170 |

All 133 artifacts have descriptions. Material is populated for 116, creator for 63 and a photo URL for 32. Fifty of the 127 person–artifact links keep an uncertain relationship type rather than a guessed one. Luxor Museum, Saqqara and the Valley of the Kings have no ticket rows in this export, and published prices should be checked before travel.

## Run locally

The quickest demonstration uses the checked-in Gold CSVs and a local SQLite account store. From the repository root, in PowerShell with [uv](https://docs.astral.sh/uv/):

```powershell
uv sync
uv pip install -r Backend/requirements.txt
$env:UDJAT_DATA_SOURCE = "snapshot"
uv run --no-sync python Backend/manage_accounts.py migrate
uv run --no-sync python -m uvicorn Backend.app:app --port 8819
```

Then open the [local website](http://127.0.0.1:8819/site/) or the [interactive API documentation](http://127.0.0.1:8819/docs). Migration creates the private database under `Backend/instance/` with no seeded accounts. Weather, map tiles and hosted speech or inference services need an internet connection.

**Try a record end to end.** Open the Grand Egyptian Museum (museum ID `gem`) and find the Statue of Ramesses II (artifact `6`). The bridge links it to person `24` with the relationship `named_after`. Ask the assistant about a populated field, then about a missing one: it explains the link to the king and does not invent a sculptor.

## API

| Caller | Endpoints |
| --- | --- |
| Public catalog | `GET /museums`, `/museums/{id}/artifacts`, `/museums/{id}/people`, `/people/{id}/photos`, `/artifacts/{id}/people`, `/hotels`, `/attractions`, `/restaurants` |
| Assistant and planner | `POST /assistant`, `/speak`, `/planner` |
| Authentication | `POST /auth/register`, `/auth/login`, `/auth/logout` |
| Signed-in traveler | `GET /me`, `PUT /me/preferences`, `POST /me/history`, `GET /me/recommendations`, `POST /me/planner`, `POST /me/trips`, `GET /me/trips/{id}` |
| Administrator | `GET /admin/dashboard`, `/admin/model`, `/admin/exports/{dataset}`, `POST /admin/model/train` |

Ownership is derived from the bearer session, and registration creates ordinary travelers only. See the [OpenAPI schema](Backend/openapi.json) and the [accounts and analytics guide](Backend/ACCOUNTS_AND_ANALYTICS.md) for request bodies and error responses.

## Recommendations and admin reporting

The destination-interest model predicts a traveler's next destination from earlier activity, using a 180-day lookback and a 30-day decay half-life. Logistic regression is trained once there are at least 30 usable examples, five travelers and two target destinations. A chronological 80/20 holdout compares it with a popularity baseline using top-three hit rate and mean reciprocal rank. Rules take over when history is insufficient or the model fails validation; an active model contributes 70% of the live score and the rules 30%.

Private activity is stored in `udjat.accounts`, separate from the public Gold catalog. Four aggregate views, `daily_activity`, `interest_forecast`, `model_health` and `trip_activity`, feed the administrator dashboard on the website. Administrator exports leave out names, emails, passwords, session hashes and per-user browsing records.

```powershell
# Train the model locally, in the same snapshot environment as the API
uv run --no-sync python Backend/manage_accounts.py train-model
```

In Databricks, run `Analytics/Databricks/01_initialize_accounts.py` and then `02_train_interests.py`. See [Analytics](Analytics/README.md) for details.

## Configuration and deployment

| Setting | Purpose |
| --- | --- |
| `UDJAT_DATA_SOURCE`, `UDJAT_ACCOUNTS_DB` | Select snapshot mode and optionally override the local account database path. |
| `DATABRICKS_SERVER_HOSTNAME`, `DATABRICKS_HTTP_PATH`, `DATABRICKS_TOKEN` | Connect the backend to the SQL warehouse. Credentials stay server-side. |
| `UDJAT_SCHEMA`, `UDJAT_CACHE_SECONDS`, `HOTEL_PRICE_TABLE` | Gold schema, cache lifetime and hotel rate source (default `udjat.silver.hotel_price_snapshot`). |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_SEARCH_ENABLED` | Structured extraction and its discovery provider. |
| `ALLOWED_ORIGINS` | Browser origins allowed to call the API. |

The [website workflow](.github/workflows/deploy-website.yml) publishes frontend changes on `main` to Azure Storage. The [deployment script](Backend/deploy_azure.sh) packages and deploys the API to Azure App Service with the Azure CLI. Databricks notebook runs, account migrations and model training are released separately. See the [backend notes](Backend/README.md).

## Repository structure

| Location | Contents |
| --- | --- |
| [src/udjat](src/udjat) | Ingestion, data optimization, retrieval, assistant and speech modules |
| [Data/notebooks](Data/notebooks) | Extraction, Gold optimization and museum NLP notebooks |
| [Data/files](Data/files), [Data/Gold](Data/Gold) | Museum runs with evidence, and the versioned serving snapshot |
| [Medallion Structure](Medallion%20Structure) | Databricks Bronze, Silver and Gold pipelines and enrichment notebooks |
| [Backend](Backend) | FastAPI application: catalog, assistant, accounts and trip planner |
| [frontend](frontend) | Bilingual web client |
| [Analytics](Analytics) | Databricks account and model-training jobs |
| [tests](tests) | Ingestion and assistant tests (the Backend folder has its own account, model and website tests) |
| [Deliverables](Deliverables) | Documentation, presentation and architecture diagrams |

Run the tests with:

```powershell
uv run --no-sync python -m unittest discover -s tests -v
uv run --no-sync python -m unittest discover -s Backend -p "test_*.py" -v
```

## Deliverables

| Deliverable | File |
| --- | --- |
| Project documentation | [Udjat-Documentation.docx](Deliverables/Udjat-Deliverables/Udjat-Documentation.docx) |
| Presentation with speaker notes | [Udjat-Project-Discussion.pptx](Deliverables/Udjat-Deliverables/Udjat-Project-Discussion.pptx) |
| Project infographic | [Udjat-Infographic.png](Deliverables/Architecture-Diagrams/Udjat-Infographic.png) |
| Architecture diagrams | [Architecture-Diagrams](Deliverables/Architecture-Diagrams) |

## Team

| Name | Role |
| --- | --- |
| Habiba Khaled | Team leader |
| Seif Eldeen Mostafa | Team member |
| Sara Amr | Team member |

**Instructor:** Eng. Mohamed Hamed

Developed for the Digital Egypt Pioneers Initiative (DEPI), Data Engineering track.

## Acknowledgements

Text and media come from Wikipedia and Wikimedia Commons under their respective licenses; keep the recorded attribution for each image. Map data © OpenStreetMap contributors, weather data from Open-Meteo, and face landmark detection by MediaPipe. Optional MMS voices are licensed for non-commercial use only.
