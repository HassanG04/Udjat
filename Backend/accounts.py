# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Databricks-backed accounts, traveler activity and admin analytics."""

import hashlib
import hmac
import json
import re
import secrets
import time
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.security import HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, SecretStr, StringConstraints

from account_store import configured_store
from interests import load_preferences, rank_user


PUBLIC = ("user_id", "username", "fname", "lname", "email", "role")
SESSION_SECONDS = 7 * 86400
PBKDF2_ROUNDS = 600_000
router = APIRouter()
bearer = HTTPBearer(auto_error=False)


store = configured_store()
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


def current_user(request: Request):
    user = getattr(request.state, "user", None)
    if user is None:
        raise unauthorized()
    return user


def lookup_session(token):
    if not re.fullmatch(r"[a-zA-Z0-9_-]{43}", token):
        raise unauthorized()
    fields = ", ".join("u." + key for key in PUBLIC)
    rows = store.rows(f"""SELECT {fields} FROM udjat.accounts.sessions s
                     JOIN udjat.accounts.users u ON u.user_id = s.user_id
                     WHERE s.token_hash = :digest AND s.expires_at > :now""",
                     digest=token_digest(token), now=int(time.time()))
    if not rows:
        raise unauthorized()
    return public_user(rows[0])


@router.get("/me")
def me(user=Depends(current_user)):
    return user


@router.post("/auth/logout", status_code=204)
def logout(user=Depends(current_user), credentials=Depends(bearer)):
    store.write("DELETE FROM udjat.accounts.sessions WHERE token_hash = :digest AND user_id = :uid",
                digest=token_digest(credentials.credentials), uid=user["user_id"])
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
def history(limit: int = Query(50, ge=1, le=100), user=Depends(current_user)):
    return store.rows("""SELECT event_id, museum_id, action, occurred_at FROM udjat.accounts.history
                      WHERE user_id = :uid ORDER BY occurred_at DESC, event_id DESC LIMIT :n""",
                      uid=user["user_id"], n=limit)


def ranking(uid):
    return rank_user(store, uid)


@router.get("/me/recommendations")
def recommendations(user=Depends(current_user)):
    return ranking(user["user_id"])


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
    return {"trip_id": trip_id, "title": title, "created_at": now, "plan": plan}


@router.get("/me/trips")
def saved_trips(limit: int = Query(50, ge=1, le=100), user=Depends(current_user)):
    return store.rows("""SELECT trip_id,title,created_at FROM udjat.accounts.trips
        WHERE user_id=:uid ORDER BY created_at DESC,trip_id DESC LIMIT :n""", uid=user["user_id"], n=limit)


@router.get("/me/trips/{trip_id}")
def saved_trip(trip_id: UUID, user=Depends(current_user)):
    rows = store.rows("""SELECT trip_id,title,created_at,request_json,plan_json
        FROM udjat.accounts.trips WHERE trip_id=:id AND user_id=:uid""", id=str(trip_id), uid=user["user_id"])
    if not rows:
        raise HTTPException(404, "Trip not found.")
    row = rows[0]
    return {"trip_id": row["trip_id"], "title": row["title"], "created_at": row["created_at"],
            "request": json.loads(row["request_json"]), "plan": json.loads(row["plan_json"])}


@router.delete("/me/trips/{trip_id}", status_code=204)
def delete_trip(trip_id: UUID, user=Depends(current_user)):
    saved_trip(trip_id, user)
    store.write("DELETE FROM udjat.accounts.trips WHERE trip_id=:id AND user_id=:uid", id=str(trip_id), uid=user["user_id"])
    return Response(status_code=204)
