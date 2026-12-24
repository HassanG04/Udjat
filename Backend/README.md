# Udjat website

See [accounts and analytics](ACCOUNTS_AND_ANALYTICS.md) for setup. Admin
tools run separately from the visitor service. No accounts are seeded.

Build the [visitor site](../RELEASE.md) before starting the server. For a local run, set `UDJAT_DATA_SOURCE=snapshot` and run
`python Backend/manage_accounts.py migrate` once before starting the API.
This creates the persistent account database in `Backend/instance/accounts.sqlite3`.
Build the local Power BI report with `python Analytics/PowerBI/build_local.py`.

From the repository root, set `UDJAT_DATA_SOURCE=snapshot` in your environment
to use the checked-in exports. Install `Backend/requirements.txt` and run
`python -m uvicorn Backend.app:app --port 8819`. Open
[the local site](http://127.0.0.1:8819/site/). Run the catalog, assistant and trip
checks with `python -m unittest discover -s Backend -p "test_website.py"`.

Azure App Service uses Databricks by default. Keep the warehouse token and
`DATABRICKS_SERVER_HOSTNAME` and `DATABRICKS_HTTP_PATH` in its application settings.
`UDJAT_SCHEMA` defaults to `udjat.gold`. The API identity needs SELECT on
`museum`, `artifact`, `person`, `person_artifact`, `museum_ticket`, `hotel`
and `museum_hotel`. For budget estimates it also reads
`udjat.silver.hotel_price_snapshot`, which can be overridden with `HOTEL_PRICE_TABLE`.
The checked-in hotel exports contain no rate history. If price snapshots are
unavailable, the site can recommend nearby stays and shows their price as unknown.
USD and EUR figures use daily EGP conversions.

The planner trains a random-forest regressor from hotel location, class, type and
review count to estimate guest rating. It checks actual coordinates and keeps only
stays within 10 km of each museum, then ranks eligible stays using the estimated
rating, observed reviews, proximity and available rates. The existing museum
assistant retrieves and cites catalog records. Browser speech is available where
supported.

For a backend-only release, first run
[`01_initialize_accounts.py`](../Analytics/Databricks/01_initialize_accounts.py)
in the project's Databricks workspace. Wait for the table and view checks to finish.
From a checkout with Azure CLI access to the existing App Service, run
`bash Backend/deploy_azure.sh --backend-only`.

To deploy the same working tree from **Azure Cloud Shell (Bash)**, build the upload
with `python Backend/package_release.py udjat-cloud-release.zip --cloud-shell`.
Upload that ZIP using Cloud Shell's file upload, then run the following in its
upload directory. The bundle includes the backend sources and verification scripts.

```bash
release_dir=$(mktemp -d) &&
  unzip -q udjat-cloud-release.zip -d "$release_dir" &&
  bash "$release_dir/Backend/deploy_azure.sh" --backend-only
```

The script verifies access restrictions and a session lookup. Set a temporary
visitor session in UDJAT_SMOKE_TOKEN to check the exact release, catalog,
assistant and planner. See [release safeguards](../RELEASE.md).
