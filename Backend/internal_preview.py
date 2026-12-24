# Copyright (c) 2026 Udjat contributors. All rights reserved.
"""Local operator preview. Never included in the Azure release."""
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory

import uvicorn
from starlette.middleware.trustedhost import TrustedHostMiddleware

import app
import internal_analytics


def preview(site):
    public = app.ROOT / "dist/site"
    tools = app.ROOT / "Analytics/internal"
    if not (public / "index.html").is_file():
        raise RuntimeError("Build the visitor assets first.")
    for file in public.iterdir():
        if file.is_file():
            shutil.copyfile(file, site / file.name)
    # Keep the extra routes and their source entirely outside the visitor build.
    source = (app.ROOT / "frontend/app.js").read_text(encoding="utf-8")
    marker = 'else if (section === "account")'
    if source.count(marker) != 1:
        raise RuntimeError("Update the local preview router.")
    source = source.replace(marker, '''else if (section === "admin") await pageAdmin(page, params);
    else if (section === "face-check" && getSession()?.user.role === "admin") await pageFaceCheck(page);
    ''' + marker)
    (site / "app.js").write_text(source + "\n" + (tools / "tools.js").read_text(encoding="utf-8"), encoding="utf-8")
    with (site / "styles.css").open("a", encoding="utf-8") as css:
        css.write("\n" + (tools / "tools.css").read_text(encoding="utf-8"))
    service = app.create_app(extra_routes=internal_analytics.router, site=site)
    service.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])
    return service


if __name__ == "__main__":
    with TemporaryDirectory() as directory:
        uvicorn.run(preview(Path(directory)), host="127.0.0.1", port=8820, proxy_headers=False)
