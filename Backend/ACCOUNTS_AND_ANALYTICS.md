# Accounts, trip playlists, and admin analytics

## Database

### Local development

From the repository root with the backend requirements installed, run in PowerShell:

```powershell
$env:UDJAT_DATA_SOURCE = "snapshot"
python Backend/manage_accounts.py migrate
python -m uvicorn Backend.app:app --port 8819
```

The migration creates `Backend/instance/accounts.sqlite3` with zero seeded accounts.
Re-running it preserves registered accounts, sessions, preferences, history and saved trips.
SQLite enforces unique usernames, emails, event IDs per traveler and session digests.
Use `UDJAT_ACCOUNTS_DB` to choose a different private file. The local report and database
are outside the static website and excluded from Git.

### Databricks

Run `python Backend/manage_accounts.py migrate` against the project's configured
Databricks SQL warehouse. The command is additive and rerunnable: it creates missing
tables, refreshes derived views, checks duplicate identities, and reads back all
objects. It does not create admins, seed users, train on fake history, or alter gold
museum data. From Databricks itself, import and run
`Analytics/Databricks/01_initialize_accounts.py`; it needs no warehouse token in the
notebook. Change CATALOG/GOLD_SCHEMA if needed.

| Table | Purpose |
| --- | --- |
| `udjat.accounts.users` | `user_id`, `username`, `fname`, `lname`, `email`, `password_hash`, `role`, creation time, failed-login count and temporary lock |
| `udjat.accounts.sessions` | SHA-256 digest of a random bearer token, owner, expiry |
| `udjat.accounts.history` | Owner, client-generated event UUID, destination, action, server timestamp |
| `udjat.accounts.preferences` | Owner-selected cities and interest categories |
| `udjat.accounts.trips` | Owner, title, original planning request, generated itinerary, creation time |
| `udjat.accounts.interest_models` | Model/version metadata, numeric JSON weights, evaluation and publication timestamp |
| `udjat.accounts.interest_predictions` | Complete per-run destination-affinity snapshots |

Roles are `user` and `admin`, in the same account table. The API accepts `password`
at registration/login but stores only salted PBKDF2-SHA256 hashes (600000 rounds).
Responses and analytics never contain passwords, hashes, or session digests.
Registration fixes role=user and rejects caller-supplied role. Admin provisioning
is exclusively a trusted CLI operation, intentionally deferred until later.

Username and email are normalized to lowercase. The writer checks both before
insertion, using serializable Delta statements and retries on rolled-back conflicts.
Databricks does not enforce unique/primary/foreign keys: migration checks are not a
substitute for a live concurrent-registration test. Run that integration check before
multiple API replicas or public launch; use an operational database with enforced
uniqueness if stronger transactional guarantees are needed. No such guarantee has
been inferred from SQLite tests.

## Frontend contract for Anti-Gravity

The frontend is owned by Anti-Gravity. All routes below are implemented server-side.
`Backend/openapi.json` is a generated schema snapshot; the running backend also
serves `/openapi.json` and `/docs` for integration.
Use `Authorization: Bearer <access_token>` for authenticated requests over HTTPS.
Tokens expire in seven days; logout revokes the current session. No user ID is
accepted from the browser for selecting someone else's history or trips.

| Method and path | Auth | Request / result |
| --- | --- | --- |
| `POST /auth/register` | Public | `username,fname,lname,email,password`; returns public profile with role=user |
| `POST /auth/login` | Public | `identifier` (username or email), `password`; returns bearer token, expiry, user |
| `POST /auth/logout` | User | Revokes current token; 204 |
| `GET /me` | User | Current public profile |
| `GET /preferences/options` | Public | Available cities and interest categories from the catalog |
| `GET /me/preferences` | User | Own selected cities/interests |
| `PUT /me/preferences` | User | `{"cities":["Luxor"],"interests":["Temples"]}` |
| `POST /me/history` | User | `event_id` UUID, `museum_id`, action=`view/like/wishlist/visit` |
| `GET /me/history?limit=50` | User | Own recent events |
| `GET /me/recommendations` | User | Ranked destinations, explanations, affinity shares, source and model status |
| `POST /me/planner` | User | Existing budget/days/travelers/currency/city/museum planner request; personalized preview |
| `POST /me/trips` | User | Same planner request plus `title`; generates and saves a trip, returns ID and plan |
| `GET /me/trips` | User | Own saved trip titles, IDs and creation times |
| `GET /me/trips/{id}` | Owner | Saved request and itinerary |
| `DELETE /me/trips/{id}` | Owner | Deletes own saved trip; 204 |
| `GET /admin/dashboard?days=30` | Admin | Overview, daily activity, destination affinity and model status |
| `GET /admin/analytics?days=30` | Admin | Existing daily-activity and rules-score compatibility endpoint |
| `GET /admin/model` | Admin | Latest training/evaluation status; excludes model weights and PII |
| `POST /admin/model/train` | Admin | Run bounded retraining; prefer the job/CLI for larger history |
| `GET /admin/exports/{dataset}` | Admin | CSV: `daily_activity`, `interest_forecast`, `model_health`, `trip_activity` |

Send a view event after a deliberate destination open; do not send an event on every
render. Reuse an event UUID when retrying the same request. Reusing it for a different
destination/action returns 409. Events are additive signals, not a wishlist-toggle
state or proof of an independently confirmed real-world visit. Do not infer bookings
from trip creation. A generated trip is not automatically recorded as a visit.

Responses under `/auth`, `/me`, and `/admin` are `Cache-Control: no-store`. Unauthenticated
requests return 401; ordinary users receive 403 for admin resources. Other users'
saved trip IDs return 404. Never send Databricks credentials to the frontend. Choose
the frontend's secure session-storage strategy before production integration.
Render user names and saved-trip titles as text, rather than interpolating them as HTML.

## Interest model

The target is the **next distinct positive destination interaction**, using likes,
wishlists and self-reported visits as implicit intent. This is not a time-series
forecast of future visitor numbers or a calibrated probability of booking.

Features represent the traveler's preceding places, cities, interest categories,
and last positive destination. Signals have a 30-day half-life, a 180-day history
window, and daily per-user/place/action deduplication. Future events and unknown
destinations are excluded. Usernames, email, names, and password hashes are never
model features. Small preferences help new users before interaction history exists.

Training requires at least 30 usable next-intent examples, five travelers, and two
target classes. Logistic regression is evaluated on a global chronological 80/20
split. The training partition is fit without held-out events; the target event is
excluded from its feature vector. Report hit rate at 3, mean reciprocal rank, and a
training-only popularity baseline. A model that loses to that baseline stays inactive.
Successful evaluation is followed by fitting the selected model on all available
history. JSON numeric coefficients are stored without executable pickle artifacts.

Live recommendations blend learned scores (70%) with the rules/preferences score
(30%). Existing SQL fallback also uses recency and observed destination transitions.
Scores are normalized **relative affinity**, not certainty about where a user will go.
New visitors without preferences/history get an explicitly labeled catalog fallback.
The default state is not_trained. Insufficient data and evaluation failures are
reported honestly and keep the rules active.

Run `python Backend/manage_accounts.py train-model`, or import
`Analytics/Databricks/02_train_interests.py`. The latter can be a Databricks Job entry
point; no recurring job has been created by this change. Training is bounded to
200000 events and recommendation reads to the most recent 10000 per user. Larger
workloads need a distributed implementation. Prediction rows are written before
publishing the model run, preventing readers from selecting an incomplete snapshot.
Power BI uses a trained model's last complete history-based snapshot; live API results also use
the user's latest preferences and events and can therefore differ. Refresh after
retraining to see a new batch snapshot.

## Dashboard and Power BI

For the local dashboard, set `UDJAT_DATA_SOURCE=snapshot` in the terminal and run
`python Analytics/PowerBI/build_local.py`. Open the resulting
`Backend/instance/PowerBI/Udjat.pbip` in Power BI Desktop. Its four import queries
read a single aggregate JSON snapshot. After collecting activity or training, rerun
the builder and select **Refresh** in Desktop. When training has insufficient data,
the dashboard uses current history for destination interest and leaves model accuracy blank.

The admin dashboard backend returns total travelers, registrations in the period,
distinct active travelers across the period, events, saved trips, trip planners,
daily series, observed likes/wishlists/visits, destination interest shares, model
status and evaluation. Reporting uses UTC. Daily active counts must not be summed
and labeled as unique monthly travelers. A saved trip is a planning event, not revenue.

Open `Analytics/PowerBI/Udjat.pbip` in Power BI Desktop with PBIP support. The report
has activity, destination-interest, and model-quality/saved-trip pages, backed by
DirectQuery to the Databricks analytics views. The warehouse host/path currently
match the existing project; change the M connection expressions if moving workspaces.
Authenticate via Power BI's Databricks connection settings, never by embedding a
token in `model.bim`. Training-quality cards remain blank until evaluation exists.

`Analytics/PowerBI/publish.py` publishes only into the private Udjat workspace it
identifies; it requires an authorized Fabric token or Azure CLI login and appropriate
Power BI/Fabric entitlement. The website's admin role does not itself grant Power BI
workspace access. Keep the report private and restrict analytics-view SELECT access
to the reporting identity. No public embed or public sharing is enabled.

## Verification and rollout

Run `python -m unittest discover -s Backend -p "test_*.py" -v` with backend dependencies
installed. Tests exercise real handlers/SQL through a local dialect adapter and real
sklearn fitting on synthetic **test-only** events; they do not claim production model
accuracy. Rebuild embedded Databricks notebooks with
`python Analytics/build_databricks_notebooks.py` after changing the schema/model.
Rebuild the extra PBIP page with `python Analytics/PowerBI/extend_report.py`.

Local verification on 2026-12-02 covered 27 backend, model and report checks,
including concurrent registration and a repeat migration. The development database
contains zero traveler or admin accounts. Training on that database recorded
`insufficient_data`. The report bindings and all four aggregate datasets were
checked locally. Power BI Desktop rendering and Databricks DirectQuery remain
unverified.
