#!/usr/bin/env bash
# Copyright (c) 2026 Udjat contributors. All rights reserved.
set -euo pipefail
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1   # Git Bash on Windows: keep Azure IDs like /subscriptions/... unchanged
winpath() { cygpath -w "$1" 2>/dev/null || printf '%s\n' "$1"; }

api_host="udjat-museum-api-cad3fmd4cdhnb6bd.uaenorth-01.azurewebsites.net"
storage="udjatweb"
backend_only=false
if [[ "${1:-}" == "--backend-only" ]]; then backend_only=true; fi
api_id="$(az webapp list --query "[?defaultHostName=='$api_host'].id | [0]" --output tsv)"
if [[ -z "$api_id" ]]; then
  echo "The signed-in Azure subscription must expose the Udjat App Service." >&2
  exit 1
fi
if ! "$backend_only"; then
  npm ci --ignore-scripts
  npm run build
  site="$(az storage account show --name "$storage" --query primaryEndpoints.web --output tsv)"
  [[ -n "$site" ]]
fi

package="$(mktemp -d)"
trap 'rm -rf -- "$package"' EXIT
release_args=()
if ! "$backend_only"; then release_args+=(--revision "$(git rev-parse HEAD)"); fi
revision="$(python Backend/package_release.py "$(winpath "$package/backend.zip")" "${release_args[@]}")"

az webapp config appsettings set --ids "$api_id" \
  --settings SCM_DO_BUILD_DURING_DEPLOYMENT=true --output none
az webapp config set --ids "$api_id" \
  --startup-file "python -m uvicorn Backend.app:app --host 0.0.0.0 --port 8000" --output none
echo "Waiting 90 seconds so Azure finishes applying the settings before the upload..."
sleep 90
az webapp deploy --ids "$api_id" --src-path "$(winpath "$package/backend.zip")" --timeout 1800000 --type zip --output none

api="https://$api_host"
for attempt in {1..15}; do
  status="$(curl -sS --max-time 30 -o /dev/null -w '%{http_code}' "$api/" || true)"
  if [[ "$status" == "401" ]]; then break; fi
  sleep 10
done
[[ "$status" == "401" ]] || { echo "Expected protected API" >&2; exit 1; }

if [[ -n "${UDJAT_SMOKE_TOKEN:-}" ]]; then
  signed_request() {
    printf 'Authorization: Bearer %s\n' "$UDJAT_SMOKE_TOKEN" | curl --header @- "$@"
  }
  signed_request --fail --silent --show-error --retry 12 --retry-all-errors "$api/" |
    python -c 'import json,sys; data=json.load(sys.stdin); assert data["release"] == sys.argv[1] and data["data_source"] == "databricks"' "$revision"
  for tab in people hotels; do
    signed_request --fail --silent --show-error "$api/museums/graeco_roman/$tab" |
      python -c 'import json,sys; assert json.load(sys.stdin)'
  done
  signed_request --fail --silent --show-error -H 'Content-Type: application/json' \
    --data '{"question":"What is the Dendera Zodiac?"}' "$api/assistant" |
    python -c 'import json,sys; assert json.load(sys.stdin)["citations"]'
  signed_request --fail --silent --show-error -H 'Content-Type: application/json' \
    --data '{"budget":18000,"currency":"EGP","days":2,"travelers":2,"museum_ids":["graeco_roman","nubia"]}' "$api/planner" |
    python -c 'import json,sys; days=json.load(sys.stdin)["days"]; assert len(days)==2 and all(d["hotel"] and 0 <= d["hotel"]["distance_km"] <= 10 for d in days)'
else
  echo "No smoke-test session supplied. Skipping signed-in release and catalog checks."
fi
origin="${FRONTEND_ORIGIN:-https://udjatweb.z1.web.core.windows.net}"
python Backend/verify_account_release.py "$api" "$origin"
if "$backend_only"; then
  echo "Checked Azure API access controls for $revision"
  exit 0
fi
cp -r dist/site "$package/site"
printf '%s\n' "$revision" > "$package/site/release.txt"
az storage blob upload-batch --account-name "$storage" --auth-mode key \
  --destination '$web' --source "$(winpath "$package/site")" --overwrite true --output none
az storage blob delete-batch --account-name "$storage" --auth-mode key \
  --source '$web' --pattern '*.map' --output none
published="$(curl --fail --silent --show-error "${site%/}/release.txt?v=$revision")"
[[ "$published" == "$revision" ]]
echo "Checked API access controls and verified website release $revision at $site"
