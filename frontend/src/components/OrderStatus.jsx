const STYLES = {
  PENDING_PAYMENT: ['Awaiting payment', 'bg-amber-100 text-amber-800'],
  CONFIRMED: ['Confirmed', 'bg-blue-100 text-blue-800'],
  PREPARING: ['Preparing', 'bg-violet-100 text-violet-800'],
  READY: ['Ready to collect', 'bg-green-100 text-green-800'],
  COLLECTED: ['Collected', 'bg-stone-200 text-stone-700'],
  CANCELLED: ['Cancelled', 'bg-stone-200 text-stone-700'],
  EXPIRED: ['Payment expired', 'bg-stone-200 text-stone-700'],
  UNCOLLECTED: ['Not collected', 'bg-red-100 text-red-800']
};

export const FINAL = ['COLLECTED', 'CANCELLED', 'EXPIRED', 'UNCOLLECTED'];

export default function OrderStatus({ status }) {
  const [label, cls] = STYLES[status] || [status, 'bg-stone-200 text-stone-700'];
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>{label}</span>;
}
