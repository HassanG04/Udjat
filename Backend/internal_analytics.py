# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Private analytics API. Excluded from the public App Service package."""

import csv
import io
import time

from fastapi import APIRouter, Depends, HTTPException, Query, Response

import accounts
from accounts import current_user
from interests import latest_model, run_training

router = APIRouter()


def admin(user=Depends(current_user)):
    if user["role"] != "admin":
        raise HTTPException(403, "Administrator access required.")
    return user


@router.get("/admin/analytics")
def analytics(days: int = Query(30, ge=1, le=365), user=Depends(admin)):
    first_day = int(time.time()) // 86400 - days + 1
    return {
        "daily_activity": accounts.store.rows("""SELECT * FROM udjat.analytics.daily_activity
            WHERE activity_date >= DATE_FROM_UNIX_DATE(CAST(:day AS INT)) ORDER BY activity_date""", day=first_day),
        "destination_forecast": accounts.store.rows("""SELECT * FROM udjat.analytics.destination_forecast
            ORDER BY forecast_share DESC, museum_name"""),
    }


@router.get("/admin/model")
def model_status(user=Depends(admin)):
    result = latest_model(accounts.store)
    result.pop("artifact", None)
    return result


@router.post("/admin/model/train")
def train_interest_model(user=Depends(admin)):
    return run_training(accounts.store)


@router.get("/admin/dashboard")
def dashboard(days: int = Query(30, ge=1, le=365), user=Depends(admin)):
    now = int(time.time())
    first_day = now // 86400 - days + 1
    since = first_day * 86400
    summary, = accounts.store.rows("""SELECT COUNT(*) AS total_travelers,
        COALESCE(SUM(CASE WHEN created_at BETWEEN :since AND :now THEN 1 ELSE 0 END),0) AS registrations
        FROM udjat.accounts.users WHERE role='user'""", since=since, now=now)
    activity, = accounts.store.rows("""SELECT COUNT(*) AS events, COUNT(DISTINCT h.user_id) AS active_travelers
        FROM udjat.accounts.history h JOIN udjat.accounts.users u ON u.user_id=h.user_id
        WHERE u.role='user' AND h.occurred_at BETWEEN :since AND :now""", since=since, now=now)
    trips, = accounts.store.rows("""SELECT COUNT(*) AS saved_trips, COUNT(DISTINCT t.user_id) AS trip_planners
        FROM udjat.accounts.trips t JOIN udjat.accounts.users u ON u.user_id=t.user_id
        WHERE u.role='user' AND t.created_at BETWEEN :since AND :now""", since=since, now=now)
    result = analytics(days, user)
    result.update(period={"days": days, "since": since, "until": now, "timezone": "UTC"},
                  summary={**summary, **activity, **trips}, model=model_status(user),
                  interest_forecast=accounts.store.rows("SELECT * FROM udjat.analytics.interest_forecast ORDER BY forecast_share DESC,museum_id"))
    return result


EXPORTS = {
    "daily_activity": ("activity_date", "signups", "active_users", "events", "wishlists", "likes", "visits"),
    "interest_forecast": ("museum_id", "museum_name", "city", "interest", "modeled_travelers", "forecast_share",
                          "liking_travelers", "wishing_travelers", "visiting_travelers", "model_status", "snapshot_at"),
    "model_health": ("model_id", "status", "trained_at", "training_rows", "validation_rows", "hit_rate_at_3", "baseline_hit_rate_at_3", "mrr", "modeled_travelers"),
    "trip_activity": ("activity_date", "saved_trips", "trip_planners"),
}


@router.get("/admin/exports/{dataset}")
def export_analytics(dataset: str, user=Depends(admin)):
    if dataset not in EXPORTS:
        raise HTTPException(404, "Unknown analytics dataset.")
    fields = EXPORTS[dataset]
    # Explicit allowlist: credentials, contact information and individual history
    # can never be selected by passing a different dataset or field name.
    rows = accounts.store.rows(f"SELECT {','.join(fields)} FROM udjat.analytics.{dataset} LIMIT 50001")
    if len(rows) > 50000:
        raise HTTPException(413, "Use the warehouse connector for this larger export.")
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=fields)
    writer.writeheader()
    for row in rows:
        writer.writerow({key: ("'" + str(value) if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")) else value)
                         for key, value in row.items()})
    return Response(content="\ufeff" + stream.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{dataset}.csv"'})
