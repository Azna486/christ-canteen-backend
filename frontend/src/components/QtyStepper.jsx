export default function QtyStepper({ value, max, onChange, label }) {
  const btn = 'h-8 w-8 rounded-md text-lg leading-none hover:bg-blue-100 disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600';
  return (
    <div className="inline-flex items-center rounded-lg border border-blue-200 bg-blue-50 text-blue-900">
      <button type="button" className={btn} onClick={() => onChange(value - 1)} aria-label={`Remove one ${label}`}>−</button>
      <span className="w-6 text-center text-sm font-semibold tabular-nums" aria-live="polite">{value}</span>
      <button type="button" className={btn} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`Add one ${label}`}>+</button>
    </div>
  );
}
