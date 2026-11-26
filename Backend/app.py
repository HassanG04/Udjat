"""
Udjat Museum API
Serves the Gold tables from Databricks (udjat.gold) to the website,
and runs the trip planner (your team's AI, or a built-in fallback).
"""
import json
import math
import os
import re
import urllib.request

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from databricks import sql

load_dotenv()

# ---------------------------------------------------------------- settings
SCHEMA = os.getenv("UDJAT_SCHEMA", "udjat.gold")
T_MUSEUM = f"{SCHEMA}.museum"
T_ARTIFACT = f"{SCHEMA}.artifact"
T_PERSON = f"{SCHEMA}.person"
T_PERSON_ARTIFACT = f"{SCHEMA}.person_artifact"
T_HOTEL = os.getenv("HOTEL_TABLE", f"{SCHEMA}.hotel")   # change if your hotel table has another name

# Your team's planner AI. Leave empty to use the built-in planner.
PLANNER_URL = os.getenv("PLANNER_URL", "").strip()

# Comma-separated list of websites allowed to call this API ("*" = everyone, fine while testing)
ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "*").split(",") if o.strip()]

app = FastAPI(title="Udjat Museum API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------- database
def query(q, params=None):
    try:
        with sql.connect(
            server_hostname=os.environ["DATABRICKS_SERVER_HOSTNAME"],
            http_path=os.environ["DATABRICKS_HTTP_PATH"],
            access_token=os.environ["DATABRICKS_TOKEN"],
        ) as conn:
            with conn.cursor() as cur:
                cur.execute(q, params or {})
                cols = [c[0] for c in cur.description]
                return [dict(zip(cols, row)) for row in cur.fetchall()]
    except Exception as e:  # show the reason instead of a blank 500
        raise HTTPException(502, f"{type(e).__name__}: {e}")


# ---------------------------------------------------------------- museums
@app.get("/")
def home():
    return {"status": "API is running", "planner": "team AI" if PLANNER_URL else "built-in"}


@app.get("/museums")
def museums():
    return query(f"SELECT * FROM {T_MUSEUM} ORDER BY museum_name")


@app.get("/museums/{museum_id}")
def museum(museum_id: str):
    rows = query(f"SELECT * FROM {T_MUSEUM} WHERE museum_id = :id", {"id": museum_id})
    if not rows:
        raise HTTPException(404, "Museum not found")
    return rows[0]


@app.get("/museums/{museum_id}/artifacts")
def museum_artifacts(museum_id: str):
    return query(f"SELECT * FROM {T_ARTIFACT} WHERE museum_id = :id ORDER BY artifact_name", {"id": museum_id})


@app.get("/museums/{museum_id}/people")
def museum_people(museum_id: str):
    return query(f"SELECT * FROM {T_PERSON} WHERE museum_id = :id", {"id": museum_id})


@app.get("/museums/{museum_id}/hotels")
def museum_hotels(museum_id: str):
    return query(f"SELECT * FROM {T_HOTEL} WHERE museum_id = :id", {"id": museum_id})


# ---------------------------------------------------------------- artifacts
@app.get("/artifacts")
def artifacts():
    return query(f"SELECT * FROM {T_ARTIFACT} ORDER BY artifact_name")


@app.get("/artifacts/{artifact_id}")
def artifact(artifact_id: int):
    rows = query(f"SELECT * FROM {T_ARTIFACT} WHERE artifact_id = :id", {"id": artifact_id})
    if not rows:
        raise HTTPException(404, "Artifact not found")
    return rows[0]


@app.get("/artifacts/{artifact_id}/people")
def artifact_people(artifact_id: int):
    return query(
        f"""SELECT p.* FROM {T_PERSON} p
            JOIN {T_PERSON_ARTIFACT} pa ON p.person_id = pa.person_id
            WHERE pa.artifact_id = :id""",
        {"id": artifact_id},
    )


# ---------------------------------------------------------------- people
@app.get("/people")
def people():
    return query(f"SELECT * FROM {T_PERSON}")


@app.get("/people/{person_id}")
def person(person_id: int):
    rows = query(f"SELECT * FROM {T_PERSON} WHERE person_id = :id", {"id": person_id})
    if not rows:
        raise HTTPException(404, "Person not found")
    return rows[0]


@app.get("/people/{person_id}/artifacts")
def person_artifacts(person_id: int):
    return query(
        f"""SELECT a.* FROM {T_ARTIFACT} a
            JOIN {T_PERSON_ARTIFACT} pa ON a.artifact_id = pa.artifact_id
            WHERE pa.person_id = :id""",
        {"id": person_id},
    )


# ---------------------------------------------------------------- hotels
@app.get("/hotels")
def hotels():
    return query(f"SELECT * FROM {T_HOTEL}")


# ---------------------------------------------------------------- planner
class PlanRequest(BaseModel):
    budget: float = Field(gt=0, description="Total budget for the whole trip")
    currency: str = "USD"
    days: int = Field(ge=1, le=30)
    travelers: int = Field(default=1, ge=1, le=20)
    museum_ids: list[str] = []      # museums the user wants to visit (empty = let the planner choose)
    cities: list[str] = []          # or whole cities
    notes: str = ""                 # free text: "I love Tutankhamun", "travelling with kids", ...


@app.post("/planner")
def planner(req: PlanRequest):
    if PLANNER_URL:
        return call_team_planner(req)
    return builtin_plan(req)


def call_team_planner(req: PlanRequest):
    """Forward the request to your team's planner AI and return its answer."""
    body = json.dumps(req.model_dump()).encode()
    r = urllib.request.Request(PLANNER_URL, data=body, headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(r, timeout=120) as resp:
            text = resp.read().decode("utf-8", "replace")
    except Exception as e:
        raise HTTPException(502, f"Planner AI did not answer: {e}")
    try:
        data = json.loads(text)
    except ValueError:
        data = {"text": text}
    if isinstance(data, dict):
        data.setdefault("source", "team-ai")
    return data


# helpers to read hotel rows whatever their exact column names are
def _first(row, keys):
    for k in keys:
        if row.get(k) not in (None, ""):
            return row[k]
    return None


def _number(v):
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    m = re.search(r"[\d,]+(\.\d+)?", str(v))
    return float(m.group(0).replace(",", "")) if m else None


def hotel_price(h):
    v = _first(h, ["price_per_night", "rate_per_night", "extracted_price", "lowest_price",
                   "price", "extracted_lowest", "rate"])
    if v is None:  # any column with "price" in its name
        v = next((h[k] for k in h if "price" in k.lower() and h[k] not in (None, "")), None)
    return _number(v)


def hotel_rating(h):
    return _number(_first(h, ["overall_rating", "rating", "hotel_rating", "stars", "hotel_class"])) or 0


def hotel_name(h):
    return _first(h, ["hotel_name", "name", "title"]) or "Hotel"


def builtin_plan(req: PlanRequest):
    """Simple rule-based planner used until the team AI is connected."""
    all_museums = museums()
    chosen = [m for m in all_museums
              if m["museum_id"] in req.museum_ids or (m.get("city") in req.cities)]
    if not chosen:
        chosen = all_museums
    notes = []

    # group museums by city, north -> south (a natural route through Egypt)
    by_city = {}
    for m in sorted(chosen, key=lambda m: -(m.get("latitude") or 0)):
        by_city.setdefault(m.get("city") or "Egypt", []).append(m)
    cities = list(by_city)
    if len(cities) > req.days:
        dropped = cities[req.days:]
        cities = cities[:req.days]
        notes.append(f"Not enough days for every city, so these were left out: {', '.join(dropped)}.")

    # share the days between cities by number of museums (at least 1 each)
    weights = [len(by_city[c]) for c in cities]
    alloc = [1] * len(cities)
    for _ in range(req.days - len(cities)):
        i = max(range(len(cities)), key=lambda j: weights[j] / alloc[j])
        alloc[i] += 1

    # hotels per city (hotels are linked to museums)
    try:
        hotel_rows = hotels()
    except HTTPException:
        hotel_rows = []
        notes.append("Hotel data could not be loaded, so hotel costs are not included.")
    city_of_museum = {m["museum_id"]: m.get("city") for m in all_museums}
    hotels_by_city = {}
    for h in hotel_rows:
        c = city_of_museum.get(h.get("museum_id"))
        if c and hotel_price(h) is not None:
            hotels_by_city.setdefault(c, []).append(h)

    rooms = math.ceil(req.travelers / 2)
    nightly_cap = req.budget / req.days
    total_hotel = 0.0
    plan_days = []
    day_no = 1
    for city, n_days in zip(cities, alloc):
        options = hotels_by_city.get(city, [])
        affordable = [h for h in options if hotel_price(h) * rooms <= nightly_cap]
        pick = None
        if affordable:
            pick = max(affordable, key=lambda h: (hotel_rating(h), -hotel_price(h)))
        elif options:
            pick = min(options, key=hotel_price)
            notes.append(f"No hotel in {city} fits the budget; the cheapest one is shown.")
        hotel_info = None
        if pick:
            price = hotel_price(pick)
            total_hotel += price * rooms * n_days
            hotel_info = {
                "name": hotel_name(pick),
                "price_per_night": price,
                "rooms": rooms,
                "rating": hotel_rating(pick) or None,
                "link": _first(pick, ["link", "url", "website"]),
            }

        queue = list(by_city[city])
        for d in range(n_days):
            todays = queue[:2]
            queue = queue[2:]
            if d == n_days - 1 and queue:  # last day in the city takes whatever is left
                todays += queue
                queue = []
            items = [{"type": "museum", "id": m["museum_id"], "name": m["museum_name"],
                      "address": m.get("address")} for m in todays]
            if not items:
                items = [{"type": "free", "name": f"Free time in {city}: markets, Nile walk, local food"}]
            plan_days.append({"day": day_no, "city": city, "items": items, "hotel": hotel_info})
            day_no += 1

    remaining = req.budget - total_hotel
    if remaining < 0:
        notes.append("Hotels alone go over the budget. Try more budget, fewer days or fewer travellers.")
    notes.append("Hotel prices come from the hotel data; tickets, food and transport are not included.")

    return {
        "source": "built-in",
        "summary": f"{req.days}-day trip for {req.travelers} traveller(s) through {', '.join(cities)}.",
        "currency": req.currency,
        "budget": req.budget,
        "estimated_hotel_cost": round(total_hotel, 2),
        "remaining_budget": round(remaining, 2),
        "days": plan_days,
        "notes": notes,
    }
