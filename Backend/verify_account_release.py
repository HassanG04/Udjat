"""Probe the deployed account routes from the static website's origin."""

import argparse
import secrets

import requests


def verify(client, api, origin):
    def check(condition, message):
        if not condition:
            raise RuntimeError(message)

    routes = client.get(f"{api}/openapi.json", timeout=30)
    routes.raise_for_status()
    paths = routes.json()["paths"]
    for path, method in (
        ("/auth/register", "post"), ("/auth/login", "post"), ("/me/history", "post"),
        ("/me/planner", "post"), ("/me/trips", "post"), ("/me/preferences", "put"),
        ("/me/recommendations", "get"), ("/admin/dashboard", "get"), ("/admin/model/train", "post"),
    ):
        check(method in paths.get(path, {}), f"Missing {method.upper()} {path}")
    response = client.get(f"{api}/preferences/options", headers={"Origin": origin}, timeout=60)
    response.raise_for_status()
    check(response.headers.get("Access-Control-Allow-Origin") == origin, "Catalog response blocked by CORS")
    options = response.json()
    check(options.get("cities") and options.get("interests"), "The account catalog returned no options")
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
    print("Verified account routes, destination options, frontend CORS, the admin challenge and the database session lookup.")
