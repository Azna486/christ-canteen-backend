import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import { useCart } from '../cart.jsx';
import { reorder } from '../reorder.js';
import { api, rupees } from '../api.js';
import OrderStatus from '../components/OrderStatus.jsx';
import { Empty, ErrorBox, Loading } from '../components/Status.jsx';

export default function MyOrders() {
  const [tab, setTab] = useState('active');
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [msg, setMsg] = useState('');
  const cartApi = useCart();
  const navigate = useNavigate();

  async function again(o) {
    setMsg('');
    try {
      const full = await api(`/orders/${o.orderId}`);
      const r = await reorder(full, cartApi);
      if (!r) return;
      if (!r.added) { setMsg(`Not available right now: ${r.skipped.join(', ')}`); return; }
      navigate('/cart', { state: { notice: r.skipped.length ? `Not available right now: ${r.skipped.join(', ')}` : '' } });
    } catch (e) { setMsg(e.message); }
  }

  const load = useCallback(() => {
    setList(null);
    setError(null);
    api(`/orders?status=${tab}`).then((d) => setList(d.data)).catch(setError);
  }, [tab]);

  useEffect(load, [load]);

  const tabCls = (t) => `rounded-full px-5 py-1.5 text-sm font-semibold transition-colors ${tab === t ? 'bg-navy text-white' : 'text-muted hover:text-ink'}`;

  const when = (iso) => {
    const d = new Date(iso);
    const today = new Date().toDateString() === d.toDateString();
    return today
      ? `Today, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`
      : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  };

  return (
    <div>
      <h1 className="text-[28px] font-extrabold leading-tight tracking-tight">My orders</h1>
      <div className="mt-4 inline-flex rounded-full bg-white p-1 ring-1 ring-line" role="tablist">
        <button role="tab" aria-selected={tab === 'active'} className={tabCls('active')} onClick={() => setTab('active')}>Active</button>
        <button role="tab" aria-selected={tab === 'history'} className={tabCls('history')} onClick={() => setTab('history')}>Past</button>
      </div>

      <div className="mt-5">
        {msg && <p className="mb-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-200" role="alert">{msg}</p>}
        <ErrorBox error={error} onRetry={load} />
        {!list && !error && <Loading />}
        {list && list.length === 0 && (
          <Empty
            text={tab === 'active' ? 'No orders in progress.' : 'Your past orders will show up here.'}
            action={tab === 'active' && <Link to="/" className="mt-4 inline-block rounded-full bg-navy px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-dark">See the menu</Link>}
          />
        )}
        {list && list.length > 0 && (
          <ul className="divide-y divide-line rounded-3xl bg-white ring-1 ring-line">
            {list.map((o) => (
              <li key={o.orderId} className="flex items-center gap-3">
                <Link to={`/orders/${o.orderId}`} className="flex min-w-0 flex-1 items-center gap-4 px-4 py-4 hover:bg-paper/60">
                  <div className="w-[76px] shrink-0">
                    <p className="text-lg font-extrabold leading-none tabular-nums text-navy">{o.tokenCode || '—'}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-medium text-ink">{o.summary}</p>
                    <p className="mt-0.5 text-xs text-muted">{when(o.createdAt)}, {rupees(o.totalPaise)}</p>
                  </div>
                  <OrderStatus status={o.status} />
                </Link>
                {tab === 'history' && (
                  <button onClick={() => again(o)} aria-label="Order again" title="Order again"
                    className="mr-3 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-mist text-navy hover:bg-sky/20">
                    <RotateCcw className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
