# Databricks notebook source
# MAGIC %md
# MAGIC # Train and evaluate next-destination interests
# MAGIC Run initialization first. Uses real traveler history and never generates demo users.
# MAGIC This is a job entry point: schedule in Databricks Jobs if ongoing refresh is desired.

# COMMAND ----------
# MAGIC %pip install "scikit-learn>=1.5,<2" "numpy>=1.26,<3"

# COMMAND ----------
dbutils.library.restartPython()

# COMMAND ----------

import re
CATALOG = "udjat"
GOLD_SCHEMA = "gold"
if not all(re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", name) for name in (CATALOG, GOLD_SCHEMA)):
    raise ValueError("Use catalog/schema identifiers, without SQL expressions")
def target_sql(sql):
    for source, target in {"udjat.gold": f"`{CATALOG}`.`{GOLD_SCHEMA}`",
                           "udjat.accounts": f"`{CATALOG}`.`accounts`",
                           "udjat.analytics": f"`{CATALOG}`.`analytics`"}.items():
        sql = sql.replace(source, target)
    return sql

# COMMAND ----------
# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Next-destination interest model and reproducible, time-ordered evaluation.

Only real view/like/wishlist/visit events are training input. Cold-start scores are
explainable rules, not claimed learned predictions or booking probabilities.
Model persistence is numeric JSON, never executable pickle/joblib payloads.
"""
from collections import Counter, defaultdict
from itertools import groupby
import json
import time
from uuid import uuid4

import numpy as np

VERSION = "next-intent-logistic-v1"
WEIGHTS = {"view": 1.0, "visit": 2.0, "like": 4.0, "wishlist": 6.0}
HORIZON = 180 * 86400
HALF_LIFE = 30 * 86400
MIN_EXAMPLES = 30
MIN_USERS = 5


def eligible_events(events, destinations, now):
    """One signal per user/destination/action/UTC day; reject future/unknown data."""
    unique = {}
    for event in events:
        at = int(event["occurred_at"])
        if (event["museum_id"] not in destinations or event["action"] not in WEIGHTS
                or not now - HORIZON <= at <= now):
            continue
        key = (event["user_id"], event["museum_id"], event["action"], at // 86400)
        if key not in unique or (at, str(event["event_id"])) < (int(unique[key]["occurred_at"]), str(unique[key]["event_id"])):
            unique[key] = dict(event, occurred_at=at)
    return sorted(unique.values(), key=lambda e: (e["occurred_at"], str(e["event_id"])))


def profile_features(history, destinations, at):
    totals = Counter()
    last = None
    for event in history:
        age = at - int(event["occurred_at"])
        if not 0 <= age <= HORIZON:
            continue
        mid = event["museum_id"]
        if mid not in destinations:
            continue
        d = destinations[mid]
        weight = WEIGHTS[event["action"]] * 0.5 ** (age / HALF_LIFE)
        totals["place:" + mid] += weight
        totals["city:" + d["city"]] += weight
        totals["topic:" + d["interest"]] += weight
        if event["action"] != "view":
            last = mid
    scale = max(1.0, sum(v for k, v in totals.items() if k.startswith("place:")))
    result = {k: float(v / scale) for k, v in totals.items()}
    if last:
        result["last:" + last] = 1.0
    return result


def examples(events, destinations, now):
    states = {}
    rows = []
    for at, group in groupby(eligible_events(events, destinations, now), key=lambda e: e["occurred_at"]):
        batch = list(group)
        for uid in {event["user_id"] for event in batch}:
            state = states.setdefault(uid, {"totals": Counter(), "at": at, "last": None, "last_at": None})
            factor = 0.5 ** ((at - state["at"]) / HALF_LIFE)
            state["totals"] = Counter({key: value * factor for key, value in state["totals"].items()})
            state["at"] = at
        # All labels at a tied timestamp use strictly earlier evidence.
        for event in batch:
            state = states[event["user_id"]]
            if event["action"] != "view" and state["last"] and event["museum_id"] != state["last"]:
                scale = max(1.0, sum(v for k, v in state["totals"].items() if k.startswith("place:")))
                features = {key: float(value / scale) for key, value in state["totals"].items()}
                features["last:" + state["last"]] = 1.0
                rows.append({"x": features, "y": event["museum_id"], "at": at, "uid": event["user_id"]})
        for event in batch:
            state, dest = states[event["user_id"]], destinations[event["museum_id"]]
            for key in ("place:" + event["museum_id"], "city:" + dest["city"], "topic:" + dest["interest"]):
                state["totals"][key] += WEIGHTS[event["action"]]
            if event["action"] != "view":
                state["last"], state["last_at"] = event["museum_id"], at
    return rows


def _fit(rows):
    from sklearn.feature_extraction import DictVectorizer
    from sklearn.linear_model import LogisticRegression
    vectorizer = DictVectorizer()
    matrix = vectorizer.fit_transform([r["x"] for r in rows])
    counts = Counter(r["uid"] for r in rows)
    model = LogisticRegression(C=0.5, max_iter=500, random_state=42)
    model.fit(matrix, [r["y"] for r in rows], sample_weight=[1 / counts[r["uid"]] for r in rows])
    return {"version": VERSION, "vocabulary": vectorizer.vocabulary_,
            "classes": model.classes_.tolist(), "coef": model.coef_.tolist(),
            "intercept": model.intercept_.tolist()}


def learned_distribution(artifact, features):
    if artifact.get("version") != VERSION:
        raise ValueError("Unsupported interest-model version")
    vocabulary, classes = artifact["vocabulary"], artifact["classes"]
    if len(vocabulary) > 100000 or len(classes) > 10000:
        raise ValueError("Interest model exceeds supported dimensions")
    x = np.zeros(len(vocabulary))
    for key, value in features.items():
        if key in vocabulary:
            x[vocabulary[key]] = value
    logits = np.asarray(artifact["coef"], dtype=float) @ x + np.asarray(artifact["intercept"], dtype=float)
    if len(classes) == 2 and len(logits) == 1:
        logits = np.array([0.0, logits[0]])
    if len(logits) != len(classes) or not np.isfinite(logits).all():
        raise ValueError("Invalid interest-model coefficients")
    exponent = np.exp(logits - logits.max())
    return dict(zip(classes, (exponent / exponent.sum()).tolist()))


def train(events, destinations, now=None):
    now = int(time.time()) if now is None else int(now)
    rows = examples(events, destinations, now)
    metrics = {"target": "next distinct positive destination interaction (not a booking)",
               "split": "global chronological 80/20 by target timestamp",
               "examples": len(rows), "travelers": len({r["uid"] for r in rows}),
               "hit_rate_at_3": None, "mrr": None, "baseline_hit_rate_at_3": None,
               "validation_rows": 0, "training_rows": 0,
               "status": "insufficient_data", "reason": "Need at least 30 next-intent examples from 5 travelers and two target destinations."}
    if len(rows) < MIN_EXAMPLES or metrics["travelers"] < MIN_USERS or len({r["y"] for r in rows}) < 2:
        return None, metrics
    cutoff = rows[int(len(rows) * 0.8)]["at"]
    earlier, later = [r for r in rows if r["at"] < cutoff], [r for r in rows if r["at"] >= cutoff]
    metrics.update(training_rows=len(earlier), validation_rows=len(later), cutoff=cutoff)
    if len(earlier) < 10 or not later or len({r["y"] for r in earlier}) < 2:
        metrics["reason"] = "Not enough timestamp-separated training/validation rows or target classes."
        return None, metrics
    candidate = _fit(earlier)
    baseline = [mid for mid, _ in Counter(r["y"] for r in earlier).most_common()]
    hits, reciprocal, base_hits = [], [], []
    for row in later:
        order = sorted(learned_distribution(candidate, row["x"]).items(), key=lambda p: (-p[1], p[0]))
        ranked = [mid for mid, _ in order]
        hits.append(row["y"] in ranked[:3])
        reciprocal.append(1 / (ranked.index(row["y"]) + 1) if row["y"] in ranked else 0)
        base_hits.append(row["y"] in baseline[:3])
    metrics.update(hit_rate_at_3=float(np.mean(hits)), mrr=float(np.mean(reciprocal)),
                   baseline_hit_rate_at_3=float(np.mean(base_hits)))
    if metrics["hit_rate_at_3"] < metrics["baseline_hit_rate_at_3"]:
        metrics.update(status="baseline_preferred", reason="Held-out hit rate is below the popularity baseline; rules remain active.")
        return None, metrics
    metrics.update(status="trained", reason="Passed chronological evaluation against the popularity baseline.")
    return _fit(rows), metrics


def recommend(destinations, history, now, artifact=None, preferences=None, base=None):
    prefs = preferences or {}
    features = profile_features(history, destinations, now)
    base = base or {}
    has_history = bool(features)
    scores, reasons = {}, {}
    for mid, dest in destinations.items():
        score = 0.25
        why = []
        for feature, multiplier, description in (("place:" + mid, 1, "You interacted with this destination"),
                                                ("city:" + dest["city"], 0.35, "Matches cities in your recent history"),
                                                ("topic:" + dest["interest"], 0.30, "Matches topics in your recent history")):
            value = features.get(feature, 0)
            score += multiplier * value
            if value:
                why.append(description)
        score = float(base.get(mid, score))
        if dest["city"] in prefs.get("cities", []):
            score += 0.5
            why.append("Matches a city you selected")
        if dest["interest"] in prefs.get("interests", []):
            score += 0.5
            why.append("Matches an interest you selected")
        scores[mid] = max(score, 0.000001)
        reasons[mid] = why or ["Explore the museum collection"]
    total = sum(scores.values()) or 1
    scores = {k: v / total for k, v in scores.items()}
    mode = "history" if has_history else ("preferences" if prefs.get("cities") or prefs.get("interests") else "catalog")
    if artifact and has_history:
        learned = learned_distribution(artifact, features)
        if any(mid in destinations for mid in learned):
            scores = {mid: 0.7 * learned.get(mid, 0) + 0.3 * value for mid, value in scores.items()}
            total = sum(scores.values())
            scores = {mid: value / total for mid, value in scores.items()}
            mode = "learned_history"
    ranked = [{**dest, "interest_share": scores[mid] if mode != "catalog" else None,
               "reasons": reasons[mid], "previously_visited": any(e["museum_id"] == mid and e["action"] == "visit" for e in history)}
              for mid, dest in destinations.items()]
    ranked.sort(key=lambda r: (-(r["interest_share"] or 0), -int(r.get("artifact_count") or 0), r["museum_id"]))
    return {"source": mode, "score_meaning": "relative affinity, not a probability of visiting or booking",
            "destinations": ranked}


def latest_model(store, include_artifact=False):
    columns = "model_id, status, trained_at, metrics_json" + (", artifact_json" if include_artifact else "")
    rows = store.rows(f"SELECT {columns} FROM udjat.accounts.interest_models ORDER BY trained_at DESC, model_id DESC LIMIT 1")
    if not rows:
        return {"model_id": None, "status": "not_trained", "trained_at": None, "metrics": {}, "artifact": None}
    row = rows[0]
    return {"model_id": row["model_id"], "status": row["status"], "trained_at": row["trained_at"],
            "metrics": json.loads(row["metrics_json"]),
            "artifact": json.loads(row["artifact_json"]) if include_artifact and row.get("artifact_json") else None}


def load_preferences(store, uid):
    rows = store.rows("SELECT cities_json, interests_json FROM udjat.accounts.preferences WHERE user_id = :uid", uid=uid)
    return {"cities": json.loads(rows[0]["cities_json"]), "interests": json.loads(rows[0]["interests_json"])} if rows else {"cities": [], "interests": []}


def rank_user(store, uid):
    now = int(time.time())
    destinations = {r["museum_id"]: r for r in store.rows("SELECT * FROM udjat.accounts.destinations")}
    events = store.rows("""SELECT user_id, event_id, museum_id, action, occurred_at FROM udjat.accounts.history
        WHERE user_id = :uid AND occurred_at BETWEEN :since AND :now ORDER BY occurred_at DESC, event_id DESC LIMIT 10000""",
        uid=uid, since=now-HORIZON, now=now)
    baseline = store.rows("SELECT museum_id, interest_share FROM udjat.accounts.user_forecast WHERE user_id = :uid", uid=uid)
    model = latest_model(store, include_artifact=True)
    result = recommend(destinations, eligible_events(events, destinations, now), now, model["artifact"],
                       load_preferences(store, uid), {r["museum_id"]: r["interest_share"] for r in baseline})
    result.update(model_id=model["model_id"], model_status=model["status"])
    return result


def run_training(store, now=None):
    """Publish predictions first, then the run row; readers see only complete runs."""
    now = int(time.time()) if now is None else int(now)
    destinations = {r["museum_id"]: r for r in store.rows("SELECT * FROM udjat.accounts.destinations")}
    events = store.rows("""SELECT h.user_id, h.event_id, h.museum_id, h.action, h.occurred_at
        FROM udjat.accounts.history h JOIN udjat.accounts.users u ON u.user_id = h.user_id
        WHERE u.role = 'user' AND h.occurred_at BETWEEN :since AND :now
        ORDER BY h.occurred_at, h.event_id LIMIT 200001""", since=now-HORIZON, now=now)
    if len(events) > 200000:
        raise ValueError("Training history exceeds this job's 200000-row limit; use a distributed pipeline")
    events = eligible_events(events, destinations, now)
    artifact, metrics = train(events, destinations, now)
    model_id = str(uuid4())
    histories = defaultdict(list)
    for event in events:
        histories[event["user_id"]].append(event)
    batch = []
    def flush():
        if not batch:
            return
        params, values = {}, []
        for index, item in enumerate(batch):
            keys = [f"p{index}_{field}" for field in ("model", "uid", "mid", "share")]
            params.update(zip(keys, item))
            values.append("(" + ",".join(":" + key for key in keys) + ")")
        store.write("INSERT INTO udjat.accounts.interest_predictions (model_id,user_id,museum_id,interest_share) VALUES " + ",".join(values), **params)
        batch.clear()
    for uid, history in histories.items():
        result = recommend(destinations, history, now, artifact)
        for row in result["destinations"]:
            batch.append((model_id, uid, row["museum_id"], row["interest_share"]))
            if len(batch) == 100:
                flush()
    flush()
    metrics["modeled_travelers"] = len(histories)
    store.write("""INSERT INTO udjat.accounts.interest_models
        (model_id,status,trained_at,metrics_json,artifact_json,training_rows,validation_rows,hit_rate_at_3,baseline_hit_rate_at_3,mrr,modeled_travelers)
        VALUES (:id,:status,:now,:metrics,:artifact,:train,:validation,:hit,:baseline,:mrr,:travelers)""",
        id=model_id, status=metrics["status"], now=now, metrics=json.dumps(metrics),
        artifact=json.dumps(artifact) if artifact else None, train=metrics["training_rows"],
        validation=metrics["validation_rows"], hit=metrics["hit_rate_at_3"],
        baseline=metrics["baseline_hit_rate_at_3"], mrr=metrics["mrr"], travelers=len(histories))
    return {"model_id": model_id, **metrics}

# COMMAND ----------
class SparkStore:
    def rows(self, statement, **params):
        return [row.asDict() for row in spark.sql(target_sql(statement), args=params).collect()]
    def write(self, statement, **params):
        spark.sql(target_sql(statement), args=params).collect()

result = run_training(SparkStore())
print(json.dumps(result, indent=2))
# An insufficient_data result is valid: recommendations continue using rules.
