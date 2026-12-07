import hashlib
import sqlite3
from contextlib import closing

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import create_app
from app.security import AccountSecurity, HOSTED_COOKIE, LOCAL_COOKIE

ORIGIN = "https://bizintel.example"
PASSWORD = "automated-test-password-not-for-deploy"
SALES = b"date,product,channel,units,revenue,cost\n2026-02-01,Lamp,Online,2,125.50,80\n"
SAVE_URL = "/api/reports?kind=sales&file_format=csv&currency=INR&title=sales.csv"


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
def frontend(tmp_path, monkeypatch):
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "app-test.js").write_text("document.title = 'BizIntel AI';")
    (tmp_path / "index.html").write_text("<html><head></head><body>BizIntel AI</body></html>")
    monkeypatch.setenv("BIZINTEL_DB_PATH", str(tmp_path / "workspace.sqlite3"))
    return tmp_path


@pytest.fixture
def hosted_app(frontend):
    return create_app(frontend_dir=frontend, security=AccountSecurity(hosted_origin=ORIGIN))


@pytest.fixture
async def hosted(hosted_app):
    async with AsyncClient(transport=ASGITransport(app=hosted_app), base_url=ORIGIN) as client:
        yield client


async def register(client, username="Owner", **kwargs):
    return await client.post(
        "/api/accounts", json={"username": username, "password": PASSWORD},
        headers={"Origin": str(client.base_url).rstrip("/")}, **kwargs,
    )


@pytest.mark.anyio
async def test_hosted_pages_are_served_and_private_data_requires_sign_in(hosted, frontend):
    for path in ("/", "/signin", "/signup", "/dashboard", "/import", "/operations", "/reports"):
        page = await hosted.get(path)
        assert page.status_code == 200 and "BizIntel AI" in page.text
    assert (await hosted.get("/assets/app-test.js")).status_code == 200
    assert (await hosted.get("/api/health")).json() == {"status": "ok"}
    for path in ("/sample-sales.csv", "/api/metrics", "/api/demo/reports/sales", "/openapi.json"):
        assert (await hosted.get(path)).status_code == 404
    assert (await hosted.get("/api/session")).json() == {"account": None}

    for path in ("/api/reports", "/api/reports/1"):
        response = await hosted.get(path)
        assert response.status_code == 401
        assert response.headers["cache-control"] == "no-store"
    assert (await hosted.post("/api/import/preview?file_format=csv", content=SALES)).status_code == 401
    assert (await hosted.post(SAVE_URL, content=SALES)).status_code == 401
    assert not (frontend / "workspace.sqlite3").exists()


@pytest.mark.anyio
async def test_hosted_signup_origin_validation_and_server_side_logout(hosted, frontend):
    credentials = {"username": "owner", "password": PASSWORD}
    for origin in ("https://other.example", None):
        headers = {"Origin": origin} if origin else {}
        for path in ("/api/accounts", "/api/session"):
            assert (await hosted.post(path, headers=headers, json=credentials)).status_code == 403

    malformed = await hosted.post("/api/accounts", headers={"Origin": ORIGIN}, json={"password": [PASSWORD]})
    assert malformed.status_code == 422 and PASSWORD not in malformed.text
    oversized = await hosted.post("/api/accounts", headers={"Origin": ORIGIN}, json={"password": "x" * 4096})
    assert oversized.status_code == 413
    weak = await hosted.post("/api/accounts", headers={"Origin": ORIGIN}, json={
        "username": "owner", "password": "short",
    })
    assert weak.status_code == 422

    signed_in = await register(hosted)
    assert signed_in.status_code == 201
    account = signed_in.json()["account"]
    assert account["username"] == "owner"
    cookie = signed_in.headers["set-cookie"]
    assert all(flag in cookie for flag in ("HttpOnly", "Secure", "SameSite=strict", "Path=/"))
    assert "Domain=" not in cookie
    token = hosted.cookies.get(HOSTED_COOKIE)
    with closing(sqlite3.connect(frontend / "workspace.sqlite3")) as db:
        salt, digest = db.execute("SELECT salt, password_hash FROM accounts").fetchone()
        stored_token = db.execute("SELECT token_hash FROM account_sessions").fetchone()[0]
    assert len(salt) == 16 and digest != PASSWORD.encode() and len(digest) == 32
    assert stored_token == hashlib.sha256(token.encode()).digest()

    duplicate = await register(hosted, "OWNER")
    assert duplicate.status_code == 409
    assert (await hosted.get("/api/session")).json() == {"account": account}
    assert (await hosted.get("/api/reports")).json() == {"items": [], "next_before_id": None}
    assert (await hosted.post(SAVE_URL, headers={"Origin": "https://other.example"}, content=SALES)).status_code == 403
    assert (await hosted.post(SAVE_URL, content=SALES)).status_code == 403

    assert (await hosted.delete("/api/session", headers={"Origin": "https://other.example"})).status_code == 403
    assert (await hosted.delete("/api/session", headers={"Origin": ORIGIN})).status_code == 204
    replayed = await hosted.get("/api/reports", headers={"Cookie": f"{HOSTED_COOKIE}={token}"})
    assert replayed.status_code == 401
    incorrect = await hosted.post("/api/session", headers={"Origin": ORIGIN}, json={
        "username": "owner", "password": "incorrect",
    })
    assert incorrect.status_code == 401
    signin = await hosted.post("/api/session", headers={"Origin": ORIGIN}, json=credentials)
    assert signin.json() == {"account": account}
    assert hosted.cookies.get(HOSTED_COOKIE) != token


@pytest.mark.anyio
async def test_report_history_and_direct_links_are_isolated_by_account(hosted, hosted_app):
    await register(hosted, "first-owner")
    first = await hosted.post(SAVE_URL, headers={"Origin": ORIGIN}, content=SALES)
    assert first.status_code == 200
    first_id = first.json()["id"]

    async with AsyncClient(transport=ASGITransport(app=hosted_app), base_url=ORIGIN) as second:
        await register(second, "second-owner")
        assert (await second.get("/api/reports")).json()["items"] == []
        assert (await second.get(f"/api/reports/{first_id}")).status_code == 404
        saved = await second.post(SAVE_URL, headers={"Origin": ORIGIN}, content=SALES)
        assert saved.status_code == 200 and saved.json()["id"] != first_id
        second_id = saved.json()["id"]
        assert (await hosted.get(f"/api/reports/{second_id}")).status_code == 404
        assert [r["id"] for r in (await second.get("/api/reports")).json()["items"]] == [second_id]
        assert (await second.get(f"/api/reports?before_id={second_id}")).json()["items"] == []
    first_detail = await hosted.get(f"/api/reports/{first_id}")
    assert first_detail.json()["report"]["revenue_minor"] == 12550


@pytest.mark.anyio
async def test_local_release_has_account_creation_with_loopback_cookie(frontend):
    app = create_app(frontend_dir=frontend)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://127.0.0.1:8080") as client:
        assert (await client.get("/signup")).status_code == 200
        response = await register(client)
        assert response.status_code == 201
        assert client.cookies.get(LOCAL_COOKIE) and "Secure" not in response.headers["set-cookie"]
        preview = await client.post("/api/import/preview?file_format=csv", content=SALES, headers={
            "Origin": "http://127.0.0.1:8080",
        })
        assert preview.json()["row_count"] == 1


def test_hosted_access_requires_https():
    with pytest.raises(ValueError, match="HTTPS origin"):
        AccountSecurity(hosted_origin="http://bizintel.example")
