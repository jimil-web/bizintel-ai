from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from pydantic import BaseModel

from .forecast import ForecastUnavailable, RevenueForecast, forecast_revenue
from .sheet_values import report_rows

REQUIRED_COLUMNS = ("date", "product", "channel", "units", "revenue", "cost")


class SalesSummary(BaseModel):
    units: int
    revenue_minor: int
    cost_minor: int
    gross_profit_minor: int
    gross_margin_percent: float | None


class SalesGroup(SalesSummary):
    label: str


class SalesReport(SalesSummary):
    row_count: int
    first_date: date
    last_date: date
    months: list[SalesGroup]
    products: list[SalesGroup]
    channels: list[SalesGroup]
    forecast: RevenueForecast | ForecastUnavailable


@dataclass
class Totals:
    units: int = 0
    revenue: int = 0
    cost: int = 0

    def add(self, units: int, revenue: int, cost: int) -> None:
        self.units += units
        self.revenue += revenue
        self.cost += cost

    def summary(self) -> SalesSummary:
        profit = self.revenue - self.cost
        margin = None
        if self.revenue:
            result = (Decimal(profit) * 100 / self.revenue).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
            margin = float(result) if result else 0.0
        return SalesSummary(
            units=self.units,
            revenue_minor=self.revenue,
            cost_minor=self.cost,
            gross_profit_minor=profit,
            gross_margin_percent=margin,
        )


def sales_groups(groups: dict[str, Totals], *, chronological: bool = False) -> list[SalesGroup]:
    labels = sorted(groups) if chronological else sorted(
        groups, key=lambda label: (-groups[label].revenue, label.casefold(), label)
    )
    return [SalesGroup(label=label, **groups[label].summary().model_dump()) for label in labels]


def build_sales_report(
    columns: list[str], rows: list[tuple[int, list[str | None]]]
) -> SalesReport:
    totals = Totals()
    months: dict[str, Totals] = defaultdict(Totals)
    products: dict[str, Totals] = defaultdict(Totals)
    channels: dict[str, Totals] = defaultdict(Totals)
    dates = []
    for row in report_rows(columns, rows, REQUIRED_COLUMNS, "sales"):
        sale_date = row.day("date")
        product = row.text("product")
        channel = row.text("channel")
        units = row.whole_number("units")
        revenue = row.money("revenue")
        cost = row.money("cost")
        dates.append(sale_date)
        for group in (totals, months[sale_date.isoformat()[:7]], products[product], channels[channel]):
            group.add(units, revenue, cost)

    return SalesReport(
        **totals.summary().model_dump(),
        row_count=len(rows),
        first_date=min(dates),
        last_date=max(dates),
        months=sales_groups(months, chronological=True),
        products=sales_groups(products),
        channels=sales_groups(channels),
        forecast=forecast_revenue({month: group.revenue for month, group in months.items()}),
    )
