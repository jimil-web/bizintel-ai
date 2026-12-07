from pathlib import Path

from fastapi import Depends, FastAPI, Request

from .imports import router as imports_router
from .reports import router as reports_router
from .security import AccountSecurity, require_account, session_routes
from .web import mount_web


def create_app(*, frontend_dir: Path | None = None, security: AccountSecurity | None = None) -> FastAPI:
    security = security or AccountSecurity()
    app = FastAPI(
        title="BizIntel AI API", version="1.1.0", docs_url=None, redoc_url=None,
        openapi_url=None if security.secure else "/openapi.json",
    )
    app.state.account_security = security

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.middleware("http")
    async def prevent_private_api_caching(request: Request, call_next):
        response = await call_next(request)
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    app.include_router(session_routes(security))
    app.include_router(imports_router, dependencies=[Depends(require_account)])
    app.include_router(reports_router)

    if frontend_dir is not None:
        mount_web(app, frontend_dir)
    return app


app = create_app()
