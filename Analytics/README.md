# Udjat admin analytics

## Local database and Power BI

With the backend requirements installed, run these commands from the repository root:

```powershell
$env:UDJAT_DATA_SOURCE = "snapshot"
python Backend/manage_accounts.py migrate
python Backend/manage_accounts.py train-model
python Analytics/PowerBI/build_local.py
```

Open `Backend/instance/PowerBI/Udjat.pbip`. The report imports aggregate data from
the local database snapshot. Run the builder again and refresh the report after
new activity. A fresh installation has zero accounts and reports insufficient
training history.

## Databricks and Power BI Service

1. Import `Databricks/01_initialize_accounts.py` into the existing Databricks
   workspace and run it against the chosen catalog. It creates account/analytics
   infrastructure without creating admins or modifying gold museum data.
2. Deploy the backend with its Databricks warehouse settings. The existing backend
   deployment script includes the new account and model modules.
3. Anti-Gravity can integrate the frontend using
   [the API contract](../Backend/ACCOUNTS_AND_ANALYTICS.md) and
   [the OpenAPI schema](../Backend/openapi.json).
4. Record actual signed-in interactions through `/me/history`. Users can set their
   interests and save generated trip playlists through the authenticated endpoints.
5. Run `Databricks/02_train_interests.py` to fit/evaluate the interest model. A new
   system has no sufficient training history and reports that state honestly.
6. Open `PowerBI/Udjat.pbip` in Power BI Desktop, authenticate the Databricks
   connection, and inspect the three report pages. `PowerBI/publish.py` supports
   private publication once the publishing identity and connection are available.

Reporting views are `daily_activity`, `interest_forecast`, `model_health`, and
`trip_activity` under `udjat.analytics`. API exports are admin-only and exclude
names, emails, passwords, session hashes, and per-user browsing records.

The latest trained model is validated against popularity on a chronological
holdout. Interest shares describe relative affinity, not bookings or visitor-count
forecasts. Training metrics from unit-test fixtures are not production accuracy.

No live migration, publication, or administrator provisioning has been performed
from this environment. Databricks and Fabric credentials are not configured here.
