import { useEffect, useRef, useState } from 'react';
import { CircleAlert, Package, ReceiptText } from 'lucide-react';
import { analyzeInventory, analyzePayments } from './api.js';
import CurrencyPicker from './CurrencyPicker.jsx';
import { InventoryResults, PaymentResults } from './OperationsResults.jsx';
import SaveReportButton from './SaveReportButton.jsx';
import { moneyFormatter } from './reportFormat.js';

const reportTypes = {
  inventory: {
    name: 'Inventory',
    icon: Package,
    columns: 'sku, product, on_hand, reorder_point, unit_cost',
    action: 'Analyze inventory',
  },
  payments: {
    name: 'Payments',
    icon: ReceiptText,
    columns: 'invoice_id, customer, due_date, amount, paid_amount',
    action: 'Analyze invoices',
  },
};

function today() {
  const date = new Date();
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-');
}

function OperationsReport({ type }) {
  const configuration = reportTypes[type];
  const [file, setFile] = useState(null);
  const [asOf, setAsOf] = useState(today);
  const [currency, setCurrency] = useState('INR');
  const [report, setReport] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef(null);

  useEffect(() => {
    if (report) heading.current?.focus();
  }, [report]);

  async function submit(event) {
    event.preventDefault();
    if (!file || pending) return;
    setError('');
    setReport(null);
    setPending(true);
    try {
      setReport(type === 'inventory' ? await analyzeInventory(file) : await analyzePayments(file, asOf));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  const Result = type === 'inventory' ? InventoryResults : PaymentResults;

  return (
    <div className="mt-5 grid items-start gap-4 lg:grid-cols-[19.5rem_minmax(0,1fr)]">
      <section aria-labelledby="operations-upload" className="panel p-5">
        <div className="grid size-10 place-items-center rounded-xl bg-blue-50 text-accent">
          <configuration.icon size={20} aria-hidden="true" />
        </div>
        <h2 id="operations-upload" className="mt-4 text-xl font-bold">{configuration.name} spreadsheet</h2>
        <p id="operations-file-help" className="mt-1 text-sm leading-relaxed text-muted">
          CSV or Excel (.xlsx), up to 2 MB. Use these headers in the first row.
        </p>
        <p className="mt-2 text-sm break-words text-muted">{configuration.columns}</p>
        <form className="mt-5" onSubmit={submit}>
          <label htmlFor="operations-file" className="block text-sm font-semibold">File</label>
          <input
            type="file" id="operations-file" accept=".csv,.xlsx" required disabled={pending}
            aria-describedby="operations-file-help" onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setReport(null);
              setError('');
            }}
            className="mt-1 block w-full min-w-0 rounded-lg border border-line p-1.5 text-sm text-muted file:mr-2 file:cursor-pointer file:rounded-md file:bg-blue-50 file:px-2.5 file:py-2 file:font-semibold file:text-blue-800"
          />
          {type === 'payments' && (
            <div className="mt-4">
              <label htmlFor="operations-date" className="block text-sm font-semibold">As-of date</label>
              <input id="operations-date" type="date" required value={asOf} disabled={pending}
                min="0001-01-01" max="9999-12-31" aria-describedby="operations-date-help"
                onChange={(event) => {
                  setAsOf(event.target.value);
                  setReport(null);
                  setError('');
                }}
                className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm" />
              <p id="operations-date-help" className="mt-1 text-sm text-muted">
                Use payment amounts recorded through this date.
              </p>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-3 flex gap-2 text-sm text-red-800">
              <CircleAlert size={17} className="shrink-0" aria-hidden="true" />{error}
            </p>
          )}
          <button type="submit" disabled={!file || pending} className="button mt-4 bg-navy text-white hover:bg-blue-900 disabled:cursor-default disabled:opacity-60">
            {pending ? 'Analyzing…' : configuration.action}
          </button>
        </form>
      </section>
      {report && (
        <section aria-labelledby="operations-results" className="min-w-0">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 ref={heading} tabIndex={-1} id="operations-results" className="text-2xl font-bold tracking-tight">{configuration.name} report</h2>
              <p className="mt-1 text-sm break-words text-muted">{file.name}</p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <CurrencyPicker value={currency} onChange={setCurrency} />
              <SaveReportButton key={currency} file={file} kind={type} currency={currency} asOf={asOf} />
            </div>
          </div>
          <Result data={report} money={moneyFormatter(currency)} />
        </section>
      )}
    </div>
  );
}

export default function Operations() {
  const [type, setType] = useState('inventory');

  return (
    <div className="shell py-9 sm:py-12">
      <h1 className="text-4xl font-bold tracking-[-0.04em]">Operations</h1>
      <p className="mt-2 text-muted">Review stock levels, outstanding balances, and overdue invoices.</p>
      <fieldset className="mt-5 flex flex-wrap gap-2">
        <legend className="sr-only">Report type</legend>
        {Object.entries(reportTypes).map(([value, configuration]) => (
          <label key={value} className="cursor-pointer">
            <input type="radio" name="report" value={value} checked={type === value} onChange={() => setType(value)} className="peer sr-only" />
            <span className="block rounded-lg border border-line bg-white px-4 py-2 text-sm font-semibold peer-checked:border-navy peer-checked:bg-navy peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
              {configuration.name}
            </span>
          </label>
        ))}
      </fieldset>
      <OperationsReport key={type} type={type} />
    </div>
  );
}
