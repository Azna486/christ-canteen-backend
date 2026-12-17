import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, rupees } from '../api.js';
import OrderStatus from '../components/OrderStatus.jsx';
import { Empty, ErrorBox, Loading } from '../components/Status.jsx';

export default function MyOrders() {
  const [tab, setTab] = useState('active');
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);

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
        <ErrorBox error={error} onRetry={load} />
        {!list && !error && <Loading />}
        {list && list.length === 0 && <Empty text={tab === 'active' ? 'No active orders.' : 'No past orders yet.'} />}
        {list && list.length > 0 && (
          <ul className="space-y-3">
            {list.map((o) => (
              <li key={o.orderId}>
                <Link to={`/orders/${o.orderId}`} className="block rounded-xl border border-stone-200 bg-white p-4 hover:border-blue-300">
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
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
