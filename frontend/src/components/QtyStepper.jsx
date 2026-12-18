import { Minus, Plus } from 'lucide-react';

export default function QtyStepper({ value, max, onChange, label }) {
  const btn = 'flex h-8 w-8 items-center justify-center rounded-full text-navy transition-colors hover:bg-white disabled:opacity-35';
  return (
    <div className="inline-flex items-center gap-0.5 rounded-full bg-mist p-0.5">
      <button type="button" className={btn} onClick={() => onChange(value - 1)} aria-label={`Remove one ${label}`}>
        <Minus className="h-4 w-4" strokeWidth={2.4} />
      </button>
      <span className="w-6 text-center text-sm font-bold tabular-nums text-navy" aria-live="polite">{value}</span>
      <button type="button" className={btn} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`Add one ${label}`}>
        <Plus className="h-4 w-4" strokeWidth={2.4} />
      </button>
    </div>
  );
}
