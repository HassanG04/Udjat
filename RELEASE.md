# Udjat visitor releases

## Build and preview

Install the backend requirements and Node 24. From the repository root in PowerShell, run

```powershell
npm ci --ignore-scripts
npm run build
$env:UDJAT_DATA_SOURCE = "snapshot"
python Backend/manage_accounts.py migrate
python -m uvicorn Backend.app:app --host 127.0.0.1 --port 8819
```

Open [the visitor site](http://127.0.0.1:8819/site/). The signed-out screen offers login, registration, terms, privacy and photo credits. The local API serves only built assets from `dist/site`. Never serve the repository or the raw frontend directory.

Run `python Backend/internal_preview.py` separately for [the local dashboard](http://127.0.0.1:8820/site/#/admin). This uses the same database settings and a temporary site on loopback. The dashboard requires an administrator session. Keep the preview private. Neither the dashboard, face-review tools nor administrator CLI goes into the visitor site or App Service ZIP.

## Secrets and private material

- Store service credentials in server settings or local ignored environment files. A browser receives its user session and the API address. Never place service credentials in browser assets, URLs, notebooks, test fixtures or Git.
- Supply model instructions in a private JSON file at `.private/prompts.json` or set `UDJAT_PROMPTS_FILE` to an operator-owned path. Keep a protected backup outside Git. The ingestion pipeline and training notebooks require their private templates. The website assistant works from records without them. Optional provider calls can transmit instructions to the configured provider when enabled.
- The API schema and interactive documentation are disabled. Keep local copies under `.private/`. The build rejects common credential patterns, source map directives and internal tool references. Review release contents as well. Pattern checks cannot identify every possible secret.
- Removing a file in a commit preserves it in earlier history. Treat previously published prompts as disclosed. Rotate any exposed credential at its provider. Keep the repository and its exports private if they should be inaccessible outside the team.

## Default API limits

Only login and registration accept anonymous API calls. Browser preflight requests carry no application data. Sign-in is checked before request parsing. Each rolling minute allows 180 requests per client IP, 12 combined login and registration attempts per IP, 90 requests per account and 15 combined assistant, speech, planning and trip-creation requests per account. Exceeding a budget returns 429 with a retry interval.

Catalog lists default to 50 rows and accept up to 100. The visitor app follows the next offset. Request bodies are limited to 32 KiB. Uncompressed responses are limited to 1 MiB, or 3 MiB for speech. Oversized payloads return 413.

For multiple workers or instances, configure a shared Redis service using the server-only `UDJAT_REDIS_URL` setting and TLS. Otherwise limits apply per process and reset on restart. Verify that the hosting proxy supplies distinct client addresses through a trusted proxy configuration. Never trust arbitrary forwarded headers. Rate limits slow automated copying. A signed-in visitor can still save content delivered to their browser.

## Publication and history

Deploy the API and visitor build together using `bash Backend/deploy_azure.sh` from an authorized Azure CLI session. The script and GitHub workflow upload the built visitor files and remove stale source maps. The workflow deploys only the website. Review previously uploaded assets and purge stale CDN copies separately if applicable. Avoid publishing a frontend revision against an older API.

An optional short-lived visitor session in `UDJAT_SMOKE_TOKEN` enables signed-in catalog, release identifier, assistant and planner checks during deployment. Without it, deployment checks only public access restrictions, session lookup and CORS. Keep this token out of shell history and revoke it after verification.

Keep dated commits and preserve the original history. Review dates and identifiers with `git log --format="%h %aI %s"`. Git dates record development history and can be edited. They are not independent proof of ownership.
