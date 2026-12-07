import { useState } from 'react';
import { CircleAlert, Upload } from 'lucide-react';
import { analyzeSales, previewImport } from './api.js';
import SalesReport from './SalesReport.jsx';
import SaveReportButton from './SaveReportButton.jsx';

const number = new Intl.NumberFormat('en-US');

function PreviewTable({ result, fileName }) {
  const { columns, rows, row_count: rowCount, blank_rows_skipped: blanks, sheet_name: sheet } = result;

  return (
    <section className="panel min-w-0 overflow-hidden" aria-labelledby="preview-heading">
      <div className="border-b border-line p-5 sm:p-6">
        <h2 id="preview-heading" className="text-xl font-bold tracking-tight">Data preview</h2>
        <p className="mt-1 break-words text-sm text-muted">
          {fileName}{sheet && ` · Sheet: ${sheet}`}
        </p>
        <p role="status" className="mt-3 text-sm text-muted">
          Showing {number.format(rows.length)} of {number.format(rowCount)} rows · {number.format(columns.length)} columns
          {blanks > 0 && ` · Blank rows skipped: ${number.format(blanks)}`}
        </p>
      </div>
      <div role="region" aria-label="Spreadsheet preview table" tabIndex={0} className="overflow-x-auto focus-visible:outline-offset-[-3px]">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50">
            <tr>
              {columns.map((column) => (
                <th key={column} scope="col" className="max-w-72 px-5 py-3 break-words font-semibold">{column}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row, index) => (
              <tr key={index}>
                {row.map((value, columnIndex) => (
                  <td key={columns[columnIndex]} className="max-w-72 px-5 py-3 break-words text-muted">
                    {value ?? <span aria-label="Empty cell">—</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function ImportData() {
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null);
  const [report, setReport] = useState(null);
  const [currency, setCurrency] = useState('INR');

  const sourceName = file?.name;

  async function submit(event) {
    event.preventDefault();
    if (!sourceName || pending) return;
    const action = event.nativeEvent.submitter?.value ?? 'preview';
    setError('');
    setPending(action);
    try {
      if (action === 'analyze') {
        setReport(null);
        setReport(await analyzeSales(file));
      } else {
        setResult(await previewImport(file));
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(null);
    }
  }

  function selectFile(event) {
    setFile(event.target.files?.[0] ?? null);
    setResult(null);
    setReport(null);
    setError('');
  }

  return (
    <div className="shell py-9 sm:py-12">
      <h1 className="text-4xl font-bold tracking-[-0.04em]">Import data</h1>
      <p className="mt-2 text-muted">Preview a spreadsheet or create a sales report from your data.</p>
      <div className="mt-6 grid items-start gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <section className="panel p-5 sm:p-6" aria-labelledby="upload-heading">
          <div className="grid size-10 place-items-center rounded-xl bg-blue-50 text-accent">
            <Upload size={20} aria-hidden="true" />
          </div>
          <h2 id="upload-heading" className="mt-4 text-xl font-bold tracking-tight">Choose a spreadsheet</h2>
          <p id="upload-help" className="mt-1 text-sm leading-relaxed text-muted">
            CSV or Excel (.xlsx), up to 2 MB. Put column names in the first row.
          </p>
          <form onSubmit={submit} className="mt-5">
            <label htmlFor="spreadsheet" className="sr-only">Spreadsheet</label>
            <input
              type="file" id="spreadsheet" accept=".csv,.xlsx" required disabled={Boolean(pending)}
              aria-describedby="upload-help" onChange={selectFile}
              className="block w-full min-w-0 rounded-lg border border-line p-1.5 text-sm text-muted file:mr-2 file:cursor-pointer file:rounded-md file:bg-blue-50 file:px-2.5 file:py-2 file:font-semibold file:text-blue-800"
            />
            {error && (
              <p role="alert" className="mt-3 flex gap-2 text-sm text-red-800">
                <CircleAlert size={17} className="shrink-0" aria-hidden="true" />{error}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="submit" value="preview" disabled={!sourceName || Boolean(pending)} className="button border border-line bg-white text-navy hover:bg-blue-50 disabled:cursor-default disabled:opacity-60">
                {pending === 'preview' ? 'Reading file…' : 'Preview file'}
              </button>
              <button type="submit" value="analyze" disabled={!sourceName || Boolean(pending)} aria-describedby="sales-columns" className="button bg-navy text-white hover:bg-blue-900 disabled:cursor-default disabled:opacity-60">
                {pending === 'analyze' ? 'Analyzing…' : 'Analyze sales'}
              </button>
            </div>
          </form>
          <p id="sales-columns" className="mt-3 text-sm leading-relaxed text-muted">
            Sales reports require date, product, channel, units, revenue, and cost.
          </p>
        </section>
        {result ? <PreviewTable result={result} fileName={sourceName} /> : (
          <section className="panel p-5 sm:p-6" aria-labelledby="preview-empty">
            <h2 id="preview-empty" className="text-xl font-bold tracking-tight">Data preview</h2>
            <p className="mt-2 text-sm text-muted">Choose a file and select Preview file to check its columns and rows.</p>
          </section>
        )}
      </div>
      {report && (
        <SalesReport report={report} fileName={sourceName} currency={currency} onCurrencyChange={setCurrency}
          actions={<SaveReportButton key={currency} file={file} kind="sales" currency={currency} />} />
      )}
    </div>
  );
}
