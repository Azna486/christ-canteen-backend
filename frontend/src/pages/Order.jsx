import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, ChevronLeft, Clock, RotateCcw } from 'lucide-react';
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
    COMPLETED: 'Refund sent',
    REJECTED: 'Refund not approved',
    FAILED: 'Refund failed. Please contact the canteen'
  };

  const showTicket = order.token && !['CANCELLED', 'EXPIRED', 'UNCOLLECTED'].includes(order.status);
  const ready = order.status === 'READY';

  return (
    <div>
      <Link to="/orders" className="inline-flex items-center gap-1 text-sm font-medium text-navy hover:underline">
        <ChevronLeft className="h-4 w-4" aria-hidden="true" /> My orders
      </Link>

      <div className="mt-3 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">{order.canteen.name}</h1>
          <p className="text-sm text-muted">Ordered at {fmtTime(order.createdAt)}</p>
        </div>
        <OrderStatus status={order.status} />
      </div>

      {showTicket && (
        <div className="mt-6 overflow-hidden rounded-3xl bg-white ring-1 ring-line">
          <div className={`px-6 pb-6 pt-5 text-center text-white transition-colors ${ready ? 'bg-emerald-700' : 'bg-navy'}`}>
            <p className="text-sm font-medium text-white/75">{ready ? 'Ready to collect' : 'Your token'}</p>
            <p className="mt-1 text-[52px] font-extrabold leading-none tracking-[0.04em] tabular-nums">{order.token.code}</p>
            <p className="mt-2 text-sm text-white/75">Valid on {order.token.businessDate} at {order.canteen.name}</p>
          </div>
          {/* perforation */}
          <div className="relative" aria-hidden="true">
            <div className="mx-5 border-t-2 border-dashed border-line" />
            <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-paper ring-1 ring-line" />
            <span className="absolute -right-3 -top-3 h-6 w-6 rounded-full bg-paper ring-1 ring-line" />
          </div>
          <div className="px-6 pb-6 pt-4 text-center">
            {order.status !== 'COLLECTED' && order.token.qrValue && <TokenQR value={order.token.qrValue} label={order.token.code} />}
            {ready && <p className="mt-3 font-semibold text-emerald-800">Show this at the South Canteen counter.</p>}
            {['CONFIRMED', 'PREPARING'].includes(order.status) && (
              <>
                <p className="mt-3 text-sm text-muted">Paid. This page changes to "Ready to collect" when your food is ready.</p>
                {order.queue && <div className="mt-3"><BusyHint queue={order.queue} ahead={order.queue.ordersAhead} /></div>}
              </>
            )}
            {order.status === 'COLLECTED' && (
              <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted"><CheckCircle2 className="h-4 w-4" /> Collected at {fmtTime(order.collectedAt)}</p>
            )}
          </div>
        </div>
      )}

      {order.status === 'PENDING_PAYMENT' && (
        <div className="mt-6 rounded-3xl bg-white p-5 ring-1 ring-line">
          <p className="text-sm text-ink">
            {order.payment && order.payment.status === 'SUBMITTED'
              ? 'Your items are held while the canteen checks your payment.'
              : <>Your items are held for you. Pay within <Countdown until={order.reservationExpiresAt} /> or they go back on the menu.</>}
          </p>
          <PayPanel order={order} onPaid={load} />
        </div>
      )}

      {closingSoon && (
        <p className="mt-4 flex items-start gap-2 rounded-2xl bg-amber-50 p-4 text-sm font-medium text-amber-900 ring-1 ring-inset ring-amber-200" role="alert">
          <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {order.canteen.name} closes at {order.canteen.closesAt}. Collect your order before then.
        </p>
      )}

      {order.status === 'CANCELLED' && (
        <div className="mt-6 rounded-3xl bg-white p-5 text-sm ring-1 ring-line">
          <p className="font-semibold">This order was cancelled.</p>
          {lastNote && <p className="mt-1 text-muted">{lastNote}</p>}
          {order.refund && <p className="mt-3 font-semibold text-navy">{REFUND_TEXT[order.refund.status] || order.refund.status}: {rupees(order.refund.amountPaise)}</p>}
        </div>
      )}

      {order.status === 'UNCOLLECTED' && (
        <p className="mt-6 rounded-2xl bg-red-50 p-4 text-sm text-red-800 ring-1 ring-inset ring-red-200">
          This order wasn't collected in time{lastNote ? ` (${lastNote.toLowerCase()})` : ''}. Prepared food that isn't collected is not refunded.
        </p>
      )}

      {order.status === 'EXPIRED' && (
        <p className="mt-6 rounded-2xl bg-white p-4 text-sm text-muted ring-1 ring-line">
          The payment time ran out, so this order was cancelled and nothing was charged.
        </p>
      )}

      <h2 className="mb-2 mt-8 px-1 text-lg font-bold">Your order</h2>
      <ul className="divide-y divide-line rounded-3xl bg-white ring-1 ring-line">
        {order.items.map((i) => (
          <li key={i.menuItemId} className="flex justify-between gap-3 px-5 py-3.5 text-sm">
            <span><span className="font-semibold tabular-nums">{i.quantity}×</span> {i.name}</span>
            <span className="tabular-nums">{rupees(i.lineTotalPaise)}</span>
          </li>
        ))}
        <li className="flex justify-between px-5 py-4 font-bold">
          <span>Total</span>
          <span className="tabular-nums">{rupees(order.totalPaise)}</span>
        </li>
      </ul>

      {FINAL.includes(order.status) && (
        <button onClick={orderAgain} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-navy px-4 py-3.5 font-semibold text-white hover:bg-navy-dark">
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> Order again
        </button>
      )}
      {canCancel && (
        <div className="mt-6 text-center">
          <button onClick={cancel} disabled={cancelling} className="text-sm font-semibold text-red-700 hover:underline disabled:opacity-50">
            {cancelling ? 'Cancelling…' : 'Cancel order'}
          </button>
          <p className="mt-1 text-xs text-muted">You can cancel until the canteen starts preparing it.</p>
        </div>
      )}
      {cancelMsg && <p className="mt-3 text-center text-sm text-red-700" role="alert">{cancelMsg}</p>}
    </div>
  );
}
