# Udjat

**Egypt’s museums, one journey** · Digital Egypt Pioneers Initiative, Data Engineering

Udjat helps visitors explore Egyptian collections in Arabic or English, ask questions about a selected object, and estimate the cost of visiting its museum. Behind the website, a Python ingestion pipeline preserves source evidence, Databricks refines it into queryable tables, and FastAPI serves the same records to the catalog, assistant and trip planner.

[Visitor website](https://udjatweb.z1.web.core.windows.net) · [API explorer](https://udjat-museum-api-cad3fmd4cdhnb6bd.uaenorth-01.azurewebsites.net/docs) · [Project infographic](Deliverables/Udjat-Infographic.png) · [System architecture](Deliverables/Udjat-System-Design.jpg)

## What a visitor can do

| Experience | How it works |
| --- | --- |
| Explore a collection | Browse museums and archaeological sites, search people and artifacts, and follow the recorded relationship between an object and a person. Museum pages include tickets, a Leaflet map, nearby places and a seven-day Open-Meteo forecast. |
| Ask an object-specific question | The assistant uses the selected record, lexical retrieval, aliases and optional dense representations to locate evidence. Replies can cite sources or explain a missing attribute. |
| Hear a historical figure speak | The client can request synthesized audio or use browser speech. MediaPipe landmarks and WebGL animate suitable portraits. Images of human remains are excluded from animation. |
| Estimate a trip | Saver, balanced and premium strategies rank nearby hotels using location, ratings and available rates. Estimates use two travelers per room, one night per day and foreign-adult admission. Food and transport are separate. |
| Save and personalize | Signed-in travelers can set preferences, record destination interactions, receive recommendations and save generated itineraries. The interface supports Arabic and English, light and dark themes, and reduced motion. |

## Run the website locally

The quickest demonstration uses the checked-in Gold CSVs and a local SQLite account store. From the repository root, use PowerShell with **uv** and the project’s Python 3.14 environment.

~~~powershell
uv sync
uv pip install -r Backend/requirements.txt
$env:UDJAT_DATA_SOURCE = "snapshot"
uv run --no-sync python Backend/manage_accounts.py migrate
uv run --no-sync python -m uvicorn Backend.app:app --port 8819
~~~

Open [the local website](http://127.0.0.1:8819/site/) or [interactive API documentation](http://127.0.0.1:8819/docs). Migration creates the private database under **Backend/instance/** with zero seeded accounts. External weather, map tiles and hosted speech or inference services depend on connectivity. Snapshot mode can recommend hotels even when a usable nightly rate is missing.

**Try a record from end to end.** Open the Grand Egyptian Museum (museum ID **gem**) and find the Statue of Ramesses II (artifact **6**). The bridge connects it to person **24** with the relationship **named_after**. Open the assistant with that artifact selected, then compare a question about a populated field with one about a missing field. The stored relationship explains the association with the king. It supplies no sculptor attribution.

## From source pages to Gold

| Stage | Tools and output | Engineering decision |
| --- | --- | --- |
| Discovery and extraction | Python, Wikipedia, Gemini, source pages, audit files and per-museum CSVs | Retain quotations and URLs. Enrich missing attributes and leave unresolved values blank. |
| Bronze | Unity Catalog museum volumes and Delta tables for raw text, facts and parameters | Load one museum at a time so its source slice can be refreshed independently. |
| Silver | Spark and Spark SQL normalize subjects and write rejected rows with reasons | Preserve invalid names or types for review. |
| Gold | Delta merges produce museum, ticket, person and artifact entities plus relationship tables | Match people by normalized person key and artifacts by museum plus object key. Store relationship meaning and distance on the appropriate bridge. |
| Enrichment | SerpApi for nearby hotels, restaurants and attractions. OpenCV for portrait checks | Keep destination links and media suitability distinct from object descriptions. |
| Serving | FastAPI on Azure App Service, Databricks SQL warehouse, static JavaScript website on Azure Storage | Catalog reads use a configurable cache. The implementation defaults to 3,600 seconds and can serve the previous result during a background refresh. |

### Load or refresh a museum

1. Configure the extraction provider and run **uv run python -m udjat.ingestion --museum "Coptic Museum"**. Inspect the museum’s source pages, evidence, manifest and raw, facts and parameters CSVs. Use **--limit** for a smaller run or **--no-enrich** to skip web enrichment.
2. Add or update the destination in **museums_prices_locations.csv** and upload the three source CSVs to its **udjat.bronze.&lt;museum_id&gt;_raw_data** volume.
3. In Databricks, run **udjat_hotels_tables**, **udjat_workflow**, **udjat_hotels_notebook** and **udjat_person_avatars**, in that order. The workflow discovers eligible volumes and invokes the per-museum notebook.
4. Inspect Silver rejects, duplicate keys, Gold counts and a sample of source-backed fields. Check the museum’s collection and nearby-place endpoints after the service cache refreshes.

## Catalog coverage

Counts below refer to the [checked-in Gold exports](Data/Gold) at revision **7a04a8a**. A destination can be a museum or an archaeological site.

| Entity | Rows | Association or supporting table | Rows |
| --- | ---: | --- | ---: |
| Museums and sites | 17 | Museum ticket records | 14 |
| Historical people | 95 | Person–artifact relationships | 127 |
| Artifacts | 133 | | |
| Hotels | 324 | Museum–hotel links | 309 |
| Attractions | 78 | Museum–attraction links | 147 |
| Restaurants | 121 | Museum–restaurant links | 170 |

All 133 artifact rows have descriptions. Material is populated for 116, creator for 63 and a photo URL for 32. Fifty of the 127 person–artifact links retain an uncertain relationship type. Luxor Museum, Saqqara and the Valley of the Kings lack ticket rows in this export. Other published prices also need date checks before travel. Catalog coverage varies by institution.

## API and account boundaries

| Caller | Representative endpoints |
| --- | --- |
| Public catalog | GET /museums, /museums/{id}/artifacts, /museums/{id}/people, /people/{id}/photos, /artifacts/{id}/people, /hotels, /attractions and /restaurants |
| Public assistant and planner | POST /assistant, /speak and /planner |
| Authentication | POST /auth/register, /auth/login and /auth/logout |
| Signed-in traveler | GET /me, PUT /me/preferences, POST /me/history, GET /me/recommendations, POST /me/planner, POST /me/trips and GET /me/trips/{id} |
| Administrator | GET /admin/dashboard, /admin/model and /admin/exports/{dataset}, plus POST /admin/model/train |

The API derives ownership from the bearer session. History writes use a client-generated event UUID for retries. Registration creates ordinary travelers. Administrative provisioning is a separate trusted operation. See the [OpenAPI schema](Backend/openapi.json) and [accounts and analytics guide](Backend/ACCOUNTS_AND_ANALYTICS.md) for request bodies, ownership checks and error responses.

## Recommendations and Power BI

The destination-interest model predicts the next distinct positive interaction from earlier behavior. It uses a 180-day lookback and a 30-day decay half-life. Logistic regression requires at least 30 usable examples, five travelers and two target destinations. A chronological 80/20 holdout compares the model with popularity using top-three hit rate and mean reciprocal rank. Rules serve recommendations when history is insufficient or validation rejects the model. An active model contributes 70% of the live score and rules contribute 30%.

The three Power BI pages cover activity, destination interest, and model quality with saved trips. Four aggregate views supply them: **daily_activity**, **interest_forecast**, **model_health** and **trip_activity**. A saved itinerary counts as planning activity. Affinity scores describe relative interest. Model metrics stay blank until an evaluation exists.

~~~powershell
# Use the same snapshot environment as the local API.
uv run --no-sync python Backend/manage_accounts.py train-model
uv run --no-sync python Analytics/PowerBI/build_local.py
~~~

Open **Backend/instance/PowerBI/Udjat.pbip** for the local import report. Rebuild and refresh after new activity. For Databricks, use **Analytics/Databricks/01_initialize_accounts.py** and **02_train_interests.py**, then open **Analytics/PowerBI/Udjat.pbip** with the intended private reporting identity. Live DirectQuery and private publication require workspace verification. [Analytics setup](Analytics/README.md)

## Configuration and deployment

| Setting | Purpose |
| --- | --- |
| UDJAT_DATA_SOURCE, UDJAT_ACCOUNTS_DB | Select snapshot mode and optionally override the local private database path. |
| DATABRICKS_SERVER_HOSTNAME, DATABRICKS_HTTP_PATH, DATABRICKS_TOKEN | Connect the backend to its SQL warehouse. Keep credentials server-side. |
| UDJAT_SCHEMA, UDJAT_CACHE_SECONDS, HOTEL_PRICE_TABLE | Select the Gold schema, table-cache lifetime and hotel rate source. Default rate source is udjat.silver.hotel_price_snapshot. |
| GEMINI_API_KEY, GEMINI_MODEL, GEMINI_SEARCH_ENABLED | Configure structured extraction and its discovery provider. |
| ALLOWED_ORIGINS | Configure browser origins permitted to call the API. |

The [website workflow](.github/workflows/deploy-website.yml) publishes frontend changes on main to Azure Storage. The [API deployment script](Backend/deploy_azure.sh) packages the backend for App Service. Warehouse notebook runs, account migrations, model training and private reporting have separate release steps. [Backend configuration and release notes](Backend/README.md)

## Repository guide

| Location | Contents |
| --- | --- |
| [src/udjat](src/udjat) | Reusable ingestion, data optimization, retrieval, assistant and speech modules |
| [Data/notebooks](Data/notebooks) | Extraction, Gold optimization and museum NLP training notebooks |
| [Data/files](Data/files) and [Data/Gold](Data/Gold) | Museum runs and evidence, plus the versioned serving snapshot |
| [Medallion Structure](Medallion%20Structure) | Databricks pipelines and enrichment notebooks |
| [Backend](Backend) and [frontend](frontend) | FastAPI application, accounts, catalog and planner, plus bilingual web client |
| [Analytics](Analytics) | Databricks model jobs, reporting views and Power BI project |
| [tests](tests) | Ingestion and assistant tests. Backend also contains account, reporting, model and website checks. |

~~~powershell
uv run --no-sync python -m unittest discover -s tests -v
uv run --no-sync python -m unittest discover -s Backend -p "test_*.py" -v
~~~

## Deliverables and credits

[Project report](Deliverables/Udjat-Documentation.docx) · [Discussion slides with speaker notes](Deliverables/Udjat-Project-Discussion.pptx) · [System design](Deliverables/Udjat-System-Design.jpg) · [Project infographic](Deliverables/Udjat-Infographic.png)

**Team:** Seif Eldeen Mostafa, Habiba Khaled and Sara Amr. **Instructor:** Mohamed Hamed. Developed for the Digital Egypt Pioneers Initiative data engineering track.

Wikipedia and Wikimedia Commons supply text and media under their respective licenses. Retain the recorded attribution for each image. Map credits belong to OpenStreetMap contributors, weather data to Open-Meteo, and face landmark detection to MediaPipe. Optional MMS voices have non-commercial licensing terms.

