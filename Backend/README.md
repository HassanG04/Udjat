# Udjat website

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

To publish both Azure resources, check out the intended commit on `main`, sign in
to the Azure subscription that owns the app and storage account, and run
`bash Backend/deploy_azure.sh`. The account needs permission to deploy App Service
and upload to the storage account's static website container. The script checks
the new API, Databricks-backed tabs, assistant and planner before uploading the
frontend. It verifies the same release identifier at both Azure endpoints.
