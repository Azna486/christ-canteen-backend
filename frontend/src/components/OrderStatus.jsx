const STYLES = {
  PENDING_PAYMENT: ['Awaiting payment', 'bg-amber-50 text-amber-800 ring-amber-200'],
  CONFIRMED: ['Paid', 'bg-mist text-navy ring-sky/30'],
  PREPARING: ['Preparing', 'bg-mist text-navy ring-sky/30'],
  READY: ['Ready to collect', 'bg-emerald-50 text-emerald-800 ring-emerald-200'],
  COLLECTED: ['Collected', 'bg-paper text-muted ring-line'],
  CANCELLED: ['Cancelled', 'bg-paper text-muted ring-line'],
  EXPIRED: ['Payment expired', 'bg-paper text-muted ring-line'],
  UNCOLLECTED: ['Not collected', 'bg-red-50 text-red-700 ring-red-200']
};

export const FINAL = ['COLLECTED', 'CANCELLED', 'EXPIRED', 'UNCOLLECTED'];

export default function OrderStatus({ status }) {
  const [label, cls] = STYLES[status] || [status, 'bg-paper text-muted ring-line'];
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${cls}`}>{label}</span>;
}
