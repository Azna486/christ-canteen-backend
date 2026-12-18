import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Bell, CheckCircle2, Clock, UtensilsCrossed, Wallet, XCircle } from 'lucide-react';
import { api } from '../api.js';
import { Empty, ErrorBox, Loading } from '../components/Status.jsx';

const ICON = {
  ORDER_CONFIRMED: [CheckCircle2, 'text-navy bg-mist'],
  ORDER_READY: [UtensilsCrossed, 'text-emerald-700 bg-emerald-50'],
  CLOSING_REMINDER: [Clock, 'text-amber-700 bg-amber-50'],
  ORDER_CANCELLED: [XCircle, 'text-muted bg-paper'],
  ORDER_UNCOLLECTED: [AlertTriangle, 'text-red-700 bg-red-50'],
  REFUND_UPDATE: [Wallet, 'text-navy bg-mist']
};
const when = (iso) => {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 24 * 60) return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

export default function Notifications({ onRead }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api('/notifications')
      .then((d) => {
        setList(d.data);
        if (d.unread) api('/notifications/read', { method: 'POST', body: { all: true } }).then(() => onRead && onRead()).catch(() => {});
      })
      .catch(setError);
  }, [onRead]);

  return (
    <div>
      <h1 className="text-[28px] font-extrabold leading-tight tracking-tight">Alerts</h1>
      <div className="mt-5">
        <ErrorBox error={error} />
        {!list && !error && <Loading />}
        {list && list.length === 0 && <Empty text="Nothing yet. You'll get an alert here when your order is ready." />}
        {list && list.length > 0 && (
          <ul className="divide-y divide-line overflow-hidden rounded-3xl bg-white ring-1 ring-line">
            {list.map((n) => {
              const [Icon, tone] = ICON[n.type] || [Bell, 'text-navy bg-mist'];
              const inner = (
                <div className={`flex gap-3.5 px-4 py-4 ${n.read ? '' : 'bg-mist/50'}`}>
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${tone}`} aria-hidden="true">
                    <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">{n.title}</p>
                    {n.body && <p className="mt-0.5 text-sm text-muted">{n.body}</p>}
                  </div>
                  <span className="shrink-0 text-xs text-muted">{when(n.createdAt)}</span>
                </div>
              );
              return <li key={n.id}>{n.orderId ? <Link to={`/orders/${n.orderId}`} className="block hover:bg-paper/60">{inner}</Link> : inner}</li>;
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
