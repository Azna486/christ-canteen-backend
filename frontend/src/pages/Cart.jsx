import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, rupees } from '../api.js';
import { useCart } from '../cart.jsx';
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
      <div className="py-10 text-center">
        <p className="text-stone-600">Your cart is empty.</p>
        <Link to="/" className="mt-3 inline-block font-medium text-blue-800 hover:underline">Browse the menu</Link>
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
      <h1 className="text-xl font-semibold">Your cart</h1>
      <p className="text-sm text-stone-600">From {cart.canteenName}</p>

      <ul className="mt-4 divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
        {lines.map((l) => (
          <li key={l.id} className="flex items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{l.name}</p>
              <p className="text-sm text-stone-600 tabular-nums">{rupees(l.pricePaise)} each</p>
            </div>
            <QtyStepper value={l.quantity} max={l.maxPerOrder} label={l.name} onChange={(q) => setQty(l.id, q)} />
            <p className="w-20 text-right font-medium tabular-nums">{rupees(l.pricePaise * l.quantity)}</p>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex items-center justify-between px-1 text-lg">
        <span className="font-medium">Total</span>
        <span className="font-semibold tabular-nums">{rupees(total)}</span>
      </div>

      {notice && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="alert">{notice}</p>
      )}

      <p className="mt-4 text-sm text-stone-600">
        No collection slot needed. After paying you'll get a token. Show it at {cart.canteenName} whenever it suits you during opening hours.
      </p>

      <button
        onClick={placeOrder}
        disabled={busy}
        className="mt-4 w-full rounded-xl bg-blue-900 px-4 py-3 font-medium text-white hover:bg-blue-800 disabled:opacity-60"
      >
        {busy ? 'Placing order…' : `Place order · ${rupees(total)}`}
      </button>
      <Link to="/" className="mt-3 block text-center text-sm text-blue-800 hover:underline">
        Add more items
      </Link>
    </div>
  );
}
