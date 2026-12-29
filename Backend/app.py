# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Udjat API for the Databricks catalog, trip planner and museum assistant."""

from contextlib import asynccontextmanager
from dataclasses import asdict
from functools import lru_cache
import json
import logging
import os
from pathlib import Path
import sys
from threading import Thread
import time
from typing import Annotated, Literal
from urllib.request import urlopen

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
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
from protection import ApiProtection, Page
from accounts import current_user, ranking, save_trip, router as account_routes
from trip_planner import HotelRegressor, build_trip, number
from udjat.assistant.enhanced_nlp import HFRouterGenerator, SmartMuseumAssistant
from udjat.assistant.museum_chat import ANSWER_PROMPT
from udjat.assistant.museum_chat import FILES, build_knowledge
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
    except Exception:
        LOG.warning("Background warmup exited early")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if os.getenv("UDJAT_SKIP_WARMUP") != "1":
        Thread(target=_warm_backend, daemon=True).start()
    yield


routes = APIRouter()
Pagination = Annotated[Page, Depends()]


async def validation_error(request: Request, exc: RequestValidationError):
    # Never echo submitted passwords, prompts or entire bodies in validation errors.
    errors = [{"loc": err["loc"], "msg": err["msg"]} for err in exc.errors()[:8]]
    return JSONResponse(status_code=422, content={"detail": errors})


async def unavailable(request: Request, exc: DatabaseUnavailable):
    return JSONResponse(status_code=503, content={"detail": "Service temporarily unavailable."})


def find(rows, field, value, message):
    record = next((row for row in rows if str(row[field]) == str(value)), None)
    if record is None:
        raise HTTPException(404, message)
    return record


@routes.get("/")
def home():
    version_file = ROOT / "release.txt"
    return {
        "status": "API is running",
        "planner": "hotel-regression",
        "assistant": "hybrid-museum-rag",
        "hf_llm": bool(ANSWER_PROMPT and os.getenv("HF_TOKEN", "").strip()),
        "data_source": "snapshot" if catalog.snapshot else "databricks",
        "release": version_file.read_text(encoding="ascii").strip() if version_file.exists() else "development",
    }


@routes.get("/museums")
def museums(page: Pagination = None):
    rows = sorted(catalog.read("museum"), key=lambda row: row["museum_name"])
    tickets = {row["museum_id"]: row for row in catalog.read("museum_ticket")}
    return [{**row, "ticket": tickets.get(row["museum_id"])}
            for row in (page.select(rows) if page else rows)]


@routes.get("/museums/{museum_id}")
def museum(museum_id: str):
    return find(museums(), "museum_id", museum_id, "Museum not found")


@routes.get("/museums/{museum_id}/artifacts")
def museum_artifacts(museum_id: str, page: Pagination = None):
    rows = [row for row in artifacts() if row["museum_id"] == museum_id]
    return page.select(rows) if page else rows


@routes.get("/museums/{museum_id}/people")
def museum_people(museum_id: str, page: Pagination = None):
    rows = [row for row in people() if museum_id in row["museum_ids"]]
    return page.select(rows) if page else rows


@routes.get("/museums/{museum_id}/hotels")
def museum_hotels(museum_id: str, page: Pagination = None):
    rows = sorted(catalog.hotels(museum_id), key=lambda row: number(row.get("distance_km")) or 0)
    return page.select(rows) if page else rows


@routes.get("/museums/{museum_id}/attractions")
def museum_attractions(museum_id: str, page: Pagination = None):
    rows = catalog.places("attraction", museum_id)
    return page.select(rows) if page else rows


@routes.get("/museums/{museum_id}/restaurants")
def museum_restaurants(museum_id: str, page: Pagination = None):
    rows = catalog.places("restaurant", museum_id)
    return page.select(rows) if page else rows


@routes.get("/attractions")
def attractions(page: Pagination = None):
    rows = catalog.places("attraction")
    return page.select(rows) if page else rows


@routes.get("/restaurants")
def restaurants(page: Pagination = None):
    rows = catalog.places("restaurant")
    return page.select(rows) if page else rows


@routes.get("/artifacts")
def artifacts(page: Pagination = None):
    rows = sorted(catalog.read("artifact"), key=lambda row: row["artifact_name"])
    return page.select(rows) if page else rows


@routes.get("/artifacts/{artifact_id}")
def artifact(artifact_id: int):
    return find(artifacts(), "artifact_id", artifact_id, "Artifact not found")


def related(id_field, row_id, rows, other_field):
    related_ids = {str(row[other_field]) for row in catalog.read("person_artifact")
                   if str(row[id_field]) == str(row_id)}
    return [row for row in rows if str(row[other_field]) in related_ids]


@routes.get("/artifacts/{artifact_id}/people")
def artifact_people(artifact_id: int, page: Pagination = None):
    rows = related("artifact_id", artifact_id, people(), "person_id")
    return page.select(rows) if page else rows


@routes.get("/people")
def people(page: Pagination = None):
    rows = sorted(catalog.people(), key=lambda row: row["person_name"])
    return page.select(rows) if page else rows


@routes.get("/people/{person_id}")
def person(person_id: int):
    return find(people(), "person_id", person_id, "Person not found")


@routes.get("/people/{person_id}/photos")
def person_photos(person_id: int, page: Pagination = None):
    rows = catalog.photos(person_id)
    return page.select(rows) if page else rows


@routes.get("/photos")
def photos(page: Pagination = None):
    rows = catalog.photos()
    return page.select(rows) if page else rows


@routes.get("/people/{person_id}/artifacts")
def person_artifacts(person_id: int, page: Pagination = None):
    rows = related("person_id", person_id, artifacts(), "artifact_id")
    return page.select(rows) if page else rows


@routes.get("/hotels")
def hotels(page: Pagination = None):
    rows = catalog.hotels()
    return page.select(rows) if page else rows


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


@routes.post("/planner")
def planner(req: PlanRequest):
    return plan_for(req, museums())


def plan_for(req, candidates, *, strict_radius=False):
    tickets = {row["museum_id"]: row for row in catalog.read("museum_ticket")}
    rate = 1 if req.currency == "EGP" else None
    if rate is None and not catalog.snapshot:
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


@routes.post("/me/planner")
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
    title: str = Field(default="My museum trip", min_length=1, max_length=120)
    package_id: Literal["saver", "balanced", "premium"] | None = None
    personalized: bool = True


@routes.post("/me/trips", status_code=201)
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


@lru_cache(maxsize=2)
def assistant_engine(bucket):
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
    hf_token = os.getenv("HF_TOKEN", "").strip()
    generator = HFRouterGenerator(token=hf_token) if hf_token and ANSWER_PROMPT else None
    guard = HFPromptGuard(token=hf_token) if (hf_token and os.getenv("HF_PROMPT_GUARD_ENABLED") == "1") else None
    return SmartMuseumAssistant(build_knowledge(tables), tables, generator=generator, hf_guard=guard)


@routes.post("/assistant")
def assistant(req: AssistantRequest):
    question = req.question.strip()
    if not question:
        raise HTTPException(422, "Enter a museum question.")
    engine = assistant_engine(getattr(catalog, "version", 0))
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
    return result


class SpeakRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2500)
    language: Literal["auto", "en", "ar"] = "auto"
    gender: Literal["female", "male", "neutral"] = "neutral"
    persona: Literal["person", "guide"] = "guide"


@routes.post("/speak")
async def speak(req: SpeakRequest):
    try:
        audio, mime, voice = await synthesize_speech(req.text, req.language, req.gender, req.persona)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except Exception as exc:
        LOG.warning("Neural TTS unavailable")
        raise HTTPException(503, "Neural speech synthesis is unavailable.") from exc
    return Response(content=audio, media_type=mime, headers={"X-Voice-Id": voice, "Cache-Control": "no-store"})


def create_app(*, extra_routes=None, site=ROOT / "dist" / "site"):
    service = FastAPI(title="Udjat Museum API", lifespan=lifespan, openapi_url=None,
                      docs_url=None, redoc_url=None)
    service.add_exception_handler(RequestValidationError, validation_error)
    service.add_exception_handler(DatabaseUnavailable, unavailable)
    service.include_router(account_routes)
    service.include_router(routes)
    if extra_routes is not None:
        service.include_router(extra_routes)
    if site.is_dir():
        service.mount("/site", StaticFiles(directory=site, html=True), name="site")
    service.add_middleware(ApiProtection)
    service.add_middleware(GZipMiddleware, minimum_size=500)
    service.add_middleware(
        CORSMiddleware,
        allow_origins=[origin.strip() for origin in origins.split(",") if origin.strip()],
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Content-Type", "Authorization"],
        expose_headers=["X-Next-Offset", "Retry-After"],
    )
    return service


app = create_app()
