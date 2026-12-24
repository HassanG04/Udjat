# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Create the private Udjat workspace and publish the checked-in Power BI project."""

import argparse
import base64
import json
import os
from pathlib import Path
import subprocess
import time
from uuid import UUID

import requests


ROOT = Path(__file__).resolve().parent
API = "https://api.fabric.microsoft.com/v1"
DESCRIPTION = "Private Udjat museum traveler analytics."


def definition(folder, model_id=None):
    files = (["definition.pbism", "model.bim"] if model_id is None else
             ["definition.pbir", *(p.relative_to(folder).as_posix() for p in sorted((folder / "definition").rglob("*.json")))])
    parts = []
    for path in files:
        payload = (folder / path).read_bytes()
        if path == "definition.pbir":
            ref = json.loads(payload)
            ref["datasetReference"] = {"byConnection": {"connectionString": f"semanticmodelid={model_id}"}}
            payload = json.dumps(ref).encode()
        parts.append({"path": path, "payloadType": "InlineBase64",
                      "payload": base64.b64encode(payload).decode("ascii")})
    return {"parts": parts}


def call(session, method, path, body=None):
    url = API + path
    response = session.request(method, url, json=body, timeout=40)
    response.raise_for_status()
    if response.status_code != 202:
        return response.json() if response.content else {}
    operation = str(UUID(response.headers["x-ms-operation-id"]))
    deadline = time.monotonic() + 900
    while time.monotonic() < deadline:
        time.sleep(max(1, min(60, int(response.headers.get("Retry-After", "3")))))
        response = session.get(f"{API}/operations/{operation}", timeout=40)
        response.raise_for_status()
        state = response.json()
        if state["status"] == "Succeeded":
            return
        if state["status"] in ("Failed", "Cancelled", "Canceled"):
            raise RuntimeError(f"Fabric operation {operation}: {state.get('error', {}).get('errorCode', state['status'])}")
    raise RuntimeError(f"Fabric operation still pending: {operation}")


def lookup(session, path, name):
    url = API + path
    matches = []
    params = {}
    while True:
        response = session.get(url, params=params, timeout=40)
        response.raise_for_status()
        page = response.json()
        matches.extend(item for item in page["value"] if item["displayName"] == name)
        if not page.get("continuationToken"):
            break
        params = {"continuationToken": page["continuationToken"]}
    if len(matches) > 1:
        raise RuntimeError(f"Multiple {name} matches at {path}")
    return matches[0] if matches else None


def upsert(session, collection, parts):
    existing = lookup(session, collection, "Udjat")
    if existing:
        if existing.get("description") != DESCRIPTION:
            raise RuntimeError(f"An unrelated item named Udjat already exists at {collection}.")
        call(session, "POST", f"{collection}/{existing['id']}/updateDefinition", {"definition": parts})
        return existing["id"]
    call(session, "POST", collection, {"displayName": "Udjat", "description": DESCRIPTION, "definition": parts})
    published = lookup(session, collection, "Udjat")
    if not published:
        raise RuntimeError(f"Publication finished but the item is unavailable at {collection}.")
    return published["id"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--connection-id", type=UUID, help="Fabric cloud connection for the Udjat SQL warehouse")
    args = parser.parse_args()
    token = os.getenv("FABRIC_TOKEN")
    if not token:
        try:
            token = subprocess.check_output(["az", "account", "get-access-token", "--resource",
                "https://api.fabric.microsoft.com", "--query", "accessToken", "--output", "tsv"], text=True).strip()
        except (FileNotFoundError, subprocess.CalledProcessError):
            parser.exit(2, "Power BI publication requires an authenticated Azure CLI or a Fabric access token in FABRIC_TOKEN.\n")
    with requests.Session() as session:
        session.headers["Authorization"] = f"Bearer {token}"
        workspace = lookup(session, "/workspaces", "Udjat")
        if workspace is None:
            call(session, "POST", "/workspaces", {"displayName": "Udjat", "description": DESCRIPTION})
            workspace = lookup(session, "/workspaces", "Udjat")
        if not workspace or workspace.get("description") != DESCRIPTION:
            raise RuntimeError("The private project workspace could not be identified.")
        path = f"/workspaces/{workspace['id']}"
        model_id = upsert(session, path + "/semanticModels", definition(ROOT / "Udjat.SemanticModel"))
        report_id = upsert(session, path + "/reports", definition(ROOT / "Udjat.Report", model_id))
        print(f"https://app.powerbi.com/groups/{workspace['id']}/reports/{report_id}")
        if args.connection_id:
            connection = call(session, "GET", f"/connections/{args.connection_id}")
            binding = {key: connection[key] for key in ("id", "connectivityType", "connectionDetails")}
            binding["connectionDetails"] = {k: binding["connectionDetails"][k] for k in ("type", "path")}
            call(session, "POST", f"{path}/semanticModels/{model_id}/bindConnection", {"connectionBinding": binding})
            print("Warehouse connection bound. Open the report to verify a live query.")
        else:
            print("Report published. Bind the semantic model to its Databricks OAuth cloud connection in Power BI.")


if __name__ == "__main__":
    main()
