import csv
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, datetime, time
from io import BytesIO, StringIO
from typing import Literal
from xml.etree.ElementTree import ParseError
from zipfile import BadZipFile, ZipFile

from defusedxml.common import DefusedXmlException
from fastapi import APIRouter, HTTPException, Request
from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

from .operations import InventoryReport, PaymentReport, build_inventory_report, build_payment_report
from .sales import SalesReport, build_sales_report

MAX_UPLOAD_BYTES = 2 * 1024 * 1024
MAX_EXPANDED_BYTES = 16 * 1024 * 1024
MAX_ROWS = 5000
MAX_COLUMNS = 50
PREVIEW_ROWS = 20

router = APIRouter()
FileFormat = Literal["csv", "xlsx"]


class ImportPreview(BaseModel):
    columns: list[str]
    rows: list[list[str | None]]
    row_count: int
    blank_rows_skipped: int
    sheet_name: str | None = None


@dataclass
class CleanedSheet:
    columns: list[str]
    rows: list[tuple[int, list[str | None]]]
    blank_rows_skipped: int
    sheet_name: str | None


def cell_text(value: object) -> str | None:
    if isinstance(value, datetime) and value.time() == time.min:
        return value.date().isoformat()
    return None if value is None else str(value).strip() or None


def clean_rows(
    source: Iterable[Sequence[object]], *, sheet_name: str | None = None
) -> CleanedSheet:
    columns = []
    rows = []
    blank_rows = 0
    for row_number, raw_row in enumerate(source, start=1):
        if row_number > MAX_ROWS + 1:
            raise ValueError(f"Use at most {MAX_ROWS:,} data rows, including blank rows.")
        values = [cell_text(value) for value in raw_row]
        if not any(values):
            if row_number == 1:
                raise ValueError("Put the column names in the first row.")
            blank_rows += 1
            continue
        if row_number == 1:
            if sheet_name is not None:
                while values and values[-1] is None:
                    values.pop()
            if len(values) > MAX_COLUMNS:
                raise ValueError(f"Use at most {MAX_COLUMNS} columns.")
            if any(value is None for value in values):
                raise ValueError("Every column needs a name in the first row.")
            columns = [value for value in values if value is not None]
            if len({value.casefold() for value in columns}) != len(columns):
                raise ValueError("Column names must be unique.")
            continue

        width = len(columns)
        if sheet_name is not None and not any(values[width:]):
            values = (values + [None] * width)[:width]
        if len(values) != width:
            raise ValueError(f"Row {row_number} does not match the number of columns in the header.")
        rows.append((row_number, values))

    if not rows:
        raise ValueError("Add at least one data row below the column names.")
    return CleanedSheet(columns, rows, blank_rows, sheet_name)


def parse_upload(data: bytearray, file_format: FileFormat) -> CleanedSheet:
    if file_format == "csv":
        text = data.decode("utf-8-sig")
        if "\x00" in text:
            raise ValueError("Save the file as a UTF-8 CSV and try again.")
        return clean_rows(csv.reader(StringIO(text, newline=""), strict=True))

    with ZipFile(BytesIO(data)) as archive:
        members = archive.infolist()
        if len(members) > 500 or sum(item.file_size for item in members) > MAX_EXPANDED_BYTES:
            raise ValueError("The expanded Excel workbook is too large. Try a smaller workbook.")
    workbook = load_workbook(BytesIO(data), read_only=True, data_only=True, keep_links=False)
    try:
        if not workbook.worksheets:
            raise ValueError("Add a worksheet to the Excel file.")
        sheet = workbook.worksheets[0]
        if sheet.max_column is not None and sheet.max_column > MAX_COLUMNS:
            raise ValueError(f"Use at most {MAX_COLUMNS} columns.")
        return clean_rows(sheet.iter_rows(values_only=True), sheet_name=sheet.title)
    finally:
        workbook.close()


async def read_upload(request: Request, file_format: FileFormat) -> CleanedSheet:
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Choose a file no larger than 2 MB.")
        data.extend(chunk)
    if not data:
        raise HTTPException(status_code=422, detail="The file is empty.")
    try:
        return await run_in_threadpool(parse_upload, data, file_format)
    except UnicodeDecodeError as error:
        raise HTTPException(status_code=422, detail="Save the file as a UTF-8 CSV and try again.") from error
    except csv.Error as error:
        raise HTTPException(status_code=422, detail="The CSV could not be read. Check its commas and quotes.") from error
    except (BadZipFile, DefusedXmlException, InvalidFileException, ParseError, KeyError, OSError, IndexError, TypeError, RuntimeError) as error:
        raise HTTPException(status_code=422, detail="The Excel file could not be read. Save it as .xlsx and try again.") from error
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@router.post("/api/import/preview", response_model=ImportPreview)
async def import_preview(request: Request, file_format: FileFormat) -> ImportPreview:
    return build_preview(await read_upload(request, file_format))


def build_preview(sheet: CleanedSheet) -> ImportPreview:
    return ImportPreview(
        columns=sheet.columns,
        rows=[values for _, values in sheet.rows[:PREVIEW_ROWS]],
        row_count=len(sheet.rows),
        blank_rows_skipped=sheet.blank_rows_skipped,
        sheet_name=sheet.sheet_name,
    )


@router.post("/api/import/sales-report", response_model=SalesReport)
async def sales_report(request: Request, file_format: FileFormat) -> SalesReport:
    sheet = await read_upload(request, file_format)
    try:
        return await run_in_threadpool(build_sales_report, sheet.columns, sheet.rows)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error



@router.post("/api/import/inventory-report", response_model=InventoryReport)
async def inventory_report(request: Request, file_format: FileFormat) -> InventoryReport:
    sheet = await read_upload(request, file_format)
    try:
        return await run_in_threadpool(build_inventory_report, sheet.columns, sheet.rows)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@router.post("/api/import/payment-report", response_model=PaymentReport)
async def payment_report(request: Request, file_format: FileFormat, as_of: date) -> PaymentReport:
    sheet = await read_upload(request, file_format)
    try:
        return await run_in_threadpool(build_payment_report, sheet.columns, sheet.rows, as_of)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
