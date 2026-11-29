#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export MSYS_NO_PATHCONV=1   # Git Bash on Windows: keep Azure IDs like /subscriptions/... unchanged
winpath() { cygpath -w "$1" 2>/dev/null || printf '%s\n' "$1"; }

api_host="udjat-museum-api-cad3fmd4cdhnb6bd.uaenorth-01.azurewebsites.net"
storage="udjatweb"
revision="$(git rev-parse HEAD)"
api_id="$(az webapp list --query "[?defaultHostName=='$api_host'].id | [0]" --output tsv)"
site="$(az storage account show --name "$storage" --query primaryEndpoints.web --output tsv)"
if [[ -z "$api_id" || -z "$site" ]]; then
  echo "The signed-in Azure subscription must expose both Udjat deployment resources." >&2
  exit 1
fi

package="$(mktemp -d)"
trap 'rm -rf -- "$package"' EXIT
mkdir -p "$package/build/Backend" "$package/build/src/udjat/assistant/data" "$package/build/Data/Hotels" "$package/build/Data/Gold"
cp Backend/{app,catalog,trip_planner}.py "$package/build/Backend/"
cp Backend/requirements.txt "$package/build/"
cp src/udjat/{__init__,paths,data_optimization}.py "$package/build/src/udjat/"
cp src/udjat/assistant/{__init__,demo_records,enhanced_nlp,museum_chat,nlp_trainer,security,tts}.py "$package/build/src/udjat/assistant/"
cp src/udjat/assistant/data/udjat_gold_export.csv "$package/build/src/udjat/assistant/data/"
cp Data/Hotels/*.csv "$package/build/Data/Hotels/"
cp Data/Gold/*.csv "$package/build/Data/Gold/"
printf '%s\n' "$revision" > "$package/build/release.txt"
if command -v zip >/dev/null; then
  (cd "$package/build" && zip -qr "$package/backend.zip" .)
else   # Git Bash on Windows has no zip: Python makes it
  python -c "import shutil, sys; shutil.make_archive(sys.argv[1], 'zip', sys.argv[2])" \
    "$(cygpath -w "$package/backend" 2>/dev/null || echo "$package/backend")" \
    "$(cygpath -w "$package/build" 2>/dev/null || echo "$package/build")"
fi

az webapp config appsettings set --ids "$api_id" \
  --settings SCM_DO_BUILD_DURING_DEPLOYMENT=true --output none
az webapp config set --ids "$api_id" \
  --startup-file "python -m uvicorn Backend.app:app --host 0.0.0.0 --port 8000" --output none
echo "Waiting 90 seconds so Azure finishes applying the settings before the upload..."
sleep 90
az webapp deploy --ids "$api_id" --src-path "$(winpath "$package/backend.zip")" --timeout 1800000 --type zip --output none

api="https://$api_host"
curl --fail --silent --show-error --retry 12 --retry-all-errors "$api/" |
  python -c 'import json,sys; assert json.load(sys.stdin)["release"] == sys.argv[1]' "$revision"
for tab in people hotels; do
  curl --fail --silent --show-error "$api/museums/graeco_roman/$tab" |
    python -c 'import json,sys; assert json.load(sys.stdin)'
done
curl --fail --silent --show-error -H 'Content-Type: application/json' \
  --data '{"question":"What is the Dendera Zodiac?"}' "$api/assistant" |
  python -c 'import json,sys; assert json.load(sys.stdin)["citations"]'
curl --fail --silent --show-error -H 'Content-Type: application/json' \
  --data '{"budget":18000,"currency":"EGP","days":2,"travelers":2,"museum_ids":["graeco_roman","nubia"]}' "$api/planner" |
  python -c 'import json,sys; days=json.load(sys.stdin)["days"]; assert len(days)==2 and all(d["hotel"] and 0 <= d["hotel"]["distance_km"] <= 10 for d in days)'

cp -r frontend "$package/site"
printf '%s\n' "$revision" > "$package/site/release.txt"
az storage blob upload-batch --account-name "$storage" --auth-mode key \
  --destination '$web' --source "$(winpath "$package/site")" --overwrite true --output none
published="$(curl --fail --silent --show-error "${site%/}/release.txt?v=$revision")"
[[ "$published" == "$revision" ]]
echo "Verified Azure API and website release $revision at $site"
