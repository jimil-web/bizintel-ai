from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles


def mount_web(app: FastAPI, directory: Path) -> None:
    html_file = directory / "index.html"
    if not html_file.is_file() or not (directory / "assets").is_dir():
        raise RuntimeError("Build the frontend with npm run build before starting the release.")
    app.mount("/assets", StaticFiles(directory=directory / "assets"), name="web-assets")
    html = html_file.read_text(encoding="utf-8")

    def index() -> HTMLResponse:
        return HTMLResponse(html, headers={
            "Cache-Control": "no-cache",
            "Content-Security-Policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
            "X-Content-Type-Options": "nosniff",
        })

    for route in ("/", "/signin", "/signup", "/dashboard", "/import", "/operations", "/reports", "/reports/{report_id}"):
        app.add_api_route(route, index, methods=["GET", "HEAD"], include_in_schema=False)
