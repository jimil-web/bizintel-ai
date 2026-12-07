import { useState } from 'react';
import { Bookmark } from 'lucide-react';
import { Link } from 'react-router-dom';
import { saveReport } from './api.js';
import { dashboardLink } from './dashboardLinks.js';

export default function SaveReportButton({ file, kind, currency, asOf }) {
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');

  async function save() {
    if (pending || saved) return;
    setPending(true);
    setError('');
    try {
      setSaved(await saveReport(file, { kind, currency, asOf }));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      {saved ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className="sr-only">Report saved.</p>
          <Link to={dashboardLink(saved.id)} className="button bg-navy text-white hover:bg-blue-900">Show on my dashboard</Link>
          <Link to={`/reports/${saved.id}`} className="button border border-line bg-white text-navy hover:bg-blue-50">View saved report</Link>
        </div>
      ) : (
        <button type="button" disabled={pending} onClick={save} className="button gap-2 bg-navy text-white hover:bg-blue-900 disabled:cursor-default disabled:opacity-60">
          <Bookmark size={16} aria-hidden="true" />{pending ? 'Saving…' : 'Save report'}
        </button>
      )}
      {error && <p role="alert" className="mt-2 max-w-xs text-sm text-red-800">{error}</p>}
    </div>
  );
}
