# Hassan Gebril’s contributions to Udjat

**Digital Egypt Pioneers Initiative (DEPI) · Data Engineering Track**

**Contribution period** — 26 November to 2 December 2026

Hassan connected Udjat’s museum data to three visitor experiences. Visitors can ask a historical figure about an artifact, compare trip packages within a group budget, and save an itinerary to their account. He also built the reporting tools that let administrators review activity and evaluate destination recommendations.

## Museum assistant and talking portraits

Hassan built the retrieval-augmented generation (RAG) assistant around museum records, biographies, ticket information, and links between people and artifacts. He combined keyword ranking with approximate name matching and added checks that compare answers with retrieved evidence. Visitors can inspect supporting quotations and source links.

He developed an English and Arabic intent classifier using word and character TF-IDF features with logistic regression. Its training set contains **287 normalized examples across 17 intents**. The classifier helps distinguish similar questions such as “What are you famous for?” and “Are you related to anyone famous?” The second question needs evidence about family relationships.

Hassan also added first-person replies, English and Egyptian Arabic speech, and portrait animation synchronized with audio. The API supports an optional Qwen generator. The supervised training work covered the intent classifier.

[Retrieval and personas](src/udjat/assistant/enhanced_nlp.py) · [Intent training](src/udjat/assistant/nlp_trainer.py) · [Speech](src/udjat/assistant/tts.py)

## Trip planning and recommendations

Hassan developed three components that answer different travel questions.

| Visitor question | Hassan’s implementation |
| --- | --- |
| Which nearby hotel might suit me? | Trained a gradient boosting regressor on recorded guest ratings. The planner combines rating estimates with distance, price, and traveler preferences. |
| What can my group do within budget? | Built rules for selecting museums, tickets, hotels, restaurants, and nearby attractions. Visitors can compare three packages, keep one hotel as a base, and follow booking links. |
| Which destination might interest me next? | Built a logistic regression model using views, likes, wishlist additions, and visits. Recent interactions carry more weight. New visitors can start with their selected cities and interests. |

The interest model predicts the next distinct destination a traveler is likely to engage with. Hassan added a chronological evaluation that compares its top three suggestions with a popularity ranking. The system keeps rule-based recommendations when history is insufficient or the model scores below that baseline.

[Trip planner](Backend/trip_planner.py) · [Interest model](Backend/interests.py) · [Databricks training notebook](Analytics/Databricks/02_train_interests.py)

## Data, application, and reporting

- **Data quality and API.** Hassan added cleaning, coordinate validation, hotel deduplication, and proximity calculations. He built a cached catalog for FastAPI that reads Databricks tables or local snapshots. The [Gold snapshots](Data/Gold/) include 17 museums and sites, 95 people, 133 artifacts, and 324 hotel records.
- **Website.** He connected the existing frontend to the API, added English and Arabic language controls, refined the trip comparison cards, and corrected mobile layout issues with the Nile journey and map markers.
- **Accounts.** He implemented registration, sign-in, expiring sessions, role-based access, preferences, activity history, and saved trips. He added account storage for Databricks and local SQLite development.
- **Power BI.** He built the semantic model and three report pages titled *Traveler activity*, *Destination interest*, and *Model quality and saved trips*. The reporting views aggregate activity and exclude personal account details.

[Data preparation](src/udjat/data_optimization.py) · [Catalog](Backend/catalog.py) · [Website](frontend/app.js) · [Accounts](Backend/accounts.py) · [Power BI project](Analytics/PowerBI/Udjat.pbip)

## Verification and attribution

Hassan added automated tests, API documentation, and Azure deployment scripts. A local check of the [museum assistant](tests/test_museum_chat.py) and [destination interest](Backend/test_interests.py) suites passed **42 tests**. These tests use controlled examples and do not measure accuracy with live visitors.

This summary covers 24 non-merge commits and one merge credited to `Hassan Gebril` and `hassang04` on `main` through `9f677c2`. Key changes include `db17bd6` (assistant), `667a592` (Gold data and API integration), `96d2a74` (intent classifier), `f193b79` (planner), and `e240c76` (accounts and analytics).
