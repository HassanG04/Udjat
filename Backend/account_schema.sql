CREATE SCHEMA IF NOT EXISTS udjat.accounts;
CREATE SCHEMA IF NOT EXISTS udjat.analytics;

CREATE TABLE IF NOT EXISTS udjat.accounts.users (
    user_id STRING NOT NULL, username STRING NOT NULL, fname STRING NOT NULL,
    lname STRING NOT NULL, email STRING NOT NULL, password_hash STRING NOT NULL,
    role STRING NOT NULL, created_at BIGINT NOT NULL, failures INT NOT NULL,
    locked_until BIGINT NOT NULL
) USING DELTA TBLPROPERTIES ('delta.isolationLevel' = 'Serializable');

ALTER TABLE udjat.accounts.users ADD CONSTRAINT valid_account_role CHECK (role IN ('user', 'admin'));

CREATE TABLE IF NOT EXISTS udjat.accounts.sessions (
    token_hash STRING NOT NULL, user_id STRING NOT NULL, expires_at BIGINT NOT NULL
) USING DELTA;

CREATE TABLE IF NOT EXISTS udjat.accounts.history (
    user_id STRING NOT NULL, event_id STRING NOT NULL, museum_id STRING NOT NULL,
    action STRING NOT NULL, occurred_at BIGINT NOT NULL
) USING DELTA TBLPROPERTIES ('delta.isolationLevel' = 'Serializable');

ALTER TABLE udjat.accounts.history ADD CONSTRAINT valid_action CHECK (action IN ('view', 'like', 'wishlist', 'visit'));

CREATE TABLE IF NOT EXISTS udjat.accounts.preferences (
    user_id STRING NOT NULL, cities_json STRING NOT NULL,
    interests_json STRING NOT NULL, updated_at BIGINT NOT NULL
) USING DELTA TBLPROPERTIES ('delta.isolationLevel' = 'Serializable');

CREATE TABLE IF NOT EXISTS udjat.accounts.trips (
    trip_id STRING NOT NULL, user_id STRING NOT NULL, title STRING NOT NULL,
    request_json STRING NOT NULL, plan_json STRING NOT NULL,
    created_at BIGINT NOT NULL
) USING DELTA TBLPROPERTIES ('delta.isolationLevel' = 'Serializable');

CREATE TABLE IF NOT EXISTS udjat.accounts.interest_models (
    model_id STRING NOT NULL, status STRING NOT NULL, trained_at BIGINT NOT NULL,
    metrics_json STRING NOT NULL, artifact_json STRING,
    training_rows BIGINT NOT NULL, validation_rows BIGINT NOT NULL,
    hit_rate_at_3 DOUBLE, baseline_hit_rate_at_3 DOUBLE, mrr DOUBLE,
    modeled_travelers BIGINT NOT NULL
) USING DELTA;

ALTER TABLE udjat.accounts.interest_models ADD CONSTRAINT valid_model_status CHECK (status IN ('trained','insufficient_data','baseline_preferred'));

CREATE TABLE IF NOT EXISTS udjat.accounts.interest_predictions (
    model_id STRING NOT NULL, user_id STRING NOT NULL, museum_id STRING NOT NULL,
    interest_share DOUBLE NOT NULL
) USING DELTA;

ALTER TABLE udjat.accounts.interest_predictions ADD CONSTRAINT valid_interest_share CHECK (interest_share >= 0 AND interest_share <= 1);

CREATE OR REPLACE VIEW udjat.accounts.destinations AS
SELECT museum_id, museum_name, city,
    CASE
        WHEN LOWER(museum_name) LIKE '%temple%' THEN 'Temples'
        WHEN LOWER(museum_name) LIKE '%pyramid%' OR museum_id IN ('saqqara','valley_of_the_kings') THEN 'Pyramids and tombs'
        WHEN museum_id IN ('islamic_art','coptic') THEN 'Art and religious heritage'
        ELSE 'Museum collections'
    END AS interest,
    COALESCE(artifact_count, 0) AS artifact_count
FROM udjat.gold.museum;

CREATE OR REPLACE VIEW udjat.accounts.user_forecast AS
WITH daily_signals AS (
    SELECT h.user_id, h.museum_id, h.action, MAX(h.occurred_at) AS last_at
    FROM udjat.accounts.history h
    JOIN udjat.accounts.users u ON u.user_id = h.user_id AND u.role = 'user'
    WHERE h.occurred_at BETWEEN UNIX_TIMESTAMP() - 15552000 AND UNIX_TIMESTAMP()
    GROUP BY h.user_id, h.museum_id, h.action, FLOOR(h.occurred_at / 86400)
), evidence AS (
    SELECT s.user_id, d.museum_id, d.city, d.interest,
        SUM((CASE s.action WHEN 'wishlist' THEN 6 WHEN 'like' THEN 4
                           WHEN 'visit' THEN 2 ELSE 1 END)
            * POWER(0.5, (UNIX_TIMESTAMP() - s.last_at) / 2592000.0)) AS weight
    FROM daily_signals s JOIN udjat.accounts.destinations d ON d.museum_id = s.museum_id
    GROUP BY s.user_id, d.museum_id, d.city, d.interest
), ordered_intent AS (
    SELECT h.user_id, h.museum_id, h.occurred_at,
           LAG(h.museum_id) OVER (PARTITION BY h.user_id ORDER BY h.occurred_at, h.event_id) AS previous_id,
           LAG(h.occurred_at) OVER (PARTITION BY h.user_id ORDER BY h.occurred_at, h.event_id) AS previous_at
    FROM udjat.accounts.history h JOIN udjat.accounts.users u ON u.user_id = h.user_id
    WHERE u.role = 'user' AND h.action IN ('like', 'wishlist', 'visit')
      AND h.occurred_at BETWEEN UNIX_TIMESTAMP() - 15552000 AND UNIX_TIMESTAMP()
), transitions AS (
    SELECT previous_id, museum_id, COUNT(DISTINCT user_id) AS travelers
    FROM ordered_intent WHERE previous_id <> museum_id AND previous_at < occurred_at
    GROUP BY previous_id, museum_id HAVING COUNT(DISTINCT user_id) >= 2
), next_choice AS (
    SELECT previous_id, museum_id,
           travelers / (3.0 + SUM(travelers) OVER (PARTITION BY previous_id)) AS tendency
    FROM transitions
), scores AS (
    SELECT e.user_id, d.museum_id, d.museum_name, d.city, d.interest,
        0.25 + SUM(e.weight * (
            CASE WHEN e.museum_id = d.museum_id THEN 1.00 ELSE 0 END +
            CASE WHEN e.city = d.city THEN 0.35 ELSE 0 END +
            CASE WHEN e.interest = d.interest THEN 0.30 ELSE 0 END +
            COALESCE(t.tendency, 0.0))) AS score
    FROM evidence e CROSS JOIN udjat.accounts.destinations d
    LEFT JOIN next_choice t ON t.previous_id = e.museum_id AND t.museum_id = d.museum_id
    GROUP BY e.user_id, d.museum_id, d.museum_name, d.city, d.interest
)
SELECT user_id, museum_id, museum_name, city, interest,
       score / SUM(score) OVER (PARTITION BY user_id) AS interest_share
FROM scores;

CREATE OR REPLACE VIEW udjat.analytics.daily_activity AS
WITH activity AS (
    SELECT DATE_FROM_UNIX_DATE(CAST(FLOOR(h.occurred_at / 86400) AS INT)) AS activity_date,
           COUNT(*) AS events, COUNT(DISTINCT h.user_id) AS active_users,
           SUM(CASE WHEN action = 'wishlist' THEN 1 ELSE 0 END) AS wishlists,
           SUM(CASE WHEN action = 'like' THEN 1 ELSE 0 END) AS likes,
           SUM(CASE WHEN action = 'visit' THEN 1 ELSE 0 END) AS visits
    FROM udjat.accounts.history h JOIN udjat.accounts.users u ON u.user_id = h.user_id
    WHERE u.role = 'user' GROUP BY DATE_FROM_UNIX_DATE(CAST(FLOOR(h.occurred_at / 86400) AS INT))
), registrations AS (
    SELECT DATE_FROM_UNIX_DATE(CAST(FLOOR(created_at / 86400) AS INT)) AS registered_date,
           COUNT(*) AS signups FROM udjat.accounts.users WHERE role = 'user'
    GROUP BY DATE_FROM_UNIX_DATE(CAST(FLOOR(created_at / 86400) AS INT))
)
SELECT COALESCE(a.activity_date, r.registered_date) AS activity_date,
       COALESCE(r.signups, 0) AS signups, COALESCE(a.active_users, 0) AS active_users,
       COALESCE(a.events, 0) AS events, COALESCE(a.wishlists, 0) AS wishlists,
       COALESCE(a.likes, 0) AS likes, COALESCE(a.visits, 0) AS visits
FROM activity a FULL OUTER JOIN registrations r ON r.registered_date = a.activity_date;

CREATE OR REPLACE VIEW udjat.analytics.destination_forecast AS
WITH observed AS (
    SELECT h.museum_id,
        COUNT(DISTINCT CASE WHEN h.action = 'like' THEN h.user_id END) AS liking_travelers,
        COUNT(DISTINCT CASE WHEN h.action = 'wishlist' THEN h.user_id END) AS wishing_travelers,
        COUNT(DISTINCT CASE WHEN h.action = 'visit' THEN h.user_id END) AS visiting_travelers
    FROM udjat.accounts.history h JOIN udjat.accounts.users u ON u.user_id = h.user_id
    WHERE u.role = 'user' AND h.occurred_at BETWEEN UNIX_TIMESTAMP() - 15552000 AND UNIX_TIMESTAMP()
    GROUP BY h.museum_id
)
SELECT d.museum_id, d.museum_name, d.city, d.interest,
       COUNT(f.user_id) AS modeled_travelers,
       COALESCE(AVG(f.interest_share), 0.0) AS forecast_share,
       COALESCE(MAX(o.liking_travelers), 0) AS liking_travelers,
       COALESCE(MAX(o.wishing_travelers), 0) AS wishing_travelers,
       COALESCE(MAX(o.visiting_travelers), 0) AS visiting_travelers
FROM udjat.accounts.destinations d LEFT JOIN udjat.accounts.user_forecast f ON f.museum_id = d.museum_id
LEFT JOIN observed o ON o.museum_id = d.museum_id
GROUP BY d.museum_id, d.museum_name, d.city, d.interest;

CREATE OR REPLACE VIEW udjat.analytics.interest_forecast AS
WITH latest AS (
    SELECT model_id, status, trained_at FROM udjat.accounts.interest_models
    ORDER BY trained_at DESC, model_id DESC LIMIT 1
), predictions AS (
    SELECT p.museum_id, COUNT(*) AS modeled_travelers, AVG(p.interest_share) AS forecast_share
    FROM udjat.accounts.interest_predictions p JOIN latest r ON p.model_id = r.model_id
    JOIN udjat.accounts.users u ON u.user_id = p.user_id AND u.role = 'user'
    GROUP BY p.museum_id
)
SELECT f.museum_id, f.museum_name, f.city, f.interest,
    CASE WHEN COALESCE(r.status,'not_trained') <> 'trained' THEN f.modeled_travelers ELSE COALESCE(p.modeled_travelers,0) END AS modeled_travelers,
    CASE WHEN COALESCE(r.status,'not_trained') <> 'trained' THEN f.forecast_share ELSE COALESCE(p.forecast_share,0.0) END AS forecast_share,
    f.liking_travelers, f.wishing_travelers, f.visiting_travelers,
    COALESCE(r.status,'not_trained') AS model_status,
    CASE WHEN r.status = 'trained' THEN r.trained_at END AS snapshot_at
FROM udjat.analytics.destination_forecast f LEFT JOIN predictions p ON p.museum_id = f.museum_id
LEFT JOIN latest r ON 1=1;

CREATE OR REPLACE VIEW udjat.analytics.model_health AS
SELECT model_id, status, trained_at, training_rows, validation_rows,
    hit_rate_at_3, baseline_hit_rate_at_3, mrr, modeled_travelers
FROM udjat.accounts.interest_models ORDER BY trained_at DESC, model_id DESC LIMIT 1;

CREATE OR REPLACE VIEW udjat.analytics.trip_activity AS
SELECT DATE_FROM_UNIX_DATE(CAST(FLOOR(t.created_at / 86400) AS INT)) AS activity_date,
    COUNT(*) AS saved_trips, COUNT(DISTINCT t.user_id) AS trip_planners
FROM udjat.accounts.trips t JOIN udjat.accounts.users u ON u.user_id = t.user_id
WHERE u.role = 'user'
GROUP BY DATE_FROM_UNIX_DATE(CAST(FLOOR(t.created_at / 86400) AS INT));
