import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { fetchSavedReports } from './api.js';
import { dashboardLink, reportId } from './dashboardLinks.js';
import SavedReportPanel from './SavedReportPanel.jsx';

const names = {
  sales: 'Sales',
  inventory: 'Inventory',
  payments: 'Payments',
};
const savedTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

function HistoryList({ before }) {
  const [page, setPage] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchSavedReports(before, { signal: controller.signal })
      .then(setPage)
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [before, attempt]);

  return (
    <>
      <h1 className="text-4xl font-bold tracking-[-0.04em]">Saved reports</h1>
      <p className="mt-2 text-muted">Reopen sales, inventory, and payment reports saved in your workspace.</p>
      {error ? (
        <div className="panel mt-5 p-5">
          <p role="alert">Could not load saved reports.</p>
          <button type="button" onClick={() => {
            setError(false);
            setAttempt(attempt + 1);
          }} className="button mt-3 bg-navy text-white hover:bg-blue-900">Try again</button>
        </div>
      ) : !page ? (
        <p role="status" className="panel mt-5 p-5 text-muted">Loading saved reports…</p>
      ) : page.items.length ? (
        <ul className="panel mt-5 divide-y divide-line">
          {page.items.map((report) => (
            <li key={report.id}>
              <Link to={`/reports/${report.id}`} className="grid gap-1 rounded-lg p-4 hover:bg-blue-50 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-3">
                <div className="min-w-0">
                  <span className="block font-bold break-words">{report.title}</span>
                  <span className="text-sm text-muted">{names[report.kind]} · {report.currency}</span>
                </div>
                <time dateTime={report.saved_at} className="text-sm text-muted">{savedTime.format(new Date(report.saved_at))}</time>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="panel mt-5 p-5 text-muted">
          {before ? 'No older reports on this page.' : 'No saved reports yet. Analyze a file and select Save report to add it here.'}
        </p>
      )}
      {page && (before || page.next_before_id) && (
        <nav aria-label="Saved report pages" className="mt-4 flex flex-wrap gap-3">
          {before && <Link to="/reports" className="button border border-line bg-white text-navy hover:bg-blue-50">Newest reports</Link>}
          {page.next_before_id && (
            <Link to={`/reports?before=${page.next_before_id}`} className="button border border-line bg-white text-navy hover:bg-blue-50">
              Older reports
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

function HistoryDetail({ id }) {
  return (
    <>
      <h1 className="text-3xl font-bold tracking-[-0.04em]">Saved report</h1>
      <Link to="/reports" className="mt-2 inline-block rounded text-sm font-semibold text-accent underline underline-offset-4">Back to saved reports</Link>
      <SavedReportPanel id={id} actions={
        <Link to={dashboardLink(id)} className="button bg-navy text-white hover:bg-blue-900">Show on my dashboard</Link>
      } />
    </>
  );
}

export default function SavedReports() {
  const { id } = useParams();
  const [query] = useSearchParams();
  const cursor = reportId(query.get('before'));

  return (
    <div className="shell py-9 sm:py-12">
      {id ? <HistoryDetail key={id} id={id} /> : <HistoryList key={cursor} before={cursor} />}
    </div>
  );
}
