from datetime import date
from io import BytesIO

import pytest
from httpx import ASGITransport, AsyncClient
from openpyxl import Workbook

from app.main import create_app

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def client(monkeypatch, tmp_path):
    monkeypatch.setenv("BIZINTEL_DB_PATH", str(tmp_path / "workspace.sqlite3"))
    origin = "http://127.0.0.1:8080"
    async with AsyncClient(
        transport=ASGITransport(app=create_app()), base_url=origin, headers={"Origin": origin},
    ) as api:
        signup = await api.post("/api/accounts", json={
            "username": "test-owner", "password": "test-owner-password",
        })
        assert signup.status_code == 201
        yield api


async def test_health(client):
    response = await client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


async def test_csv_import_trims_cells_skips_blank_rows_and_limits_preview(client):
    content = (
        "\ufeff Product , Revenue , Note\n"
        '" Desk, Oak ", 125, \n'
        ",,\n"
        + "Lamp,50,Sale\n" * 24
    )
    response = await client.post("/api/import/preview?file_format=csv", content=content.encode())
    assert response.status_code == 200
    data = response.json()
    assert data["columns"] == ["Product", "Revenue", "Note"]
    assert data["rows"][0] == ["Desk, Oak", "125", None]
    assert len(data["rows"]) == 20
    assert data["row_count"] == 25
    assert data["blank_rows_skipped"] == 1


async def test_xlsx_import_reads_first_worksheet_and_skips_uncached_formulas(client):
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Sales"
    sheet.append(["Product", "Units", "Total"])
    sheet.append(["  Lamp ", 5, "=B2*10"])
    workbook.create_sheet("Other").append(["Ignored"])
    with BytesIO() as buffer:
        workbook.save(buffer)
        response = await client.post("/api/import/preview?file_format=xlsx", content=buffer.getvalue())

    assert response.status_code == 200
    assert response.json() == {
        "columns": ["Product", "Units", "Total"],
        "rows": [["Lamp", "5", None]],
        "row_count": 1,
        "blank_rows_skipped": 0,
        "sheet_name": "Sales",
    }


@pytest.mark.parametrize(
    ("file_format", "content", "message"),
    [
        ("csv", b"", "The file is empty."),
        ("csv", b"a,A\n1,2", "Column names must be unique."),
        ("csv", b"a,b\n1", "Row 2 does not match the number of columns in the header."),
        ("csv", b"\xffa,b", "Save the file as a UTF-8 CSV and try again."),
        ("xlsx", b"not a workbook", "The Excel file could not be read. Save it as .xlsx and try again."),
    ],
)
async def test_import_rejects_invalid_files(client, file_format, content, message):
    response = await client.post(f"/api/import/preview?file_format={file_format}", content=content)
    assert response.status_code == 422
    assert response.json() == {"detail": message}


async def test_import_rejects_oversized_request(client):
    response = await client.post("/api/import/preview?file_format=csv", content=b"a" * (2 * 1024 * 1024 + 1))
    assert response.status_code == 413


async def test_sales_report_aggregates_every_row_using_exact_amounts(client):
    content = (
        "DATE,product,channel,units,revenue,cost\n"
        + "2026-02-01,Lamp,Online,2,0.10,0.03\n" * 21
        + "2026-01-31,Desk,Retail,1,2.25,1.10\n"
    )
    response = await client.post("/api/import/sales-report?file_format=csv", content=content.encode())
    assert response.status_code == 200
    report = response.json()
    assert report["row_count"] == 22
    assert report["units"] == 43
    assert report["forecast"] == {
        "status": "unavailable", "reason": "insufficient_history", "history_months": 2,
    }
    assert report["revenue_minor"] == 435
    assert report["cost_minor"] == 173
    assert report["gross_profit_minor"] == 262
    assert report["gross_margin_percent"] == 60.23
    assert report["first_date"] == "2026-01-31"
    assert report["last_date"] == "2026-02-01"
    assert [(row["label"], row["revenue_minor"]) for row in report["months"]] == [
        ("2026-01", 225), ("2026-02", 210)
    ]
    assert [row["label"] for row in report["products"]] == ["Desk", "Lamp"]
    assert [row["label"] for row in report["channels"]] == ["Retail", "Online"]


async def test_sales_report_accepts_excel_dates_and_handles_zero_revenue(client):
    workbook = Workbook()
    sheet = workbook.active
    sheet.append(["date", "product", "channel", "units", "revenue", "cost"])
    sheet.append([date(2026, 2, 7), "Sample", "Online", 1, 0, 1.25])
    with BytesIO() as buffer:
        workbook.save(buffer)
        response = await client.post("/api/import/sales-report?file_format=xlsx", content=buffer.getvalue())

    assert response.status_code == 200
    report = response.json()
    assert report["first_date"] == "2026-02-07"
    assert report["gross_profit_minor"] == -125
    assert report["gross_margin_percent"] is None


@pytest.mark.parametrize(
    ("content", "message"),
    [
        (
            b"date,product,channel,units,revenue\n2026-02-01,Lamp,Online,1,5",
            "Add these sales columns: cost.",
        ),
        (
            b"date,product,channel,units,revenue,cost\n,,,,,\n2026-02-30,Lamp,Online,1,5,3",
            "Row 3: enter a valid date",
        ),
        (
            b"date,product,channel,units,revenue,cost\n2026-02-01,Lamp,Online,1,-5,3",
            "Row 2: enter 'revenue' as a non-negative amount",
        ),
    ],
)
async def test_sales_report_explains_invalid_input(client, content, message):
    response = await client.post("/api/import/sales-report?file_format=csv", content=content)
    assert response.status_code == 422
    assert message in response.json()["detail"]


async def test_inventory_prioritizes_stock_exceptions_and_values_all_units(client):
    csv = (
        "SKU,product,on_hand,reorder_point,unit_cost\n"
        "HEALTHY,Lamp,25,10,120.50\n"
        "LOW,Pen,15,15,30\n"
        "OUT,Notebook,0,12,35\n"
    )
    response = await client.post("/api/import/inventory-report?file_format=csv", content=csv.encode())
    assert response.status_code == 200
    data = response.json()
    assert data["sku_count"] == 3
    assert data["units_on_hand"] == 40
    assert data["stock_value_minor"] == "346250"
    assert data["low_stock_count"] == 1
    assert data["out_of_stock_count"] == 1
    assert [(item["sku"], item["status"]) for item in data["items"]] == [
        ("OUT", "out_of_stock"), ("LOW", "low_stock"), ("HEALTHY", "in_stock"),
    ]


async def test_inventory_rejects_duplicate_skus_ignoring_case(client):
    csv = "sku,product,on_hand,reorder_point,unit_cost\nA,Lamp,1,1,2\na,Lamp,2,1,2\n"
    response = await client.post("/api/import/inventory-report?file_format=csv", content=csv.encode())
    assert response.status_code == 422
    assert response.json()["detail"] == "Row 3: 'sku' must be unique."


async def test_payment_report_uses_selected_date_and_partial_payments(client):
    csv = (
        "invoice_id,customer,due_date,amount,paid_amount\n"
        "A,Sample A,2026-11-07,100,25\n"
        "B,Sample B,2026-11-06,400,200\n"
        "C,Sample C,2026-12-07,600,0\n"
        "D,Sample D,2026-12-08,25,0\n"
        "E,Sample E,2026-08-01,17.50,17.50\n"
        "F,Sample F,2026-09-08,300,0\n"
        "G,Sample G,2026-09-07,200,0\n"
    )
    response = await client.post(
        "/api/import/payment-report?file_format=csv&as_of=2026-12-07", content=csv.encode(),
    )
    assert response.status_code == 200
    data = response.json()
    assert data["as_of"] == "2026-12-07"
    assert data["billed_minor"] == 164250
    assert data["paid_minor"] == 24250
    assert data["outstanding_minor"] == 140000
    assert data["overdue_minor"] == 77500
    assert data["overdue_count"] == 4
    assert [band["outstanding_minor"] for band in data["aging"]] == [7500, 20000, 30000, 20000]
    assert [(row["invoice_id"], row["status"]) for row in data["invoices"]] == [
        ("G", "overdue"), ("F", "overdue"), ("B", "overdue"), ("A", "overdue"),
        ("C", "due_today"), ("D", "open"), ("E", "paid"),
    ]


async def test_payment_report_rejects_overpayment(client):
    csv = "invoice_id,customer,due_date,amount,paid_amount\nA,Sample,2026-12-07,10,11\n"
    response = await client.post(
        "/api/import/payment-report?file_format=csv&as_of=2026-12-07", content=csv.encode(),
    )
    assert response.status_code == 422
    assert response.json()["detail"] == "Row 2: 'paid_amount' cannot exceed 'amount'."
