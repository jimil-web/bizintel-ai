import { Boxes, ChartNoAxesColumnIncreasing, FileSpreadsheet, ReceiptText } from 'lucide-react';
import { Link } from 'react-router-dom';

const features = [
  { icon: ChartNoAxesColumnIncreasing, title: 'Sales and profitability', text: 'Track revenue, gross margin, and units sold by product and channel.' },
  { icon: Boxes, title: 'Inventory visibility', text: 'See stock value and find items at or below their reorder point.' },
  { icon: ReceiptText, title: 'Payment tracking', text: 'Review open invoices, outstanding balances, and how long payments have been overdue.' },
];

export default function Landing({ signedIn }) {
  return (
    <>
      <section className="hero text-white">
        <div className="shell grid items-center gap-10 py-14 sm:py-20 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16 lg:py-24">
          <div>
            <p className="mb-5 text-sm font-semibold text-blue-200">Business analytics</p>
            <h1 className="max-w-xl text-[clamp(2.75rem,6vw,4.5rem)] leading-[1.03] font-bold tracking-[-0.055em]">
              See where your business stands.
            </h1>
            <p className="mt-6 max-w-[39ch] text-lg leading-relaxed text-slate-300">
              Turn CSV and Excel files into sales, inventory, and payment reports you can return to from one workspace.
            </p>
            <Link className="button mt-8 bg-white text-navy hover:bg-blue-100" to={signedIn ? '/dashboard' : '/signup'}>{signedIn ? 'Open workspace' : 'Create account'}</Link>
          </div>
          <div className="rounded-2xl border border-white/20 bg-white/5 p-5 sm:p-7">
            <h2 className="text-xl font-bold">From spreadsheet to dashboard</h2>
            <ol className="mt-4 divide-y divide-white/15">
              {[
                [FileSpreadsheet, 'Upload your data', 'Choose a CSV or Excel file.'],
                [ChartNoAxesColumnIncreasing, 'Review the numbers', 'Check totals, trends, and breakdowns.'],
                [Boxes, 'Save to your workspace', 'Reopen the reports that matter to you.'],
              ].map(([Icon, heading, text]) => (
                <li key={heading} className="flex items-center gap-3 py-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/10 text-blue-100"><Icon size={18} aria-hidden="true" /></span>
                  <div>
                    <p className="font-semibold">{heading}</p>
                    <p className="text-sm text-slate-300">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
      <section aria-labelledby="reports-heading" className="shell py-12 sm:py-16">
        <h2 id="reports-heading" className="text-3xl font-bold tracking-tight">Reports you can create</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {features.map(({ icon: Icon, title, text }) => (
            <article key={title} className="rounded-2xl border border-line bg-white p-6">
              <span className="grid size-10 place-items-center rounded-xl bg-blue-50 text-accent">
                <Icon size={20} aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-lg font-bold tracking-tight">{title}</h3>
              <p className="mt-1.5 leading-relaxed text-muted">{text}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
