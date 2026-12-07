from app.forecast import ForecastUnavailable, RevenueForecast, forecast_revenue


def test_forecast_learns_a_linear_trend_and_fits_again_on_all_months():
    forecast = forecast_revenue({
        f"2026-{month:02d}": month * 100 for month in range(1, 9)
    })
    assert isinstance(forecast, RevenueForecast)
    assert forecast.model == "linear_trend"
    assert forecast.history_months == 8
    assert forecast.trend_mae_minor == 0
    assert forecast.baseline_mae_minor == 200
    assert [(point.month, point.revenue_minor) for point in forecast.months] == [
        ("2026-09", 900), ("2026-10", 1000), ("2026-11", 1100),
    ]


def test_repeat_last_month_wins_when_the_trend_fails_the_backtest():
    forecast = forecast_revenue(dict(zip(
        [f"2026-{month:02d}" for month in range(1, 7)],
        [100, 200, 300, 300, 300, 300],
        strict=True,
    )))
    assert isinstance(forecast, RevenueForecast)
    assert forecast.model == "last_month"
    assert forecast.trend_mae_minor == 200
    assert forecast.baseline_mae_minor == 0
    assert [point.revenue_minor for point in forecast.months] == [300, 300, 300]


def test_a_gap_in_recent_months_is_not_counted_as_zero_sales():
    forecast = forecast_revenue({
        f"2026-{month:02d}": 100 for month in (1, 2, 3, 5, 6, 7, 8, 9)
    })
    assert isinstance(forecast, ForecastUnavailable)
    assert forecast.reason == "insufficient_history"
    assert forecast.history_months == 5


def test_forecast_crosses_year_boundaries_and_caps_declines_at_zero():
    forecast = forecast_revenue({
        f"2026-{month:02d}": (13 - month) * 100 for month in range(7, 13)
    })
    assert isinstance(forecast, RevenueForecast)
    assert [(point.month, point.revenue_minor) for point in forecast.months] == [
        ("2027-01", 0), ("2027-02", 0), ("2027-03", 0),
    ]
