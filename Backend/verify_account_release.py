# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Probe the deployed account routes from the static website's origin."""

import argparse
import secrets

import requests


def verify(client, api, origin):
    def check(condition, message):
        if not condition:
            raise RuntimeError(message)

    for path in ("/docs", "/redoc", "/openapi.json"):
        check(client.get(api + path, timeout=30).status_code == 404, f"Unexpected public documentation at {path}")
    for method, path in (("GET", "/"), ("GET", "/museums"), ("GET", "/preferences/options"),
                         ("POST", "/assistant"), ("POST", "/planner"), ("POST", "/speak")):
        response = client.request(method, api + path, headers={"Origin": origin}, timeout=30)
        check(response.status_code == 401, f"Missing authentication on {path}")
        check(response.headers.get("Access-Control-Allow-Origin") == origin, f"CORS blocked on {path}")
    for method, path in (("POST", "/me/history"), ("PUT", "/me/preferences"), ("DELETE", "/me/trips/example")):
        preflight = client.options(f"{api}{path}", headers={
            "Origin": origin, "Access-Control-Request-Method": method,
            "Access-Control-Request-Headers": "authorization,content-type",
        }, timeout=30)
        preflight.raise_for_status()
        headers = preflight.headers
        check(headers.get("Access-Control-Allow-Origin") == origin, f"Origin blocked on {path}")
        methods = {m.strip() for m in headers.get("Access-Control-Allow-Methods", "").split(",")}
        allowed = {h.strip().lower() for h in headers.get("Access-Control-Allow-Headers", "").split(",")}
        check(method in methods and {"authorization", "content-type"} <= allowed, f"Preflight blocked on {path}")
    protected = client.get(f"{api}/admin/dashboard", timeout=30)
    check(protected.status_code == 401, "Expected an authentication challenge on /admin/dashboard")
    # A well-formed, unissued token exercises the actual sessions-to-users query.
    session = client.get(f"{api}/me", headers={
        "Authorization": "Bearer " + secrets.token_urlsafe(32),
    }, timeout=60)
    check(session.status_code == 401 and session.headers.get("WWW-Authenticate") == "Bearer",
          "The account database did not complete the unknown-session lookup")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("api")
    parser.add_argument("origin")
    args = parser.parse_args()
    with requests.Session() as session:
        verify(session, args.api.rstrip("/"), args.origin.rstrip("/"))
    print("Verified API access controls, documentation restrictions, CORS and session lookup.")
