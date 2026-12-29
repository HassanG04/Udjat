"""Udjat API for the Databricks catalog, trip planner and museum assistant."""

from contextlib import asynccontextmanager
from dataclasses import asdict
from functools import lru_cache
import csv
import json
import re
import logging
import os
from pathlib import Path
import sys
from threading import Thread
import time
from typing import Literal
from urllib.request import urlopen

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

load_dotenv()

from catalog import Catalog, DatabaseUnavailable
from accounts import current_user, ranking, save_trip, router as account_routes
from flights import make_router as flight_routes
from trip_planner import HotelRegressor, build_trip, number
from udjat.assistant.enhanced_nlp import HFRouterGenerator, SmartMuseumAssistant
from udjat.assistant.museum_chat import FILES, build_knowledge, language_of, prepare_speech_text
from udjat.assistant.arabic import arabic_tables, load_translations
from udjat.assistant.security import HFPromptGuard
from udjat.assistant.tts import synthesize_speech

LOG = logging.getLogger(__name__)
catalog = Catalog(ROOT)
DEFAULT_ORIGINS = (
    "https://udjatweb.z1.web.core.windows.net,"
    "http://127.0.0.1:8819,http://localhost:8819,"
    "http://127.0.0.1:8000,http://localhost:8000,"
    "http://127.0.0.1:5500,http://localhost:5500"
)
origins = os.getenv("ALLOWED_ORIGINS", DEFAULT_ORIGINS)
def _warm_backend():
    try:
        catalog.preload_all()
        ver = getattr(catalog, "version", 0)
        hotel_model(ver)
        assistant_engine(ver)
        assistant_engine(ver, "ar")
    except Exception:
        LOG.warning("Background warmup exited early")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if os.getenv("UDJAT_SKIP_WARMUP") != "1":
        Thread(target=_warm_backend, daemon=True).start()
    yield


app = FastAPI(title="Udjat Museum API", lifespan=lifespan)
app.include_router(account_routes)
app.include_router(flight_routes(catalog))
app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in origins.split(",") if origin.strip()],
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
    expose_headers=["X-Udjat-Catalog"],
)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    if request.url.path.startswith("/auth/"):
        # Default validation details can contain the raw password or entire request body.
        errors = [{"loc": err["loc"], "msg": err["msg"]} for err in exc.errors()]
        return JSONResponse(status_code=422, content={"detail": errors})
    return await request_validation_exception_handler(request, exc)


@app.exception_handler(DatabaseUnavailable)
async def unavailable(request: Request, exc: DatabaseUnavailable):
    return JSONResponse(status_code=503, content={"detail": str(exc)})


def find(rows, field, value, message):
    record = next((row for row in rows if str(row[field]) == str(value)), None)
    if record is None:
        raise HTTPException(404, message)
    return record


@app.get("/")
def home():
    version_file = ROOT / "release.txt"
    return {
        "status": "API is running",
        "planner": "hotel-regression",
        "assistant": "hybrid-museum-rag",
        "hf_llm": bool(os.getenv("HF_TOKEN", "").strip()),
        "data_source": "snapshot" if catalog.snapshot else "databricks",
        "catalog_source": catalog.source,
        "release": version_file.read_text(encoding="ascii").strip() if version_file.exists() else "development",
    }


@app.get("/preferences/options")
def preference_options():
    # Match udjat.accounts.destinations without requiring an account query to browse.
    cities, interests = set(), set()
    for row in catalog.read("museum"):
        if row.get("city"):
            cities.add(row["city"])
        name, mid = row["museum_name"].lower(), row["museum_id"]
        if "temple" in name:
            interests.add("Temples")
        elif "pyramid" in name or mid in ("saqqara", "valley_of_the_kings"):
            interests.add("Pyramids and tombs")
        elif mid in ("islamic_art", "coptic"):
            interests.add("Art and religious heritage")
        else:
            interests.add("Museum collections")
    return {"cities": sorted(cities), "interests": sorted(interests)}


@app.get("/museums")
def museums():
    return sorted(catalog.read("museum"), key=lambda row: row["museum_name"])


@app.get("/museums/{museum_id}")
def museum(museum_id: str):
    return find(museums(), "museum_id", museum_id, "Museum not found")


@app.get("/museums/{museum_id}/artifacts")
def museum_artifacts(museum_id: str):
    return [row for row in artifacts() if row["museum_id"] == museum_id]


@app.get("/museums/{museum_id}/people")
def museum_people(museum_id: str):
    return [row for row in people() if museum_id in row["museum_ids"]]


@app.get("/museums/{museum_id}/hotels")
def museum_hotels(museum_id: str):
    return sorted(catalog.hotels(museum_id), key=lambda row: number(row.get("distance_km")) or 0)


@app.get("/museums/{museum_id}/attractions")
def museum_attractions(museum_id: str):
    return catalog.places("attraction", museum_id)


@app.get("/museums/{museum_id}/restaurants")
def museum_restaurants(museum_id: str):
    return catalog.places("restaurant", museum_id)


@app.get("/attractions")
def attractions():
    return catalog.places("attraction")


@app.get("/restaurants")
def restaurants():
    return catalog.places("restaurant")


@app.get("/artifacts")
def artifacts():
    return sorted(catalog.read("artifact"), key=lambda row: row["artifact_name"])


@app.get("/artifacts/{artifact_id}")
def artifact(artifact_id: int):
    return find(artifacts(), "artifact_id", artifact_id, "Artifact not found")


def related(id_field, row_id, rows, other_field):
    related_ids = {str(row[other_field]) for row in catalog.read("person_artifact")
                   if str(row[id_field]) == str(row_id)}
    return [row for row in rows if str(row[other_field]) in related_ids]


@app.get("/artifacts/{artifact_id}/people")
def artifact_people(artifact_id: int):
    return related("artifact_id", artifact_id, people(), "person_id")


@app.get("/people")
def people():
    return sorted(catalog.people(), key=lambda row: row["person_name"])


@app.get("/people/{person_id}")
def person(person_id: int):
    return find(people(), "person_id", person_id, "Person not found")


@app.get("/people/{person_id}/photos")
def person_photos(person_id: int):
    return catalog.photos(person_id)


@app.get("/photos")
def photos():
    return catalog.photos()


@app.get("/people/{person_id}/artifacts")
def person_artifacts(person_id: int):
    return related("person_id", person_id, artifacts(), "artifact_id")


@app.get("/hotels")
def hotels():
    return catalog.hotels()


class PlanRequest(BaseModel):
    budget: float = Field(gt=0, allow_inf_nan=False, description="Total budget for the group")
    currency: Literal["USD", "EGP", "EUR"] = "USD"
    days: int = Field(ge=1, le=30)
    travelers: int = Field(default=1, ge=1, le=20)
    museum_ids: list[str] = Field(default_factory=list, max_length=50)
    cities: list[str] = Field(default_factory=list, max_length=30)
    notes: str = Field(default="", max_length=1200)
    allow_multi_hotel: bool = False
    restaurant_ids: list[str] = Field(default_factory=list, max_length=30)
    dining_styles: list[str] = Field(default_factory=list, max_length=20)
    attraction_ids: list[str] = Field(default_factory=list, max_length=30)


@lru_cache(maxsize=2)
def hotel_model(bucket):
    return HotelRegressor(catalog.read("hotel"))


@lru_cache(maxsize=2)
def currency_rates(day):
    try:
        with urlopen("https://open.er-api.com/v6/latest/EGP", timeout=4) as response:
            data = json.load(response)
        return data["rates"]
    except (OSError, ValueError, KeyError):
        LOG.warning("Currency conversion rates are temporarily unavailable")
        return {}


@app.post("/planner")
def planner(req: PlanRequest):
    return plan_for(req, museums())


def plan_for(req, candidates, *, strict_radius=False):
    tickets = {row["museum_id"]: row for row in catalog.read("museum_ticket")}
    rate = 1 if req.currency == "EGP" else None
    if rate is None and catalog.source in ("databricks", "mixed"):
        rate = number(currency_rates(int(time.time() // 86400)).get(req.currency))
    if rate is None:
        # Offline/snapshot fallback keeps USD and EUR trip comparisons working when live FX is offline.
        rate = {"USD": 0.02, "EUR": 0.0185}.get(req.currency)
    return build_trip(
        req, candidates, tickets, hotel_model(getattr(catalog, "version", 0)),
        catalog.prices(), rate,
        restaurants=catalog.places("restaurant"),
        attractions=catalog.places("attraction"),
        strict_radius=strict_radius,
    )


@app.post("/me/planner")
def personal_planner(req: PlanRequest, user=Depends(current_user)):
    forecast = ranking(user["user_id"])
    by_id = {m["museum_id"]: m for m in museums()}
    if set(req.museum_ids) - by_id.keys():
        raise HTTPException(422, "One or more requested museums are unavailable.")
    model = hotel_model(getattr(catalog, "version", 0))
    candidates = []
    for entry in forecast["destinations"]:
        museum = by_id.get(entry["museum_id"])
        if not museum or (req.cities and museum.get("city") not in req.cities):
            continue
        if req.museum_ids and museum["museum_id"] not in req.museum_ids:
            continue
        if model.nearby(museum):
            candidates.append(museum)
    if not candidates:
        raise HTTPException(422, "No matching destinations have a hotel within 10 km.")
    selected = [m["museum_id"] for m in candidates[:req.days]]
    plan = plan_for(req.model_copy(update={"museum_ids": selected, "cities": []}),
                    candidates, strict_radius=True)
    suitable = [p for p in plan["packages"] if p["days"] and all(d["hotel"] for d in p["days"])]
    if not suitable:
        raise HTTPException(422, "No matching itinerary has eligible nearby hotels for this budget.")
    primary = next((p for p in suitable if p["recommended"]), suitable[0])
    return {**primary, "packages": suitable, "personalization": forecast["source"],
            "model_status": forecast.get("model_status"), "model_id": forecast.get("model_id")}


class SavedPlanRequest(PlanRequest):
    package_id: Literal["saver", "balanced", "premium"] | None = None
    personalized: bool = True
    title: str = Field(default="My museum trip", min_length=1, max_length=120)


@app.post("/me/trips", status_code=201)
def create_personal_trip(req: SavedPlanRequest, user=Depends(current_user)):
    title = req.title.strip()
    if not title:
        raise HTTPException(422, "Trip title cannot be blank.")
    plan = personal_planner(req, user) if req.personalized else planner(req)
    if req.package_id:
        # Only persist a package computed by the server, never client-supplied links.
        selected = next((p for p in plan["packages"] if p["id"] == req.package_id), None)
        if not selected:
            raise HTTPException(422, "That package is unavailable. Please plan again.")
        plan = selected
    return save_trip(user, title, req.model_dump(exclude={"title"}), plan)


class AssistantRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1200)
    artifact_id: str | None = Field(default=None, max_length=80)
    museum_id: str | None = Field(default=None, max_length=80)
    person_id: str | None = Field(default=None, max_length=80)
    previous_artifact: str | None = Field(default=None, max_length=80)
    language: Literal["auto", "en", "ar"] = "auto"


@lru_cache(maxsize=4)
def assistant_engine(bucket, lang="en"):
    """One assistant per language: the Arabic one answers from the reviewed Arabic catalog text."""
    tables = {
        table: [{key: "" if value is None else str(value) for key, value in row.items()}
                for row in (catalog.people() if table == "person" else catalog.read(table))]
        for table in FILES
    }
    tables["hotel"] = catalog.hotels()
    tables["restaurant"] = catalog.places("restaurant")
    tables["attraction"] = catalog.places("attraction")
    for link_tbl in ("museum_hotel", "museum_restaurant", "museum_attraction"):
        try:
            tables[link_tbl] = catalog.read(link_tbl)
        except Exception:
            tables[link_tbl] = []
    if lang == "ar":
        tables = arabic_tables(tables, load_translations(AR_TRANSLATIONS))
    hf_token = os.getenv("HF_TOKEN", "").strip()
    generator = HFRouterGenerator(token=hf_token) if hf_token else None
    guard = HFPromptGuard(token=hf_token) if (hf_token and os.getenv("HF_PROMPT_GUARD_ENABLED") == "1") else None
    return SmartMuseumAssistant(build_knowledge(tables), tables, generator=generator, hf_guard=guard)


AR_TRANSLATIONS = ROOT / "Data" / "Gold" / "gold_translation_ar.csv"
_LATIN = re.compile(r"[A-Za-z]")
_LETTER = re.compile(r"[A-Za-z\u0600-\u06ff]")


@lru_cache(maxsize=1)
def arabic_catalog():
    """English catalog text -> Arabic, from the Gold translation table, for Arabic assistant replies."""
    by_id, pairs = {}, {}
    try:
        with AR_TRANSLATIONS.open(encoding="utf-8-sig", newline="") as handle:
            for row in csv.DictReader(handle):
                en, ar = (row.get("text_en") or "").strip(), (row.get("text_ar") or "").strip()
                if not en or not ar:
                    continue
                by_id[(row["entity"], str(row["entity_id"]), row["field"])] = ar
                if len(en) >= 4:
                    pairs.setdefault(en.lower(), ar)
    except OSError as exc:
        LOG.warning("Arabic translations unavailable: %s", exc)
    keys = sorted(pairs, key=len, reverse=True)
    pattern = re.compile("|".join(re.escape(k) for k in keys), re.I) if keys else None
    return by_id, pairs, pattern


def arabize(result, person_id=None, artifact_id=None):
    """Put the catalog's Arabic text into an Arabic reply that was built from English records."""
    if result.get("language") != "ar":
        return result
    by_id, pairs, pattern = arabic_catalog()
    if pattern is None:
        return result
    swap = lambda text: pattern.sub(lambda m: pairs.get(m.group(0).lower(), m.group(0)), text or "")
    text = swap(result.get("text"))
    letters = len(_LETTER.findall(text))
    if letters and len(_LATIN.findall(text)) / letters > 0.2:
        # Still mostly English (e.g. sentences from Wikipedia): answer from the Arabic record instead.
        if person_id and by_id.get(("person", str(person_id), "about")):
            name = by_id.get(("person", str(person_id), "person_name"), "")
            role = by_id.get(("person", str(person_id), "role"), "")
            text = f"أنا {name}{'، ' + role if role else ''}. {by_id[('person', str(person_id), 'about')]}"
        elif artifact_id and by_id.get(("artifact", str(artifact_id), "about")):
            name = by_id.get(("artifact", str(artifact_id), "artifact_name"), "")
            text = f"{name}: {by_id[('artifact', str(artifact_id), 'about')]}"
    result["text"] = text
    result["speech_text"] = prepare_speech_text(text, "ar")
    if result.get("persona_name"):
        result["persona_name"] = swap(result["persona_name"]) if result["persona_name"] != "Udjat Museum Guide" else "مرشد أوجات المتحفي"
    for ref in result.get("citations") or []:
        if ref.get("title"):
            ref["title"] = swap(ref["title"])
    return result


@app.post("/assistant")
def assistant(req: AssistantRequest):
    question = req.question.strip()
    if not question:
        raise HTTPException(422, "Enter a museum question.")
    lang = language_of(question, req.language)
    engine = assistant_engine(getattr(catalog, "version", 0), lang)
    checks = (
        ("artifact", req.artifact_id, engine.artifacts),
        ("museum", req.museum_id, engine.museums),
        ("person", req.person_id, engine.people),
        ("artifact", req.previous_artifact, engine.artifacts),
    )
    for kind, key, store in checks:
        if key and str(key) not in store:
            raise HTTPException(404, f"The selected {kind} was not found.")
    result = asdict(
        engine.ask(
            question,
            artifact_id=req.artifact_id,
            museum_id=req.museum_id,
            person_id=req.person_id,
            previous_artifact=req.previous_artifact,
            language=req.language,
        )
    )
    result.pop("diagnostic", None)
    return arabize(result, req.person_id, req.artifact_id)


class SpeakRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2500)
    language: Literal["auto", "en", "ar"] = "auto"
    gender: Literal["female", "male", "neutral"] = "neutral"
    persona: Literal["person", "guide"] = "guide"


@app.post("/speak")
async def speak(req: SpeakRequest):
    try:
        audio, mime, voice = await synthesize_speech(req.text, req.language, req.gender, req.persona)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except Exception as exc:
        LOG.warning("Neural TTS unavailable: %s", exc)
        raise HTTPException(503, "Neural speech synthesis is unavailable.") from exc
    return Response(content=audio, media_type=mime, headers={"X-Voice-Id": voice, "Cache-Control": "no-store"})


_CACHEABLE_PREFIXES = ("/museums", "/artifacts", "/people", "/hotels", "/restaurants", "/attractions", "/photos", "/preferences/options")


@app.middleware("http")
async def cache_policy(request: Request, call_next):
    response = await call_next(request)
    path = request.url.path
    if path.startswith(_CACHEABLE_PREFIXES) or path in ("/planner", "/me/planner", "/assistant"):
        response.headers["X-Udjat-Catalog"] = catalog.source
    if path.startswith(("/site", "/me", "/auth/", "/admin/")):
        response.headers["Cache-Control"] = "no-store"
    elif request.method == "GET" and response.status_code == 200 and path.startswith(_CACHEABLE_PREFIXES):
        ttl = 60 if catalog.source in ("bundled", "cached", "mixed") else 300
        response.headers.setdefault("Cache-Control", f"public, max-age={ttl}, stale-while-revalidate=60")
    return response


if (ROOT / "frontend").is_dir():
    app.mount("/site", StaticFiles(directory=ROOT / "frontend", html=True), name="site")
