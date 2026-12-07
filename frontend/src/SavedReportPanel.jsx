import { useEffect, useState } from 'react';
import { fetchSavedReport } from './api.js';
import CurrencyPicker from './CurrencyPicker.jsx';
import { reportId } from './dashboardLinks.js';
import { InventoryResults, PaymentResults } from './OperationsResults.jsx';
import SalesReport from './SalesReport.jsx';
import { moneyFormatter } from './reportFormat.js';

const operations = {
  inventory: { name: 'Inventory report', Results: InventoryResults },
  payments: { name: 'Payments report', Results: PaymentResults },
};

function ReportContent({ saved, actions, focusReport }) {
  const [currency, setCurrency] = useState(saved.currency);

  if (saved.kind === 'sales') {
    return <SalesReport report={saved.report} fileName={saved.title} currency={currency}
      onCurrencyChange={setCurrency} actions={actions} autoFocus={focusReport} />;
  }

  const { name, Results } = operations[saved.kind];
  return (
    <section aria-labelledby="saved-operations" className="mt-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="saved-operations" className="text-2xl font-bold">{name}</h2>
          <p className="mt-1 text-sm break-words text-muted">{saved.title}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <CurrencyPicker value={currency} onChange={setCurrency} />
          {actions}
        </div>
      </div>
      <Results data={saved.report} money={moneyFormatter(currency)} />
    </section>
  );
}

export default function SavedReportPanel({ id, onLoaded, actions, focusReport = true }) {
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');
  const validId = reportId(id);

  useEffect(() => {
    if (!validId) return undefined;
    const controller = new AbortController();
    fetchSavedReport(validId, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) {
          onLoaded?.(value.id);
          setSaved(value);
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [validId, onLoaded]);

  if (!validId || error) {
    return <p role="alert" className="panel mt-5 p-5 text-red-800">{error || 'This saved report could not be found.'}</p>;
  }
  if (!saved) {
    return <p role="status" className="panel mt-5 p-5 text-muted">Loading saved report…</p>;
  }
  return <ReportContent key={saved.id} saved={saved} actions={actions} focusReport={focusReport} />;
}
