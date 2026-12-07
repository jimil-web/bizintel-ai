import { useId } from 'react';
import { ChevronDown } from 'lucide-react';

export default function CurrencyPicker({ value, onChange }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold">File currency</label>
      <div className="relative mt-1">
        <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className="appearance-none rounded-lg border border-line bg-white py-2 pr-9 pl-3 text-sm font-semibold">
          <option value="INR">INR</option>
          <option value="USD">USD</option>
        </select>
        <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2" />
      </div>
    </div>
  );
}
