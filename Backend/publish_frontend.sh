#!/usr/bin/env bash
# Upload the website to the Azure Storage static website ($web), fast to load:
#   - .js .css .html .json .svg are gzip-compressed (about 4x smaller downloads; every browser unpacks them)
#   - each file type gets a cache rule, so returning visitors don't download everything again
# Usage: bash Backend/publish_frontend.sh <folder> <az storage auth arguments...>
#   GitHub Actions: bash Backend/publish_frontend.sh frontend --connection-string "$CONN"
#   deploy_azure.sh: bash Backend/publish_frontend.sh "$package/site" --account-name udjatweb --auth-mode key
set -euo pipefail
src="$1"; shift
winpath() { cygpath -w "$1" 2>/dev/null || printf '%s\n' "$1"; }

work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
cp -r "$src"/. "$work/"

# Compress text files in place (same names, so links don't change).
find "$work" -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.json' -o -name '*.svg' \) -print0 |
  while IFS= read -r -d '' f; do gzip -9 -n -c "$f" > "$f.gz" && mv -f "$f.gz" "$f"; done

upload() {   # upload <pattern> <cache-control> [gzip]
  local extra=()
  if [[ "${3:-}" == "gzip" ]]; then extra=(--content-encoding gzip); fi
  if ! find "$work" -type f -name "$1" | grep -q .; then return 0; fi
  az storage blob upload-batch "${AUTH[@]}" --destination '$web' --source "$(winpath "$work")" \
    --pattern "$1" --content-cache-control "$2" "${extra[@]}" --overwrite true --output none
}
AUTH=("$@")

# Pages and the release marker: always ask for the newest version.
upload '*.html' 'no-cache' gzip
upload '*.txt'  'no-cache'
# Scripts and styles are loaded as file.js?v=N, so bump ?v= in index.html when you change them.
upload '*.js'   'public, max-age=86400' gzip
upload '*.css'  'public, max-age=86400' gzip
upload '*.json' 'public, max-age=3600' gzip
upload '*.svg'  'public, max-age=2592000' gzip
# Photos, video and fonts rarely change: keep them for 30 days.
for p in '*.mp4' '*.webm' '*.jpg' '*.jpeg' '*.png' '*.webp' '*.gif' '*.ico' '*.woff2'; do
  upload "$p" 'public, max-age=2592000'
done
echo "Website uploaded (compressed, with cache rules)."
