import { formatDate, number } from './reportFormat.js';

const statuses = {
  out_of_stock: ['Out of stock', 'bg-red-50 text-red-800'],
  low_stock: ['Low stock', 'bg-amber-50 text-amber-900'],
  in_stock: ['In stock', 'bg-emerald-50 text-emerald-900'],
  overdue: ['Overdue', 'bg-red-50 text-red-800'],
  due_today: ['Due today', 'bg-amber-50 text-amber-900'],
  open: ['Open', 'bg-blue-50 text-blue-800'],
  paid: ['Paid', 'bg-emerald-50 text-emerald-900'],
};

function Status({ value }) {
  const [label, color] = statuses[value];
  return <span className={`inline-block rounded-md px-2 py-1 text-xs font-semibold whitespace-nowrap ${color}`}>{label}</span>;
}

function ReportMetrics({ metrics }) {
  return (
    <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {metrics.map(([label, value]) => (
        <div key={label} className="panel min-w-0 p-3 sm:p-4">
          <dt className="text-sm font-semibold text-muted">{label}</dt>
          <dd className="mt-2 text-lg leading-tight font-bold break-words tracking-tight">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ReportTable({ title, note, columns, rows }) {
  return (
    <section className="panel mt-4 p-4 sm:p-5" aria-label={title}>
      <h3 className="text-lg font-bold">{title}</h3>
      {note && <p className="mt-1 text-sm text-muted">{note}</p>}
      <div role="region" aria-label={`${title} table`} tabIndex={0} className="mt-2 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              {columns.map((column) => <th key={column} scope="col" className="py-2 pr-4 whitespace-nowrap">{column}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(([id, ...cells]) => (
              <tr key={id}>
                <th scope="row" className="max-w-40 py-2 pr-4 font-medium break-words">{id}</th>
                {cells.map((cell, index) => (
                  <td key={columns[index + 1]} className="max-w-48 py-2 pr-4 break-words text-muted">{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function InventoryResults({ data, money }) {
  return (
    <>
      <ReportMetrics metrics={[
        ['Stock value', money(data.stock_value_minor)],
        ['Units on hand', number.format(data.units_on_hand)],
        ['Low stock', number.format(data.low_stock_count)],
        ['Out of stock', number.format(data.out_of_stock_count)],
      ]} />
      <ReportTable
        title="Stock by SKU"
        note={`Showing ${data.items.length} of ${number.format(data.sku_count)} SKUs. Out-of-stock and low-stock items appear first.`}
        columns={['SKU', 'Product', 'On hand', 'Reorder point', 'Status']}
        rows={data.items.map((item) => [
          item.sku, item.product, number.format(item.on_hand), number.format(item.reorder_point),
          <Status value={item.status} />,
        ])}
      />
    </>
  );
}

export function PaymentResults({ data, money }) {
  return (
    <>
      <ReportMetrics metrics={[
        ['Outstanding', money(data.outstanding_minor)],
        ['Overdue balance', money(data.overdue_minor)],
        ['Payments received', money(data.paid_minor)],
        ['Overdue invoices', number.format(data.overdue_count)],
      ]} />
      <p className="mt-2 text-sm text-muted">Total billed {money(data.billed_minor)} · Reviewed as of {formatDate(data.as_of)}</p>
      <ReportTable
        title="Overdue balances by age"
        columns={['Days past due', 'Invoices', 'Unpaid balance']}
        rows={data.aging.map((band) => [
          band.label, number.format(band.invoice_count), money(band.outstanding_minor),
        ])}
      />
      <ReportTable
        title="Invoice balances"
        note={`Showing ${data.invoices.length} of ${number.format(data.invoice_count)} invoices. Overdue invoices appear first.`}
        columns={['Invoice', 'Customer', 'Due date', 'Unpaid balance', 'Status']}
        rows={data.invoices.map((invoice) => [
          invoice.invoice_id, invoice.customer, formatDate(invoice.due_date),
          money(invoice.outstanding_minor), <Status value={invoice.status} />,
        ])}
      />
    </>
  );
}
