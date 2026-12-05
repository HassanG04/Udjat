"""Databricks-backed accounts, traveler activity and admin analytics."""

import hashlib
import hmac
import csv
import io
import json
import re
import secrets
import threading
import time
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, SecretStr, StringConstraints

from account_store import configured_store
from interests import latest_model, load_preferences, rank_user, run_training


PUBLIC = ("user_id", "username", "fname", "lname", "email", "role")
SESSION_SECONDS = 7 * 86400
PBKDF2_ROUNDS = 600_000
router = APIRouter()
bearer = HTTPBearer(auto_error=False)


store = configured_store()

# Short in-memory caches: each Databricks query costs a round trip, and every signed-in request
# used to check the session in the database first. Entries expire quickly and are cleared on change.
SESSION_CACHE_SECONDS = 300
TRIPS_CACHE_SECONDS = 120
_cache_lock = threading.Lock()
_sessions = {}      # token digest -> (cache expiry, user)
_trip_lists = {}    # user_id -> (cache expiry, rows)
_trip_details = {}  # (user_id, trip_id) -> trip (saved trips never change; removed on delete)


def _cache_get(box, key):
    with _cache_lock:
        hit = box.get(key)
        if hit and hit[0] > time.monotonic():
            return hit[1]
        box.pop(key, None)
        return None


def _cache_put(box, key, value, seconds, limit=5000):
    with _cache_lock:
        if len(box) >= limit:
            box.clear()
        box[key] = (time.monotonic() + seconds, value)
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Username = Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, min_length=3,
                                           max_length=32, pattern=r"^[A-Za-z0-9_.-]+$")]


class Registration(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: Username
    fname: Name
    lname: Name
    email: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=254,
                                          pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")]
    password: SecretStr = Field(min_length=12, max_length=128)


class Login(BaseModel):
    model_config = ConfigDict(extra="forbid")
    identifier: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, min_length=1, max_length=254)]
    password: SecretStr = Field(min_length=1, max_length=128)


class Activity(BaseModel):
    model_config = ConfigDict(extra="forbid")
    event_id: UUID
    museum_id: str = Field(min_length=1, max_length=80)
    action: Literal["view", "like", "wishlist", "visit"]


def password_hash(password, salt=None):
    salt = secrets.token_bytes(16) if salt is None else salt
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ROUNDS)
    return f"pbkdf2_sha256${PBKDF2_ROUNDS}${salt.hex()}${digest.hex()}"


def password_matches(password, encoded):
    # Use the same work for an unknown login identifier.
    reference = encoded or f"pbkdf2_sha256${PBKDF2_ROUNDS}${'00' * 16}${'00' * 32}"
    try:
        algorithm, rounds, salt, digest = reference.split("$")
        if algorithm != "pbkdf2_sha256" or not 100000 <= int(rounds) <= 2000000:
            return False
        expected = bytes.fromhex(digest)
        salt = bytes.fromhex(salt)
        if len(salt) != 16 or len(expected) != 32:
            return False
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, int(rounds))
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def public_user(row):
    return {key: row[key] for key in PUBLIC}


def create_account(req, role):
    if role not in {"user", "admin"}:
        raise ValueError("Invalid account role")
    uid = str(uuid4())
    profile = dict(user_id=uid, username=req.username, fname=req.fname, lname=req.lname,
                   email=req.email, role=role)
    store.write("""INSERT INTO udjat.accounts.users
        (user_id, username, fname, lname, email, role, password_hash, created_at, failures, locked_until)
        SELECT :user_id, :username, :fname, :lname, :email, :role, :digest, :now, 0, 0
        WHERE NOT EXISTS (SELECT 1 FROM udjat.accounts.users
                          WHERE username = :username OR email = :email)""",
        **profile, digest=password_hash(req.password.get_secret_value()), now=int(time.time()))
    if not store.rows("SELECT user_id FROM udjat.accounts.users WHERE user_id = :uid", uid=uid):
        raise HTTPException(409, "That username or email is already registered.")
    return profile


@router.post("/auth/register", status_code=201)
def register(req: Registration):
    return create_account(req, "user")


def unauthorized():
    return HTTPException(401, "Authentication required.", headers={"WWW-Authenticate": "Bearer"})


def token_digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


@router.post("/auth/login")
def login(req: Login):
    rows = store.rows("""SELECT * FROM udjat.accounts.users
                      WHERE username = :identifier OR email = :identifier""", identifier=req.identifier)
    user = rows[0] if rows else {}
    now = int(time.time())
    matches = password_matches(req.password.get_secret_value(), user.get("password_hash"))
    if user.get("locked_until", 0) > now:
        raise unauthorized()
    if not user or not matches:
        if user:
            store.write("""UPDATE udjat.accounts.users SET
                locked_until = CASE WHEN failures >= 9 THEN :until ELSE 0 END,
                failures = CASE WHEN failures >= 9 THEN 0 ELSE failures + 1 END
                WHERE user_id = :uid AND locked_until <= :now""",
                uid=user["user_id"], until=now + 900, now=now)
        raise unauthorized()
    if user["failures"] or user["locked_until"]:
        store.write("""UPDATE udjat.accounts.users SET failures = 0, locked_until = 0
                     WHERE user_id = :uid AND locked_until <= :now""", uid=user["user_id"], now=now)
    token = secrets.token_urlsafe(32)
    store.write("""INSERT INTO udjat.accounts.sessions (token_hash, user_id, expires_at)
                VALUES (:digest, :uid, :expires)""",
                digest=token_digest(token), uid=user["user_id"], expires=now + SESSION_SECONDS)
    return {"token_type": "bearer", "access_token": token, "expires_in": SESSION_SECONDS,
            "user": public_user(user)}


def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    token = credentials.credentials if credentials else ""
    if not re.fullmatch(r"[a-zA-Z0-9_-]{43}", token):
        raise unauthorized()
    digest = token_digest(token)
    cached = _cache_get(_sessions, digest)
    if cached:
        return dict(cached)
    fields = ", ".join("u." + key for key in PUBLIC)
    rows = store.rows(f"""SELECT {fields} FROM udjat.accounts.sessions s
                     JOIN udjat.accounts.users u ON u.user_id = s.user_id
                     WHERE s.token_hash = :digest AND s.expires_at > :now""",
                     digest=digest, now=int(time.time()))
    if not rows:
        raise unauthorized()
    user = public_user(rows[0])
    _cache_put(_sessions, digest, user, SESSION_CACHE_SECONDS)
    return dict(user)


def admin(user=Depends(current_user)):
    if user["role"] != "admin":
        raise HTTPException(403, "Administrator access required.")
    return user


@router.get("/me")
def me(user=Depends(current_user)):
    return user


@router.post("/auth/logout", status_code=204)
def logout(user=Depends(current_user), credentials=Depends(bearer)):
    digest = token_digest(credentials.credentials)
    with _cache_lock:
        _sessions.pop(digest, None)
    store.write("DELETE FROM udjat.accounts.sessions WHERE token_hash = :digest AND user_id = :uid",
                digest=digest, uid=user["user_id"])
    return Response(status_code=204)


@router.post("/me/history")
def record_activity(event: Activity, user=Depends(current_user)):
    if not store.rows("SELECT museum_id FROM udjat.accounts.destinations WHERE museum_id = :mid",
                      mid=event.museum_id):
        raise HTTPException(404, "Unknown museum.")
    key = dict(uid=user["user_id"], eid=str(event.event_id))
    store.write("""INSERT INTO udjat.accounts.history (user_id, event_id, museum_id, action, occurred_at)
                SELECT :uid, :eid, :mid, :action, :now WHERE NOT EXISTS
                (SELECT 1 FROM udjat.accounts.history WHERE user_id = :uid AND event_id = :eid)""",
                **key, mid=event.museum_id, action=event.action, now=int(time.time()))
    row, = store.rows("""SELECT event_id, museum_id, action, occurred_at FROM udjat.accounts.history
                       WHERE user_id = :uid AND event_id = :eid""", **key)
    if (row["museum_id"], row["action"]) != (event.museum_id, event.action):
        raise HTTPException(409, "That event ID already belongs to a different interaction.")
    return row


@router.get("/me/history")
def history(limit: int = Query(50, ge=1, le=200), user=Depends(current_user)):
    return store.rows("""SELECT event_id, museum_id, action, occurred_at FROM udjat.accounts.history
                      WHERE user_id = :uid ORDER BY occurred_at DESC, event_id DESC LIMIT :n""",
                      uid=user["user_id"], n=limit)


def ranking(uid):
    return rank_user(store, uid)


@router.get("/me/recommendations")
def recommendations(user=Depends(current_user)):
    return ranking(user["user_id"])


@router.get("/admin/analytics")
def analytics(days: int = Query(30, ge=1, le=365), user=Depends(admin)):
    first_day = int(time.time()) // 86400 - days + 1
    return {
        "daily_activity": store.rows("""SELECT * FROM udjat.analytics.daily_activity
            WHERE activity_date >= DATE_FROM_UNIX_DATE(CAST(:day AS INT)) ORDER BY activity_date""", day=first_day),
        "destination_forecast": store.rows("""SELECT * FROM udjat.analytics.destination_forecast
            ORDER BY forecast_share DESC, museum_name"""),
    }


class Preferences(BaseModel):
    model_config = ConfigDict(extra="forbid")
    cities: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]] = Field(default_factory=list, max_length=30)
    interests: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]] = Field(default_factory=list, max_length=20)


@router.get("/me/preferences")
def preferences(user=Depends(current_user)):
    return load_preferences(store, user["user_id"])


@router.put("/me/preferences")
def update_preferences(req: Preferences, user=Depends(current_user)):
    destinations = store.rows("SELECT city, interest FROM udjat.accounts.destinations")
    if set(req.cities) - {r["city"] for r in destinations} or set(req.interests) - {r["interest"] for r in destinations}:
        raise HTTPException(422, "Select cities and interests from /preferences/options.")
    values = {"cities": list(dict.fromkeys(req.cities)), "interests": list(dict.fromkeys(req.interests))}
    store.set_preferences(uid=user["user_id"], cities=json.dumps(values["cities"]),
                          interests=json.dumps(values["interests"]), now=int(time.time()))
    return values


@router.get("/preferences/options")
def preference_options():
    destinations = store.rows("SELECT city, interest FROM udjat.accounts.destinations")
    return {"cities": sorted({r["city"] for r in destinations}),
            "interests": sorted({r["interest"] for r in destinations})}


def save_trip(user, title, request, plan):
    trip_id, now = str(uuid4()), int(time.time())
    store.write("""INSERT INTO udjat.accounts.trips
        (trip_id,user_id,title,request_json,plan_json,created_at)
        VALUES (:id,:uid,:title,:request,:plan,:now)""", id=trip_id, uid=user["user_id"], title=title,
        request=json.dumps(request), plan=json.dumps(plan, default=str), now=now)
    with _cache_lock:
        for key in [k for k in _trip_lists if k[0] == user["user_id"]]:
            _trip_lists.pop(key, None)
    return {"trip_id": trip_id, "title": title, "created_at": now, "plan": plan}


@router.get("/me/trips")
def saved_trips(limit: int = Query(50, ge=1, le=200), user=Depends(current_user)):
    key = (user["user_id"], limit)
    rows = _cache_get(_trip_lists, key)
    if rows is None:
        rows = store.rows("""SELECT trip_id,title,created_at FROM udjat.accounts.trips
            WHERE user_id=:uid ORDER BY created_at DESC,trip_id DESC LIMIT :n""", uid=user["user_id"], n=limit)
        _cache_put(_trip_lists, key, rows, TRIPS_CACHE_SECONDS)
    return rows


@router.get("/me/trips/{trip_id}")
def saved_trip(trip_id: UUID, user=Depends(current_user)):
    key = (user["user_id"], str(trip_id))
    cached = _cache_get(_trip_details, key)
    if cached:
        return cached
    rows = store.rows("""SELECT trip_id,title,created_at,request_json,plan_json
        FROM udjat.accounts.trips WHERE trip_id=:id AND user_id=:uid""", id=str(trip_id), uid=user["user_id"])
    if not rows:
        raise HTTPException(404, "Trip not found.")
    row = rows[0]
    trip = {"trip_id": row["trip_id"], "title": row["title"], "created_at": row["created_at"],
            "request": json.loads(row["request_json"]), "plan": json.loads(row["plan_json"])}
    _cache_put(_trip_details, key, trip, 3600, limit=500)
    return trip


@router.delete("/me/trips/{trip_id}", status_code=204)
def delete_trip(trip_id: UUID, user=Depends(current_user)):
    saved_trip(trip_id, user)
    store.write("DELETE FROM udjat.accounts.trips WHERE trip_id=:id AND user_id=:uid", id=str(trip_id), uid=user["user_id"])
    with _cache_lock:
        _trip_details.pop((user["user_id"], str(trip_id)), None)
        for key in [k for k in _trip_lists if k[0] == user["user_id"]]:
            _trip_lists.pop(key, None)
    return Response(status_code=204)


@router.get("/admin/model")
def model_status(user=Depends(admin)):
    result = latest_model(store)
    result.pop("artifact", None)
    return result


@router.post("/admin/model/train")
def train_interest_model(user=Depends(admin)):
    return run_training(store)


@router.get("/admin/dashboard")
def dashboard(days: int = Query(30, ge=1, le=365), user=Depends(admin)):
    now = int(time.time())
    first_day = now // 86400 - days + 1
    since = first_day * 86400
    summary, = store.rows("""SELECT COUNT(*) AS total_travelers,
        COALESCE(SUM(CASE WHEN created_at BETWEEN :since AND :now THEN 1 ELSE 0 END),0) AS registrations
        FROM udjat.accounts.users WHERE role='user'""", since=since, now=now)
    activity, = store.rows("""SELECT COUNT(*) AS events, COUNT(DISTINCT h.user_id) AS active_travelers
        FROM udjat.accounts.history h JOIN udjat.accounts.users u ON u.user_id=h.user_id
        WHERE u.role='user' AND h.occurred_at BETWEEN :since AND :now""", since=since, now=now)
    trips, = store.rows("""SELECT COUNT(*) AS saved_trips, COUNT(DISTINCT t.user_id) AS trip_planners
        FROM udjat.accounts.trips t JOIN udjat.accounts.users u ON u.user_id=t.user_id
        WHERE u.role='user' AND t.created_at BETWEEN :since AND :now""", since=since, now=now)
    result = analytics(days, user)
    result.update(period={"days": days, "since": since, "until": now, "timezone": "UTC"},
                  summary={**summary, **activity, **trips}, model=model_status(user),
                  interest_forecast=store.rows("SELECT * FROM udjat.analytics.interest_forecast ORDER BY forecast_share DESC,museum_id"))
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
    rows = store.rows(f"SELECT {','.join(fields)} FROM udjat.analytics.{dataset} LIMIT 50001")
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
