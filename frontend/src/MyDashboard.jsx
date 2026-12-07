import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fetchSavedReports } from './api.js';
import { dashboardLink, readDashboardReport, rememberDashboardReport } from './dashboardLinks.js';
import SavedReportPanel from './SavedReportPanel.jsx';

const kinds = { sales: 'Sales', inventory: 'Inventory', payments: 'Payments' };

export default function MyDashboard({ requested, accountId }) {
  const navigate = useNavigate();
  const remembered = readDashboardReport(accountId);
  const onReportLoaded = useCallback((id) => rememberDashboardReport(id, accountId), [accountId]);
  const [reports, setReports] = useState(null);
  const [error, setError] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchSavedReports(null, { signal: controller.signal })
      .then((page) => {
        if (!controller.signal.aborted) {
          setHasOlder(Boolean(page.next_before_id));
          setReports(page.items);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, []);

  const rememberedExists = !reports || hasOlder || reports.some((report) => String(report.id) === remembered);
  const id = requested || (rememberedExists ? remembered : '') || String(reports?.[0]?.id ?? '');
  const selectedInList = reports?.some((report) => String(report.id) === id);

  return (
    <section aria-labelledby="my-dashboard-heading">
      <h1 id="my-dashboard-heading" className="text-4xl font-bold tracking-[-0.04em]">My dashboard</h1>
      <p className="mt-2 text-muted">View sales, inventory, or payment data from a report saved in your workspace.</p>
      {reports && (reports.length > 0 || id) && (
        <div className="panel mt-5 flex flex-wrap items-end gap-x-5 gap-y-3 p-4">
          <div className="w-full min-w-0 sm:max-w-md">
            <label htmlFor="dashboard-report" className="block text-sm font-semibold">Report to display</label>
            <select id="dashboard-report" value={id} onChange={(event) => navigate(dashboardLink(event.target.value))}
              className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm">
              {id && !selectedInList && <option value={id}>Saved report #{id}</option>}
              {reports.map((report) => (
                <option key={report.id} value={report.id}>{kinds[report.kind]} · {report.title}</option>
              ))}
            </select>
          </div>
          <Link to="/reports" className="rounded pb-2 text-sm font-semibold text-accent underline underline-offset-4">Browse all saved reports</Link>
        </div>
      )}
      {id && <SavedReportPanel key={id} id={id} onLoaded={onReportLoaded} focusReport={false} />}
      {!id && !reports && !error && <p role="status" className="panel mt-5 p-5 text-muted">Loading your reports…</p>}
      {error && (
        <p role="alert" className="panel mt-5 p-5 text-red-800">
          Could not load the report list. <Link to="/reports" className="font-semibold underline">Open saved reports</Link>
        </p>
      )}
      {reports?.length === 0 && !id && (
        <div className="panel mt-5 p-5">
          <p>Analyze a spreadsheet and save the report to see its metrics here.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Link to="/import" className="button bg-navy text-white hover:bg-blue-900">Import sales data</Link>
            <Link to="/operations" className="button border border-line bg-white text-navy hover:bg-blue-50">Open operations</Link>
          </div>
        </div>
      )}
    </section>
  );
}
