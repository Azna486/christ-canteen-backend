import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft, Clock, Plus, ShoppingBag } from 'lucide-react';
import { useCart } from '../cart.jsx';
import QtyStepper from '../components/QtyStepper.jsx';
import { api, rupees } from '../api.js';
import { Empty, ErrorBox, Loading } from '../components/Status.jsx';

const REFRESH_MS = 15000; // re-fetch so students see admin changes (API contract)

function StockNote({ item }) {
  if (item.stockStatus === 'SOLD_OUT') return <span className="text-xs font-semibold text-muted">Sold out</span>;
  if (item.stockStatus === 'LOW_STOCK') return <span className="text-xs font-semibold text-amber-700">Only {item.quantityLeft} left</span>;
  return null;
}

export function VegDot({ isVeg }) {
  if (isVeg == null) return null;
  return (
    <span
      role="img"
      title={isVeg ? 'Veg' : 'Non-veg'}
      aria-label={isVeg ? 'Veg' : 'Non-veg'}
      className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] ${isVeg ? 'border-emerald-700' : 'border-red-700'}`}
    >
      <span className={`block h-1.5 w-1.5 rounded-full ${isVeg ? 'bg-emerald-700' : 'bg-red-700'}`} />
    </span>
  );
}

// "3 orders being prepared, usually ready in about 10 min" (from real recent orders)
export function BusyHint({ queue, ahead }) {
  const n = ahead != null ? ahead : queue.ordersAhead;
  const first = ahead != null
    ? (n === 0 ? "You're next in line" : `${n} order${n > 1 ? 's' : ''} ahead of you`)
    : (n === 0 ? 'No queue right now' : `${n} order${n > 1 ? 's' : ''} being prepared`);
  const busy = n > 5;
  return (
    <p className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${busy ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}>
      <Clock className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
      {first}{queue.typicalMinutes ? `, usually ready in about ${queue.typicalMinutes} min` : ''}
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
        aria-label={`Add ${item.name}`}
        className="inline-flex items-center gap-1 rounded-full bg-navy py-1.5 pl-2.5 pr-3.5 text-sm font-semibold text-white transition-colors hover:bg-navy-dark disabled:bg-line disabled:text-muted"
      >
        <Plus className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" /> Add
      </button>
    );
  }

  return (
    <div>
      {!single && (
        <Link to="/" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-navy hover:underline">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" /> All canteens
        </Link>
      )}

      <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink">{canteen.name}</h1>
      <p className="mt-1 text-sm text-muted">
        {open
          ? `Open now until ${canteen.closesAt}. Order ahead and collect with your token.`
          : `Not taking orders right now. Opening hours ${canteen.opensAt} to ${canteen.closesAt}.`}
      </p>
      {open && menu.queue && <div className="mt-3"><BusyHint queue={menu.queue} /></div>}

      {categories.length === 0 && <Empty text="Nothing on the menu right now. Check back a little later." />}

      {categories.map((cat) => (
        <section key={cat.id ?? cat.name} className="mt-8">
          <h2 className="mb-2 px-1 text-lg font-bold text-ink">{cat.name}</h2>
          <ul className="divide-y divide-line overflow-hidden rounded-3xl bg-white ring-1 ring-line">
            {cat.items.map((item) => {
              const out = item.stockStatus === 'SOLD_OUT';
              return (
                <li key={item.id} className="flex items-center gap-3.5 p-4">
                  {item.imageUrl && (
                    <img src={item.imageUrl} alt="" loading="lazy"
                      className={`h-[72px] w-[72px] shrink-0 rounded-2xl object-cover ${out ? 'opacity-40 grayscale' : ''}`} />
                  )}
                  <div className={`min-w-0 flex-1 ${out ? 'opacity-50' : ''}`}>
                    <div className="flex items-center gap-2">
                      <VegDot isVeg={item.isVeg} />
                      <h3 className="truncate font-semibold text-ink">{item.name}</h3>
                    </div>
                    {item.description && <p className="mt-0.5 line-clamp-2 text-sm text-muted">{item.description}</p>}
                    <div className="mt-1.5 flex items-center gap-2.5">
                      <span className="font-bold tabular-nums text-ink">{rupees(item.pricePaise)}</span>
                      <StockNote item={item} />
                    </div>
                  </div>
                  <div className="shrink-0">
                    <AddControl item={item} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {cartHere && (
        <div className="fixed inset-x-0 bottom-[96px] z-10 flex justify-center px-4">
          <Link
            to="/cart"
            className="flex w-full max-w-md items-center justify-between rounded-full bg-navy py-3 pl-5 pr-2 text-white shadow-[0_10px_30px_-10px_rgba(31,43,91,0.6)] transition-colors hover:bg-navy-dark"
          >
            <span className="flex items-center gap-2 text-sm">
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              {count} item{count > 1 ? 's' : ''}, <span className="font-bold tabular-nums">{rupees(total)}</span>
            </span>
            <span className="rounded-full bg-white px-4 py-1.5 text-sm font-bold text-navy">View cart</span>
          </Link>
        </div>
      )}
    </div>
  );
}
