import hashlib
import json
import sqlite3
from contextlib import closing
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Path as PathParam, Query, Request
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

from .imports import FileFormat, read_upload
from .operations import InventoryReport, PaymentReport, build_inventory_report, build_payment_report
from .sales import SalesReport, build_sales_report
from .security import CurrentAccount
from .storage import Database, connect

router = APIRouter(prefix="/api/reports")
ReportKind = Literal["sales", "inventory", "payments"]
Currency = Literal["INR", "USD"]
Report = SalesReport | InventoryReport | PaymentReport
PAGE_SIZE = 20
SUMMARY_COLUMNS = "id, kind, title, currency, saved_at"


class SavedReport(BaseModel):
    id: int
    kind: ReportKind
    title: str
    currency: Currency
    saved_at: datetime


class SavedReportDetail(SavedReport):
    report: Report


class ReportPage(BaseModel):
    items: list[SavedReport]
    next_before_id: int | None


def report_db(path: Path) -> sqlite3.Connection:
    connection = connect(path)
    try:
        connection.executescript("""
            CREATE TABLE IF NOT EXISTS workspace_reports (
                id INTEGER PRIMARY KEY,
                account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                kind TEXT NOT NULL CHECK (kind IN ('sales', 'inventory', 'payments')),
                title TEXT NOT NULL,
                currency TEXT NOT NULL CHECK (currency IN ('INR', 'USD')),
                saved_at TEXT NOT NULL,
                report_json TEXT NOT NULL,
                fingerprint TEXT NOT NULL,
                UNIQUE(account_id, fingerprint)
            );
            CREATE INDEX IF NOT EXISTS workspace_reports_history
                ON workspace_reports(account_id, id DESC);
        """)
    except sqlite3.Error:
        connection.close()
        raise
    return connection


def write_report(
    path: Path, account_id: int, kind: ReportKind, title: str, currency: Currency, report: Report
) -> SavedReport:
    payload = report.model_dump_json()
    fingerprint = hashlib.sha256(
        json.dumps([kind, title, currency, payload], ensure_ascii=False).encode("utf-8")
    ).hexdigest()
    saved_at = datetime.now(timezone.utc).isoformat()
    with closing(report_db(path)) as connection, connection:
        connection.execute("""
            INSERT INTO workspace_reports (account_id, kind, title, currency, saved_at, report_json, fingerprint)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(account_id, fingerprint) DO NOTHING
        """, (account_id, kind, title, currency, saved_at, payload, fingerprint))
        row = connection.execute(
            f"SELECT {SUMMARY_COLUMNS} FROM workspace_reports WHERE account_id = ? AND fingerprint = ?",
            (account_id, fingerprint),
        ).fetchone()
    return SavedReport.model_validate(dict(row))


@router.post("", response_model=SavedReport)
async def save_report(
    request: Request,
    path: Database,
    account: CurrentAccount,
    kind: ReportKind,
    file_format: FileFormat,
    currency: Currency,
    title: Annotated[str, Query(min_length=1, max_length=255)],
    as_of: date | None = None,
) -> SavedReport:
    title = title.strip()
    if not title:
        raise HTTPException(status_code=422, detail="The report needs a file name.")
    if kind == "payments" and as_of is None:
        raise HTTPException(status_code=422, detail="Choose an as-of date for the payment report.")

    sheet = await read_upload(request, file_format)
    try:
        if kind == "sales":
            report = await run_in_threadpool(build_sales_report, sheet.columns, sheet.rows)
        elif kind == "inventory":
            report = await run_in_threadpool(build_inventory_report, sheet.columns, sheet.rows)
        else:
            report = await run_in_threadpool(build_payment_report, sheet.columns, sheet.rows, as_of)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return await run_in_threadpool(write_report, path, account.id, kind, title, currency, report)


@router.get("", response_model=ReportPage)
def list_reports(
    path: Database,
    account: CurrentAccount,
    before_id: Annotated[int | None, Query(ge=1, le=2**63 - 1)] = None,
) -> ReportPage:
    sql = f"SELECT {SUMMARY_COLUMNS} FROM workspace_reports WHERE account_id = ?"
    params = [account.id]
    if before_id is not None:
        sql += " AND id < ?"
        params.append(before_id)
    sql += " ORDER BY id DESC LIMIT ?"
    params.append(PAGE_SIZE + 1)
    with closing(report_db(path)) as connection:
        rows = connection.execute(sql, params).fetchall()
    items = [SavedReport.model_validate(dict(row)) for row in rows[:PAGE_SIZE]]
    return ReportPage(items=items, next_before_id=items[-1].id if len(rows) > PAGE_SIZE else None)


@router.get("/{report_id}", response_model=SavedReportDetail)
def get_report(
    path: Database,
    account: CurrentAccount,
    report_id: Annotated[int, PathParam(ge=1, le=2**63 - 1)],
) -> SavedReportDetail:
    with closing(report_db(path)) as connection:
        row = connection.execute(
            f"SELECT {SUMMARY_COLUMNS}, report_json FROM workspace_reports WHERE account_id = ? AND id = ?",
            (account.id, report_id),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="This saved report could not be found.")
    record = dict(row)
    record["report"] = json.loads(record.pop("report_json"))
    return SavedReportDetail.model_validate(record)
