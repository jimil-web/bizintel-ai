import os
from pathlib import Path

import uvicorn

from .main import create_app
from .security import AccountSecurity


def main() -> None:
    mode = os.getenv("BIZINTEL_RELEASE_MODE", "local")
    if mode not in {"hosted", "local"}:
        raise SystemExit("Set BIZINTEL_RELEASE_MODE to hosted or local.")

    host = os.getenv("BIZINTEL_HOST", "127.0.0.1")
    if mode == "local" and host not in {"127.0.0.1", "::1", "localhost"}:
        raise SystemExit("The local workspace must bind to a loopback address.")

    port = int(os.getenv("PORT", "8080"))
    security = AccountSecurity(local_port=port)
    if mode == "hosted":
        origin = os.getenv("BIZINTEL_ORIGIN") or os.getenv("RENDER_EXTERNAL_URL", "")
        try:
            security = AccountSecurity(hosted_origin=origin)
        except ValueError as error:
            raise SystemExit(str(error)) from error

    directory = Path(__file__).resolve().parents[2] / "frontend" / "dist"
    uvicorn.run(
        create_app(frontend_dir=directory, security=security),
        host=host, port=port, workers=1,
    )


if __name__ == "__main__":
    main()
