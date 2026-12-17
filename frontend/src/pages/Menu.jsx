import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useCart } from '../cart.jsx';
import QtyStepper from '../components/QtyStepper.jsx';
import { api, rupees } from '../api.js';
import { Empty, ErrorBox, Loading } from '../components/Status.jsx';

const REFRESH_MS = 15000; // re-fetch so students see admin changes (API contract)

function StockBadge({ item }) {
  if (item.stockStatus === 'SOLD_OUT') {
    return <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-700">Sold out</span>;
  }
  if (item.stockStatus === 'LOW_STOCK') {
    return <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Only {item.quantityLeft} left</span>;
  }
  return null;
}

function VegDot({ isVeg }) {
  if (isVeg == null) return null;
  return (
    <span
      title={isVeg ? 'Veg' : 'Non-veg'}
      aria-label={isVeg ? 'Veg' : 'Non-veg'}
      className={`inline-block h-3 w-3 shrink-0 rounded-sm border-2 ${isVeg ? 'border-green-700' : 'border-red-700'}`}
    >
      <span className={`m-auto mt-[1px] block h-1.5 w-1.5 rounded-full ${isVeg ? 'bg-green-700' : 'bg-red-700'}`} />
    </span>
  );
}

// "3 orders being prepared · usually ready in about 10 min" (from real recent orders)
export function BusyHint({ queue, ahead }) {
  const n = ahead != null ? ahead : queue.ordersAhead;
  const parts = [];
  if (ahead != null) parts.push(n === 0 ? "You're next in line" : `${n} order${n > 1 ? 's' : ''} ahead of you`);
  else parts.push(n === 0 ? 'No queue right now' : `${n} order${n > 1 ? 's' : ''} being prepared`);
  if (queue.typicalMinutes) parts.push(`usually ready in about ${queue.typicalMinutes} min`);
  return (
    <p className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${n > 5 ? 'bg-amber-100 text-amber-900' : 'bg-green-100 text-green-900'}`}>
      <span aria-hidden="true">{n > 5 ? '🔥' : '⏱'}</span>{parts.join(' · ')}
    </p>
  );
}

export default function Menu({ canteenId: fixedId, single = false }) {
  const params = useParams();
  const canteenId = fixedId ?? params.canteenId;
  const [menu, setMenu] = useState(null);
  const [error, setError] = useState(null);
  const { cart, count, total, add, setQty } = useCart();

  const load = useCallback(() => {
    api(`/canteens/${canteenId}/menu`)
      .then((d) => { setMenu(d); setError(null); })
      .catch(setError);
  }, [canteenId]);

  useEffect(() => {
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  if (error && !menu) return <ErrorBox error={error} onRetry={load} />;
  if (!menu) return <Loading text="Loading menu…" />;

  const { canteen, categories } = menu;
  const open = canteen.isOpenNow && canteen.acceptingOrders;
  const cartHere = cart.canteenId === canteen.id && count > 0;

  // The most a student may add: the item's limit, and what's left in stock.
  const maxFor = (item) => Math.min(item.maxPerOrder, item.quantityLeft ?? item.maxPerOrder);

  function AddControl({ item }) {
    const inCart = cart.canteenId === canteen.id ? cart.items[item.id] : null;
    if (inCart) {
      return <QtyStepper value={inCart.quantity} max={maxFor(item)} label={item.name} onChange={(q) => setQty(item.id, q)} />;
    }
    const disabled = !open || item.stockStatus === 'SOLD_OUT';
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => add(canteen, item)}
        className="rounded-lg border border-blue-900 px-4 py-1.5 text-sm font-medium text-blue-900 hover:bg-blue-50 disabled:border-stone-300 disabled:text-stone-400 disabled:hover:bg-transparent"
      >
        Add
      </button>
    );
  }

  return (
    <div>
      {!single && <Link to="/" className="text-sm text-blue-800 hover:underline">← All canteens</Link>}
      <h1 className={`${single ? '' : 'mt-2 '}text-xl font-semibold`}>{canteen.name}</h1>
      <p className="text-sm text-stone-600">
        {canteen.opensAt}–{canteen.closesAt} · {open ? 'Taking orders now' : 'Not taking orders right now'}
      </p>
      {open && menu.queue && <BusyHint queue={menu.queue} />}

      {categories.length === 0 && <Empty text="No items on the menu right now." />}

      {categories.map((cat) => (
        <section key={cat.id ?? cat.name} className="mt-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{cat.name}</h2>
          <ul className="mt-2 divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {cat.items.map((item) => (
              <li key={item.id} className={`flex items-start gap-3 p-4 ${item.stockStatus === 'SOLD_OUT' ? 'opacity-60' : ''}`}>
                {item.imageUrl && <img src={item.imageUrl} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-lg object-cover" />}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <VegDot isVeg={item.isVeg} />
                    <h3 className="font-medium">{item.name}</h3>
                    <StockBadge item={item} />
                  </div>
                  {item.description && <p className="mt-0.5 text-sm text-stone-600">{item.description}</p>}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <p className="font-medium tabular-nums">{rupees(item.pricePaise)}</p>
                  <AddControl item={item} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {cartHere && (
        <div className="sticky bottom-4 mt-8">
          <Link
            to="/cart"
            className="flex items-center justify-between rounded-xl bg-blue-900 px-5 py-3.5 text-white shadow-lg hover:bg-blue-800"
          >
            <span className="text-sm">{count} item{count > 1 ? 's' : ''} · <span className="font-semibold tabular-nums">{rupees(total)}</span></span>
            <span className="font-medium">View cart →</span>
          </Link>
        </div>
      )}
    </div>
  );
}
