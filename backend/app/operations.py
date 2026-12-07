from datetime import date
from typing import Literal

from pydantic import BaseModel

from .sheet_values import report_rows

INVENTORY_COLUMNS = ("sku", "product", "on_hand", "reorder_point", "unit_cost")
PAYMENT_COLUMNS = ("invoice_id", "customer", "due_date", "amount", "paid_amount")
DETAIL_LIMIT = 20

StockStatus = Literal["out_of_stock", "low_stock", "in_stock"]
PaymentStatus = Literal["overdue", "due_today", "open", "paid"]
STOCK_PRIORITY = {"out_of_stock": 0, "low_stock": 1, "in_stock": 2}
PAYMENT_PRIORITY = {"overdue": 0, "due_today": 1, "open": 2, "paid": 3}


class StockItem(BaseModel):
    sku: str
    product: str
    on_hand: int
    reorder_point: int
    status: StockStatus


class InventoryReport(BaseModel):
    sku_count: int
    units_on_hand: int
    out_of_stock_count: int
    low_stock_count: int
    stock_value_minor: str
    items: list[StockItem]


class Invoice(BaseModel):
    invoice_id: str
    customer: str
    due_date: date
    outstanding_minor: int
    status: PaymentStatus


class AgingBand(BaseModel):
    label: str
    invoice_count: int = 0
    outstanding_minor: int = 0


class PaymentReport(BaseModel):
    as_of: date
    invoice_count: int
    billed_minor: int
    paid_minor: int
    outstanding_minor: int
    overdue_minor: int
    overdue_count: int
    aging: list[AgingBand]
    invoices: list[Invoice]


def build_inventory_report(
    columns: list[str], rows: list[tuple[int, list[str | None]]]
) -> InventoryReport:
    items = []
    seen = set()
    units = value = out_of_stock = low_stock = 0
    for row in report_rows(columns, rows, INVENTORY_COLUMNS, "inventory"):
        sku = row.unique_id("sku", seen)
        product = row.text("product")
        on_hand = row.whole_number("on_hand")
        reorder_point = row.whole_number("reorder_point")
        unit_cost = row.money("unit_cost")
        status: StockStatus = "in_stock"
        if on_hand == 0:
            out_of_stock += 1
            status = "out_of_stock"
        elif on_hand <= reorder_point:
            low_stock += 1
            status = "low_stock"

        units += on_hand
        value += on_hand * unit_cost
        items.append(StockItem(
            sku=sku, product=product, on_hand=on_hand, reorder_point=reorder_point, status=status,
        ))
    items.sort(key=lambda item: (STOCK_PRIORITY[item.status], item.on_hand, item.sku.casefold()))
    return InventoryReport(
        sku_count=len(items),
        units_on_hand=units,
        out_of_stock_count=out_of_stock,
        low_stock_count=low_stock,
        # Preserve all digits when large stock valuations reach the browser.
        stock_value_minor=str(value),
        items=items[:DETAIL_LIMIT],
    )


def build_payment_report(
    columns: list[str], rows: list[tuple[int, list[str | None]]], as_of: date
) -> PaymentReport:
    invoices = []
    seen = set()
    billed = paid = overdue = overdue_count = 0
    aging = [AgingBand(label=label) for label in ("1–30 days", "31–60 days", "61–90 days", "91+ days")]
    for row in report_rows(columns, rows, PAYMENT_COLUMNS, "payment"):
        invoice_id = row.unique_id("invoice_id", seen)
        customer = row.text("customer")
        due = row.day("due_date")
        amount = row.money("amount")
        payment = row.money("paid_amount")
        if payment > amount:
            raise ValueError(f"Row {row.number}: 'paid_amount' cannot exceed 'amount'.")
        outstanding = amount - payment
        days_late = (as_of - due).days
        status: PaymentStatus = "open"
        if outstanding == 0:
            status = "paid"
        elif days_late == 0:
            status = "due_today"
        elif days_late > 0:
            status = "overdue"
            overdue_count += 1
            overdue += outstanding
            band = aging[min((days_late - 1) // 30, 3)]
            band.invoice_count += 1
            band.outstanding_minor += outstanding

        billed += amount
        paid += payment
        invoices.append(Invoice(
            invoice_id=invoice_id, customer=customer, due_date=due,
            outstanding_minor=outstanding, status=status,
        ))
    invoices.sort(key=lambda invoice: (PAYMENT_PRIORITY[invoice.status], invoice.due_date, invoice.invoice_id.casefold()))
    return PaymentReport(
        as_of=as_of,
        invoice_count=len(invoices),
        billed_minor=billed,
        paid_minor=paid,
        outstanding_minor=billed - paid,
        overdue_minor=overdue,
        overdue_count=overdue_count,
        aging=aging,
        invoices=invoices[:DETAIL_LIMIT],
    )
