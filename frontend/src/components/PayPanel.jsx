import { useEffect, useRef, useState } from 'react';
import { api, rupees } from '../api.js';
import UpiPay from './UpiPay.jsx';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadRazorpay() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load the payment window. Check your connection.'));
    document.body.appendChild(s);
  });
}

// Pay button + checkout. Success is NEVER decided here: we only show
// "paid" once the backend has verified the payment through the webhook.
export default function PayPanel({ order, onPaid }) {
  const [phase, setPhase] = useState('idle'); // idle | starting | fake | gateway | verifying | failed | slow
  const [message, setMessage] = useState('');
  const [checkout, setCheckout] = useState(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  async function waitForResult() {
    setPhase('verifying');
    for (let i = 0; i < 30 && alive.current; i++) { // up to ~60 seconds
      await sleep(2000);
      let s;
      try { s = await api(`/orders/${order.orderId}/payment-status`); } catch { continue; }
      if (s.paymentStatus === 'CAPTURED' && s.orderStatus !== 'PENDING_PAYMENT') { onPaid(); return; }
      if (s.paymentStatus === 'FAILED') {
        setMessage(s.failureReason || 'Payment failed.');
        setPhase(s.orderStatus === 'PENDING_PAYMENT' ? 'failed' : 'idle');
        onPaid();
        return;
      }
    }
    if (alive.current) setPhase('slow');
  }

  async function start() {
    setMessage('');
    setPhase('starting');
    try {
      const c = await api(`/orders/${order.orderId}/payment`, { method: 'POST' });
      setCheckout(c);
      if (c.gateway === 'FAKE') { setPhase('fake'); return; }
      if (c.gateway === 'UPI_QR') { setPhase('upi'); return; }
      await loadRazorpay();
      setPhase('gateway');
      const rz = new window.Razorpay({
        key: c.keyId,
        amount: c.amountPaise,
        currency: c.currency,
        order_id: c.gatewayOrderId,
        name: 'CHRIST Canteen',
        description: order.canteen.name,
        prefill: c.prefill,
        handler: () => waitForResult(),
        modal: { ondismiss: () => setPhase('idle') }
      });
      rz.on('payment.failed', () => waitForResult());
      rz.open();
    } catch (e) {
      setMessage(e.message);
      setPhase(e.code === 'ORDER_NOT_PAYABLE' ? 'idle' : 'failed');
      if (e.code === 'ORDER_NOT_PAYABLE') onPaid();
    }
  }

  async function fakePay(outcome) {
    try {
      await api('/dev/fake-gateway/pay', { method: 'POST', body: { gatewayOrderId: checkout.gatewayOrderId, outcome } });
      waitForResult();
    } catch (e) {
      setMessage(e.message);
      setPhase('failed');
    }
  }

  const busy = ['starting', 'verifying', 'gateway'].includes(phase);
  const pay = order.payment;

  // UPI: student has submitted a transaction ID; staff are checking it.
  if (pay && pay.status === 'SUBMITTED') {
    return (
      <div className="mt-3 rounded-lg bg-white/70 p-3 text-sm text-stone-800" role="status">
        <p className="font-medium text-blue-900">Payment submitted ✓</p>
        <p className="mt-1">
          The canteen is checking for your payment{pay.utr ? <> (transaction <span className="font-mono">{pay.utr}</span>)</> : ''}. Your token appears here as soon as they confirm it. Your items stay held until then.
        </p>
      </div>
    );
  }

  if (phase === 'upi' && checkout) {
    return (
      <UpiPay
        order={order}
        checkout={checkout}
        onSubmitted={() => { setPhase('idle'); onPaid(); }}
        onCancel={() => setPhase('idle')}
      />
    );
  }

  const rejected = pay && pay.status === 'FAILED' && pay.failureReason && !message ? pay.failureReason : '';

  return (
    <div>
      {rejected && <p className="mt-3 text-sm text-red-700" role="alert">Payment not accepted: {rejected}</p>}
      {phase === 'verifying' && (
        <p className="mt-3 text-sm font-medium text-blue-900" role="status">Verifying your payment… please don't close this page.</p>
      )}
      {phase === 'slow' && (
        <p className="mt-3 text-sm text-amber-900" role="status">
          Payment is being verified. If money was taken, your order will appear under My orders once it's confirmed.
        </p>
      )}
      {message && <p className="mt-3 text-sm text-red-700" role="alert">{message}</p>}

      <button
        onClick={start}
        disabled={busy}
        className="mt-3 w-full rounded-xl bg-blue-900 px-4 py-3 font-medium text-white hover:bg-blue-800 disabled:opacity-60"
      >
        {phase === 'starting' ? 'Opening payment…' : phase === 'verifying' ? 'Verifying…' : phase === 'failed' ? `Try again · ${rupees(order.totalPaise)}` : `Pay ${rupees(order.totalPaise)}`}
      </button>

      {phase === 'fake' && checkout && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="fake-title">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Test payment · no real money</p>
            <h2 id="fake-title" className="mt-1 text-lg font-semibold">Pay {rupees(checkout.amountPaise)}</h2>
            <p className="mt-1 text-sm text-stone-600">
              This stands in for the real payment gateway during development. The result goes to the backend exactly like a real gateway would send it.
            </p>
            <button onClick={() => fakePay('success')} className="mt-5 w-full rounded-xl bg-green-700 px-4 py-3 font-medium text-white hover:bg-green-800">
              Pay successfully (UPI)
            </button>
            <button onClick={() => fakePay('failure')} className="mt-2 w-full rounded-xl border border-stone-300 px-4 py-3 font-medium hover:bg-stone-100">
              Simulate a failed payment
            </button>
            <button onClick={() => setPhase('idle')} className="mt-3 w-full text-sm text-stone-600 hover:underline">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
