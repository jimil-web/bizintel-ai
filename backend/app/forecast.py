from statistics import linear_regression, mean
from typing import Literal

from pydantic import BaseModel

MIN_HISTORY_MONTHS = 6
MAX_HISTORY_MONTHS = 24
FORECAST_MONTHS = 3


class ForecastUnavailable(BaseModel):
    status: Literal["unavailable"] = "unavailable"
    reason: Literal["insufficient_history", "date_range"]
    history_months: int


class ForecastPoint(BaseModel):
    month: str
    revenue_minor: int


class RevenueForecast(BaseModel):
    status: Literal["ready"] = "ready"
    model: Literal["linear_trend", "last_month"]
    history_months: int
    history_start: str
    history_end: str
    test_months: int
    trend_mae_minor: int
    baseline_mae_minor: int
    months: list[ForecastPoint]


def month_index(month: str) -> int:
    return int(month[:4]) * 12 + int(month[5:]) - 1


def month_label(index: int) -> str:
    year, month = divmod(index, 12)
    return f"{year:04d}-{month + 1:02d}"


def linear_forecast(history: list[int]) -> list[int]:
    slope, intercept = linear_regression(range(len(history)), history)
    return [
        max(0, round(intercept + slope * index))
        for index in range(len(history), len(history) + FORECAST_MONTHS)
    ]


def mean_absolute_error(predicted: list[int], actual: list[int]) -> float:
    return mean(abs(estimate - observed) for estimate, observed in zip(predicted, actual, strict=True))


def forecast_revenue(monthly_revenue: dict[str, int]) -> RevenueForecast | ForecastUnavailable:
    observations = sorted((month_index(month), amount) for month, amount in monthly_revenue.items())
    newest_month = observations[-1][0]
    history = []
    for index, amount in reversed(observations[-MAX_HISTORY_MONTHS:]):
        if index != newest_month - len(history):
            break
        history.append(amount)
    history.reverse()

    if len(history) < MIN_HISTORY_MONTHS:
        return ForecastUnavailable(reason="insufficient_history", history_months=len(history))
    if newest_month + FORECAST_MONTHS > month_index("9999-12"):
        return ForecastUnavailable(reason="date_range", history_months=len(history))

    training = history[:-FORECAST_MONTHS]
    held_out = history[-FORECAST_MONTHS:]
    trend_error = mean_absolute_error(linear_forecast(training), held_out)
    baseline_error = mean_absolute_error([training[-1]] * FORECAST_MONTHS, held_out)

    if trend_error < baseline_error:
        model = "linear_trend"
        predictions = linear_forecast(history)
    else:
        model = "last_month"
        predictions = [history[-1]] * FORECAST_MONTHS

    return RevenueForecast(
        model=model,
        history_months=len(history),
        history_start=month_label(newest_month - len(history) + 1),
        history_end=month_label(newest_month),
        test_months=FORECAST_MONTHS,
        trend_mae_minor=round(trend_error),
        baseline_mae_minor=round(baseline_error),
        months=[
            ForecastPoint(month=month_label(newest_month + offset), revenue_minor=amount)
            for offset, amount in enumerate(predictions, start=1)
        ],
    )
