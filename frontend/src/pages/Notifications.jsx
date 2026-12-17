import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { Empty, ErrorBox, Loading } from '../components/Status.jsx';

const ICON = {
  ORDER_CONFIRMED: '✅', ORDER_READY: '🍽️', CLOSING_REMINDER: '⏰', ORDER_CANCELLED: '✖️',
  ORDER_UNCOLLECTED: '⚠️', REFUND_UPDATE: '💸'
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
      <h1 className="text-xl font-semibold">Notifications</h1>
      <div className="mt-4">
        <ErrorBox error={error} />
        {!list && !error && <Loading />}
        {list && list.length === 0 && <Empty text="Nothing yet. We'll let you know when your order is ready." />}
        {list && list.length > 0 && (
          <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {list.map((n) => {
              const inner = (
                <div className={`flex gap-3 p-4 ${n.read ? '' : 'bg-blue-50'}`}>
                  <span aria-hidden="true" className="text-lg">{ICON[n.type] || '🔔'}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{n.title}</p>
                    {n.body && <p className="text-sm text-stone-600">{n.body}</p>}
                  </div>
                  <span className="shrink-0 text-xs text-stone-500">{when(n.createdAt)}</span>
                </div>
              );
              return <li key={n.id}>{n.orderId ? <Link to={`/orders/${n.orderId}`} className="block hover:bg-stone-50">{inner}</Link> : inner}</li>;
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
