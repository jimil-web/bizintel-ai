import asyncio

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import create_app

pytestmark = pytest.mark.anyio
SALES = b"date,product,channel,units,revenue,cost\n2026-02-01,Lamp,Online,2,125.50,80\n"
INVENTORY = b"sku,product,on_hand,reorder_point,unit_cost\nLAMP,Lamp,12,5,10\n"
PAYMENTS = b"invoice_id,customer,due_date,amount,paid_amount\nA,Sample,2026-12-06,100,25\n"


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
def database(tmp_path, monkeypatch):
    path = tmp_path / "store" / "reports.sqlite3"
    monkeypatch.setenv("BIZINTEL_DB_PATH", str(path))
    return path


@pytest.fixture
async def client(database):
    origin = "http://127.0.0.1:8080"
    async with AsyncClient(
        transport=ASGITransport(app=create_app()), base_url=origin, headers={"Origin": origin},
    ) as api:
        signup = await api.post("/api/accounts", json={
            "username": "report-owner", "password": "report-test-password",
        })
        assert signup.status_code == 201
        yield api


async def save(api, kind, data, title=None, **extra):
    return await api.post("/api/reports", params={
        "kind": kind, "file_format": "csv", "currency": "INR", "title": title or f"{kind}.csv", **extra,
    }, content=data)


@pytest.mark.parametrize(
    ("kind", "content", "extra", "metric", "value"),
    [
        ("sales", SALES, {}, "revenue_minor", 12550),
        ("inventory", INVENTORY, {}, "stock_value_minor", "12000"),
        ("payments", PAYMENTS, {"as_of": "2026-12-07"}, "overdue_minor", 7500),
    ],
)
async def test_save_and_reopen_each_report(client, database, kind, content, extra, metric, value):
    assert (await client.get('/api/reports')).json()['items'] == []
    response = await save(client, kind, content, **extra)
    assert response.status_code == 200
    saved = response.json()
    assert database.is_file()

    # A separate client and request open a new SQLite connection.
    async with AsyncClient(
        transport=ASGITransport(app=create_app()), base_url=str(client.base_url), cookies=client.cookies,
    ) as reopened:
        page = (await reopened.get("/api/reports")).json()
        assert page == {"items": [saved], "next_before_id": None}
        detail = (await reopened.get(f"/api/reports/{saved['id']}")).json()
    assert detail.pop("report")[metric] == value
    assert detail == saved


async def test_simultaneous_retries_only_create_one_snapshot(client):
    responses = await asyncio.gather(
        save(client, "sales", SALES), save(client, "sales", SALES), save(client, "sales", SALES)
    )
    assert all(response.status_code == 200 for response in responses)
    ids = {response.json()["id"] for response in responses}
    assert len(ids) == 1
    assert len((await client.get("/api/reports")).json()["items"]) == 1

    other_currency = await save(client, "sales", SALES, currency="USD")
    assert other_currency.json()["id"] not in ids


async def test_history_uses_an_indexed_page_without_repeating_entries(client):
    for index in range(22):
        response = await save(client, "sales", SALES, title=f"sales-{index}.csv")
        assert response.status_code == 200
    first = (await client.get("/api/reports")).json()
    second = (await client.get("/api/reports", params={"before_id": first["next_before_id"]})).json()
    assert [item["title"] for item in first["items"]] == [f"sales-{i}.csv" for i in range(21, 1, -1)]
    assert [item["title"] for item in second["items"]] == ["sales-1.csv", "sales-0.csv"]
    assert second["next_before_id"] is None


async def test_invalid_save_does_not_create_a_report(client):
    assert (await save(client, "payments", PAYMENTS)).status_code == 422
    assert (await save(client, "inventory", SALES)).status_code == 422
    assert (await client.get('/api/reports')).json()['items'] == []
    assert (await client.get("/api/reports/999")).status_code == 404
