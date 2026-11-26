import os
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from databricks import sql

load_dotenv()

app = FastAPI(title="Udjat Museum API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],          # later: only your website's URL
    allow_methods=["GET"],
    allow_headers=["*"],
)

def query(q, params=None):
    with sql.connect(
        server_hostname=os.environ["DATABRICKS_SERVER_HOSTNAME"],
        http_path=os.environ["DATABRICKS_HTTP_PATH"],
        access_token=os.environ["DATABRICKS_TOKEN"],
    ) as conn:
        with conn.cursor() as cur:
            cur.execute(q, params or {})
            cols = [c[0] for c in cur.description]
            return [dict(zip(cols, row)) for row in cur.fetchall()]

@app.get("/")
def home():
    return {"status": "API is running"}

@app.get("/museums")
def museums():
    try:
        return query("SELECT * FROM udjat.gold.museum")
    except Exception as e:
        return {"error": type(e).__name__, "details": str(e)}

@app.get("/museums/{museum_id}")
def museum(museum_id: str):
    rows = query("SELECT * FROM udjat.gold.museum WHERE museum_id = :id", {"id": museum_id})
    if not rows:
        raise HTTPException(404, "Museum not found")
    return rows[0]

@app.get("/museums/{museum_id}/artifacts")
def artifacts(museum_id: str):
    try:
        return query("SELECT * FROM udjat.gold.artifact WHERE museum_id = :id", {"id": museum_id})
    except Exception as e:
        return {"error": type(e).__name__, "details": str(e)}