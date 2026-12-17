import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useCart } from '../cart.jsx';
import { reorder } from '../reorder.js';
import { api, rupees } from '../api.js';
import OrderStatus, { FINAL } from '../components/OrderStatus.jsx';
import PayPanel from '../components/PayPanel.jsx';
import TokenQR from '../components/TokenQR.jsx';
import { BusyHint } from './Menu.jsx';
import { ErrorBox, Loading } from '../components/Status.jsx';

const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

function Countdown({ until }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
  const m = Math.floor(left / 60), s = String(left % 60).padStart(2, '0');
  return <span className="font-semibold tabular-nums">{m}:{s}</span>;
}

export default function Order() {
  const { orderId } = useParams();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState(null);
  const statusRef = useRef(null);
  statusRef.current = order ? order.status : null;

  const load = useCallback(() => {
    api(`/orders/${orderId}`).then((d) => { setOrder(d); setError(null); }).catch(setError);
  }, [orderId]);

  // Keep checking for status changes until the order is finished.
  useEffect(() => {
    load();
    const t = setInterval(() => {
      if (!FINAL.includes(statusRef.current)) load();
    }, 5000);
    return () => clearInterval(t);
  }, [load]);

  const cartApi = useCart();
  const navigate = useNavigate();
  const [cancelMsg, setCancelMsg] = useState('');

  async function orderAgain() {
    setCancelMsg('');
    try {
      const r = await reorder(order, cartApi);
      if (!r) return;
      if (!r.added) { setCancelMsg(`Sorry, ${r.skipped.join(', ')} ${r.skipped.length > 1 ? 'are' : 'is'} not available right now.`); return; }
      navigate('/cart', { state: { notice: r.skipped.length ? `Not available right now: ${r.skipped.join(', ')}` : '' } });
    } catch (e) { setCancelMsg(e.message); }
  }
  const [cancelling, setCancelling] = useState(false);

  async function cancel() {
    if (!window.confirm('Cancel this order?' + (order.status === 'CONFIRMED' ? ' Your money will be refunded by the canteen.' : ''))) return;
    setCancelling(true); setCancelMsg('');
    try {
      await api(`/orders/${order.orderId}/cancel`, { method: 'POST' });
      load();
    } catch (e) { setCancelMsg(e.message); }
    finally { setCancelling(false); }
  }

  if (error && !order) return <ErrorBox error={error} onRetry={load} />;
  if (!order) return <Loading text="Loading order…" />;

  const submitted = order.payment && order.payment.status === 'SUBMITTED';
  const canCancel = (order.status === 'PENDING_PAYMENT' && !submitted) || order.status === 'CONFIRMED';
  const lastNote = [...order.statusHistory].reverse().find((h) => h.status === order.status)?.note;
  const closingSoon = (() => {
    if (!['CONFIRMED', 'PREPARING', 'READY'].includes(order.status) || !order.canteen.closesAt) return false;
    const [h, m] = order.canteen.closesAt.split(':').map(Number);
    const now = new Date();
    const close = new Date(now); close.setHours(h, m, 0, 0);
    const mins = (close - now) / 60000;
    return mins > 0 && mins <= 30;
  })();
  const REFUND_TEXT = {
    REQUESTED: 'Refund requested',
    APPROVED: 'Refund approved. The canteen will send the money back to your UPI account',
    PROCESSING: 'Refund in progress',
    COMPLETED: 'Refund sent ✓',
    REJECTED: 'Refund not approved',
    FAILED: 'Refund failed. Please contact the canteen'
  };

  return (
    <div>
      <Link to="/orders" className="text-sm text-blue-800 hover:underline">← My orders</Link>

      <div className="mt-2 flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{order.canteen.name}</h1>
        <OrderStatus status={order.status} />
      </div>
      <p className="text-sm text-stone-600">Ordered at {fmtTime(order.createdAt)}</p>

      {order.token && !['CANCELLED', 'EXPIRED', 'UNCOLLECTED'].includes(order.status) && (
        <div className="mt-5 rounded-2xl border-2 border-blue-900 bg-white p-6 text-center">
          <p className="text-sm font-medium uppercase tracking-wide text-stone-500">Your token</p>
          <p className="mt-1 font-mono text-5xl font-bold tracking-wider text-blue-900">{order.token.code}</p>
          <p className="mt-2 text-sm text-stone-600">Valid on {order.token.businessDate} at {order.canteen.name}</p>
          {order.status !== 'COLLECTED' && order.token.qrValue && <TokenQR value={order.token.qrValue} label={order.token.code} />}
          {order.status === 'READY' && <p className="mt-3 font-medium text-green-800">Your food is ready. Show this token at the counter.</p>}
          {['CONFIRMED', 'PREPARING'].includes(order.status) && (
            <>
              <p className="mt-3 text-sm text-stone-700">Paid ✓ We'll show "Ready" here when your food is ready. Collect any time during opening hours.</p>
              {order.queue && <BusyHint queue={order.queue} ahead={order.queue.ordersAhead} />}
            </>
          )}
        </div>
      )}

      {order.status === 'PENDING_PAYMENT' && (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm text-amber-900">
            {order.payment && order.payment.status === 'SUBMITTED'
              ? 'Your items are held while the canteen checks your payment.'
              : <>Your items are held for you. Pay within <Countdown until={order.reservationExpiresAt} /> or they'll be released.</>}
          </p>
          <PayPanel order={order} onPaid={load} />
        </div>
      )}

      {closingSoon && (
        <p className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-900" role="alert">
          {order.canteen.name} closes at {order.canteen.closesAt}. Please collect your order before then.
        </p>
      )}

      {order.status === 'CANCELLED' && (
        <div className="mt-5 rounded-xl border border-stone-200 bg-stone-100 p-4 text-sm text-stone-700">
          <p className="font-medium">This order was cancelled.</p>
          {lastNote && <p className="mt-1">{lastNote}</p>}
          {order.refund && <p className="mt-2 font-medium text-blue-900">{REFUND_TEXT[order.refund.status] || order.refund.status} · {rupees(order.refund.amountPaise)}</p>}
        </div>
      )}

      {order.status === 'UNCOLLECTED' && (
        <p className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          This order wasn't collected in time{lastNote ? ` (${lastNote.toLowerCase()})` : ''}. Prepared food that isn't collected is not refunded.
        </p>
      )}

      {order.status === 'EXPIRED' && (
        <p className="mt-5 rounded-xl border border-stone-200 bg-stone-100 p-4 text-sm text-stone-700">
          The payment time ran out, so this order was cancelled and nothing was charged.
        </p>
      )}

      <ul className="mt-5 divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
        {order.items.map((i) => (
          <li key={i.menuItemId} className="flex justify-between p-4 text-sm">
            <span>{i.quantity} × {i.name}</span>
            <span className="tabular-nums">{rupees(i.lineTotalPaise)}</span>
          </li>
        ))}
        <li className="flex justify-between p-4 font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{rupees(order.totalPaise)}</span>
        </li>
      </ul>

      {canCancel && (
        <div className="mt-4 text-center">
          <button onClick={cancel} disabled={cancelling} className="text-sm font-medium text-red-700 hover:underline disabled:opacity-50">
            {cancelling ? 'Cancelling…' : 'Cancel order'}
          </button>
          <p className="mt-1 text-xs text-stone-500">You can cancel until the canteen starts preparing it.</p>
        </div>
      )}
      {FINAL.includes(order.status) && (
        <button onClick={orderAgain} className="mt-4 w-full rounded-xl border border-blue-900 px-4 py-3 font-medium text-blue-900 hover:bg-blue-50">
          Order again
        </button>
      )}
      {cancelMsg && <p className="mt-2 text-center text-sm text-red-700" role="alert">{cancelMsg}</p>}
    </div>
  );
}
