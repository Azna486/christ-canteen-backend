import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, rupees } from '../api.js';
import { useCart } from '../cart.jsx';
import { ShoppingBag } from 'lucide-react';
import QtyStepper from '../components/QtyStepper.jsx';

const newKey = () =>
  (window.crypto && crypto.randomUUID ? crypto.randomUUID() : `k${Date.now()}${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '');

export default function Cart() {
  const { cart, lines, total, setQty, updatePrice, clear } = useCart();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const location = useLocation();
  const [notice, setNotice] = useState((location.state && location.state.notice) || '');

  // One key per checkout attempt. A retry of the SAME cart reuses it, so the
  // backend never creates a duplicate order. Changing the cart makes a new key.
  const signature = useMemo(() => JSON.stringify(lines.map((l) => [l.id, l.quantity, l.pricePaise])), [lines]);
  const keyRef = useRef(newKey());
  useEffect(() => { keyRef.current = newKey(); }, [signature]);

  if (!lines.length) {
    return (
      <div className="py-16 text-center">
        <ShoppingBag className="mx-auto h-10 w-10 text-line" strokeWidth={1.5} aria-hidden="true" />
        <p className="mt-3 font-semibold text-ink">Your cart is empty</p>
        <p className="mt-1 text-sm text-muted">Add something from today's menu.</p>
        <Link to="/" className="mt-5 inline-block rounded-full bg-navy px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-dark">See the menu</Link>
      </div>
    );
  }

  // Applies what the backend told us (new prices, stock left, limits) to the cart.
  function applyServerFix(err) {
    const f = err.fields || {};
    Object.values(f).forEach((x) => {
      if (!x || !x.menuItemId) return;
      if (err.code === 'PRICE_CHANGED' && x.currentPricePaise != null) updatePrice(x.menuItemId, x.currentPricePaise);
      if (err.code === 'ITEM_SOLD_OUT') setQty(x.menuItemId, x.available || 0);
      if (err.code === 'ITEM_UNAVAILABLE') setQty(x.menuItemId, 0);
      if (err.code === 'QUANTITY_LIMIT_EXCEEDED' && x.maxPerOrder) setQty(x.menuItemId, x.maxPerOrder);
    });
  }

  async function placeOrder() {
    setNotice('');
    setBusy(true);
    try {
      const order = await api('/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': keyRef.current },
        body: {
          canteenId: cart.canteenId,
          items: lines.map((l) => ({ menuItemId: l.id, quantity: l.quantity, expectedPricePaise: l.pricePaise }))
        }
      });
      clear();
      navigate(`/orders/${order.orderId}`, { replace: true });
    } catch (e) {
      applyServerFix(e);
      const fixed = ['PRICE_CHANGED', 'ITEM_SOLD_OUT', 'ITEM_UNAVAILABLE', 'QUANTITY_LIMIT_EXCEEDED'].includes(e.code);
      setNotice(fixed ? `${e.message} We've updated your cart, please check it and try again.` : e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h1 className="text-[28px] font-extrabold leading-tight tracking-tight">Your cart</h1>
      <p className="mt-1 text-sm text-muted">From {cart.canteenName}</p>

      <ul className="mt-5 divide-y divide-line rounded-3xl bg-white ring-1 ring-line">
        {lines.map((l) => (
          <li key={l.id} className="flex items-center gap-3 px-4 py-3.5">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{l.name}</p>
              <p className="text-sm tabular-nums text-muted">{rupees(l.pricePaise)} each</p>
            </div>
            <QtyStepper value={l.quantity} max={l.maxPerOrder} label={l.name} onChange={(q) => setQty(l.id, q)} />
            <p className="w-16 text-right font-semibold tabular-nums">{rupees(l.pricePaise * l.quantity)}</p>
          </li>
        ))}
        <li className="flex items-center justify-between px-4 py-4 text-lg">
          <span className="font-semibold">Total</span>
          <span className="font-extrabold tabular-nums">{rupees(total)}</span>
        </li>
      </ul>

      {notice && (
        <p className="mt-4 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-inset ring-amber-200" role="alert">{notice}</p>
      )}

      <p className="mt-5 px-1 text-sm text-muted">
        No collection slot needed. After paying you get a token; show it at {cart.canteenName} whenever it suits you during opening hours.
      </p>

      <button
        onClick={placeOrder}
        disabled={busy}
        className="mt-5 flex w-full items-center justify-between rounded-full bg-navy py-3.5 pl-6 pr-5 font-semibold text-white hover:bg-navy-dark disabled:opacity-60"
      >
        <span>{busy ? 'Placing order…' : 'Place order'}</span>
        <span className="tabular-nums">{rupees(total)}</span>
      </button>
      <Link to="/" className="mt-4 block text-center text-sm font-medium text-navy hover:underline">
        Add more items
      </Link>
    </div>
  );
}
