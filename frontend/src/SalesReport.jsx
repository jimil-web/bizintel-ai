import { useEffect, useRef } from 'react';
import CurrencyPicker from './CurrencyPicker.jsx';
import { formatDate, moneyFormatter, number } from './reportFormat.js';

const monthFormat = new Intl.DateTimeFormat('en-IN', {
  month: 'short', year: 'numeric', timeZone: 'UTC',
});
function Metric({ label, children }) {
  return (
    <div className="panel min-w-0 p-4 sm:p-5">
      <dt className="text-sm font-semibold text-muted">{label}</dt>
      <dd className="mt-2 text-[clamp(1.15rem,2.5vw,1.7rem)] leading-tight font-bold break-words tracking-tight">{children}</dd>
    </div>
  );
}

function MonthlyRevenue({ months, money }) {
  const recent = months.slice(-12);
  const maximum = Math.max(1, ...recent.map((month) => month.revenue_minor));

  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="monthly-heading">
      <h3 id="monthly-heading" className="text-lg font-bold">Monthly revenue</h3>
      {months.length > recent.length && <p className="mt-1 text-sm text-muted">Latest 12 months with sales records.</p>}
      <ul className="mt-4 space-y-3">
        {recent.map((month) => (
          <li key={month.label} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 text-sm sm:grid-cols-[5.5rem_minmax(0,1fr)_auto]">
            <span className="font-medium">{monthFormat.format(new Date(`${month.label}-01T00:00:00Z`))}</span>
            <div aria-hidden="true" className="col-span-2 row-start-2 h-2 overflow-hidden rounded-full bg-blue-50 sm:col-span-1 sm:col-start-2 sm:row-start-1">
              <div className="h-full rounded-full bg-accent" style={{ width: `${100 * month.revenue_minor / maximum}%` }} />
            </div>
            <span className="justify-self-end text-muted">{money(month.revenue_minor)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Forecast({ forecast, money }) {
  const formatMonth = (month) => monthFormat.format(new Date(`${month}-01T00:00:00Z`));

  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="forecast-heading">
      <h3 id="forecast-heading" className="text-lg font-bold">Revenue forecast</h3>
      {forecast.status === 'unavailable' ? (
        <div className="mt-2 text-sm leading-relaxed text-muted">
          <p>{forecast.reason === 'date_range'
            ? 'The next three months fall outside the supported date range.'
            : `A forecast needs at least six consecutive months of data. This file has ${forecast.history_months} in its most recent stretch.`}</p>
        </div>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted">
            Next three months from the end of the file · {formatMonth(forecast.history_start)} to {formatMonth(forecast.history_end)} used
          </p>
          <dl className="mt-4 grid gap-2 sm:grid-cols-3">
            {forecast.months.map((month) => (
              <div key={month.month} className="min-w-0 rounded-xl border border-blue-100 bg-blue-50 p-4">
                <dt className="text-sm font-medium text-muted">{formatMonth(month.month)}</dt>
                <dd className="mt-1 text-xl font-bold break-words tracking-tight">{money(month.revenue_minor)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm text-muted">Use complete monthly records. These estimates use past revenue alone.</p>
          <details className="mt-4 border-t border-line pt-3 text-sm">
            <summary className="w-fit cursor-pointer rounded font-semibold text-accent">How the forecast was tested</summary>
            <p className="mt-2 text-muted">
              BizIntel set aside the last {forecast.test_months} months, predicted them using the earlier months, and measured the average amount each prediction missed by.
            </p>
            <ul className="mt-2 space-y-1 text-muted">
              <li>Linear trend average error · {money(forecast.trend_mae_minor)}</li>
              <li>Repeat last month average error · {money(forecast.baseline_mae_minor)}</li>
            </ul>
            <p className="mt-2 text-muted">
              Method used · {forecast.model === 'linear_trend' ? 'Linear trend' : 'Repeat last month'}.
            </p>
          </details>
        </>
      )}
    </section>
  );
}

function SalesBreakdown({ heading, id, groups, money }) {
  const rows = groups.slice(0, 5);
  return (
    <section className="panel min-w-0 p-5 sm:p-6" aria-labelledby={id}>
      <h3 id={id} className="text-lg font-bold">{heading}</h3>
      {groups.length > rows.length && <p className="mt-1 text-sm text-muted">Top five by revenue.</p>}
      <div role="region" aria-label={heading} tabIndex={0} className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              <th scope="col" className="py-2 pr-3">Name</th>
              <th scope="col" className="px-2 py-2 text-right">Revenue</th>
              <th scope="col" className="py-2 pl-2 text-right whitespace-nowrap">Gross profit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="max-w-40 py-2.5 pr-3 font-medium break-words">{row.label}</th>
                <td className="px-2 py-2.5 text-right whitespace-nowrap text-muted">{money(row.revenue_minor)}</td>
                <td className="py-2.5 pl-2 text-right whitespace-nowrap text-muted">{money(row.gross_profit_minor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function SalesReport({ report, fileName, currency, onCurrencyChange, actions, autoFocus = true }) {
  const heading = useRef(null);
  useEffect(() => {
    if (autoFocus) heading.current?.focus();
  }, [report, autoFocus]);

  const money = moneyFormatter(currency);

  return (
    <section className="mt-8" aria-labelledby="sales-report-heading">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 ref={heading} tabIndex={-1} id="sales-report-heading" className="text-3xl font-bold tracking-tight">Sales report</h2>
          <p className="mt-1 text-sm break-words text-muted">
            {fileName} · {number.format(report.row_count)} sales rows · {formatDate(report.first_date)} to {formatDate(report.last_date)}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <CurrencyPicker value={currency} onChange={onCurrencyChange} />
          {actions}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label="Total revenue">{money(report.revenue_minor)}</Metric>
        <Metric label="Gross profit">{money(report.gross_profit_minor)}</Metric>
        <Metric label="Gross margin">{report.gross_margin_percent === null ? '—' : `${report.gross_margin_percent}%`}</Metric>
        <Metric label="Units sold">{number.format(report.units)}</Metric>
      </dl>
      <p className="mt-2 text-sm text-muted">
        Total cost {money(report.cost_minor)}. Gross profit is revenue minus cost.
        {report.gross_margin_percent === null && ' Gross margin is unavailable because revenue is zero.'}
      </p>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2"><MonthlyRevenue months={report.months} money={money} /></div>
        <div className="md:col-span-2"><Forecast forecast={report.forecast} money={money} /></div>
        <SalesBreakdown heading="Sales by product" id="products-heading" groups={report.products} money={money} />
        <SalesBreakdown heading="Sales by channel" id="channels-heading" groups={report.channels} money={money} />
      </div>
    </section>
  );
}
