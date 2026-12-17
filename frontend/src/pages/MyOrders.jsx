import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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

  const tabCls = (t) => `rounded-lg px-4 py-1.5 text-sm font-medium ${tab === t ? 'bg-blue-900 text-white' : 'text-stone-700 hover:bg-stone-200'}`;

  return (
    <div>
      <h1 className="text-xl font-semibold">My orders</h1>
      <div className="mt-3 inline-flex gap-1 rounded-xl bg-stone-100 p-1">
        <button className={tabCls('active')} onClick={() => setTab('active')}>Active</button>
        <button className={tabCls('history')} onClick={() => setTab('history')}>Past</button>
      </div>

      <div className="mt-4">
        {msg && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert">{msg}</p>}
        <ErrorBox error={error} onRetry={load} />
        {!list && !error && <Loading />}
        {list && list.length === 0 && <Empty text={tab === 'active' ? 'No active orders.' : 'No past orders yet.'} />}
        {list && list.length > 0 && (
          <ul className="space-y-3">
            {list.map((o) => (
              <li key={o.orderId}>
                <div className="rounded-xl border border-stone-200 bg-white hover:border-blue-300">
                <Link to={`/orders/${o.orderId}`} className="block p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{o.canteen.name}</span>
                    <OrderStatus status={o.status} />
                  </div>
                  <p className="mt-1 truncate text-sm text-stone-600">{o.summary}</p>
                  <div className="mt-2 flex items-center justify-between text-sm">
                    <span className="font-mono font-semibold text-blue-900">{o.tokenCode || ''}</span>
                    <span className="tabular-nums">{rupees(o.totalPaise)}</span>
                  </div>
                </Link>
                {tab === 'history' && (
                  <div className="border-t border-stone-100 px-4 py-2 text-right">
                    <button onClick={() => again(o)} className="text-sm font-medium text-blue-800 hover:underline">Order again</button>
                  </div>
                )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
