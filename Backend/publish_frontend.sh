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

upload() {   # upload <pattern> <content-type> <cache-control> [gzip]
  # The content type must be given: with a cache rule or gzip set, Azure would otherwise store
  # application/octet-stream, and browsers then DOWNLOAD the page instead of showing it.
  local extra=(--content-type "$2")
  if [[ "${4:-}" == "gzip" ]]; then extra+=(--content-encoding gzip); fi
  if ! find "$work" -type f -name "$1" | grep -q .; then return 0; fi
  az storage blob upload-batch "${AUTH[@]}" --destination '$web' --source "$(winpath "$work")" \
    --pattern "$1" --content-cache-control "$3" "${extra[@]}" --overwrite true --output none
}
AUTH=("$@")

# Scripts and styles are loaded as file.js?v=N, so bump ?v= in index.html when you change them.
upload '*.js'   'application/javascript; charset=utf-8' 'public, max-age=86400' gzip
upload '*.css'  'text/css; charset=utf-8'               'public, max-age=86400' gzip
upload '*.json' 'application/json; charset=utf-8'       'public, max-age=3600' gzip
upload '*.svg'  'image/svg+xml'                         'public, max-age=2592000' gzip
# Photos, video and fonts rarely change: keep them for 30 days.
upload '*.mp3'   'audio/mpeg'   'public, max-age=2592000'
upload '*.mp4'   'video/mp4'    'public, max-age=2592000'
upload '*.webm'  'video/webm'   'public, max-age=2592000'
upload '*.jpg'   'image/jpeg'   'public, max-age=2592000'
upload '*.jpeg'  'image/jpeg'   'public, max-age=2592000'
upload '*.png'   'image/png'    'public, max-age=2592000'
upload '*.webp'  'image/webp'   'public, max-age=2592000'
upload '*.gif'   'image/gif'    'public, max-age=2592000'
upload '*.ico'   'image/x-icon' 'public, max-age=2592000'
upload '*.woff2' 'font/woff2'   'public, max-age=2592000'
# Publish the entry point after its versioned assets are available.
upload '*.html' 'text/html; charset=utf-8'              'no-cache' gzip
upload '*.txt'  'text/plain; charset=utf-8'             'no-cache'
echo "Website uploaded (compressed, with cache rules)."
