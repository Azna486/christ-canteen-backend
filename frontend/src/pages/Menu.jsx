import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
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

export default function Menu() {
  const { canteenId } = useParams();
  const [menu, setMenu] = useState(null);
  const [error, setError] = useState(null);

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

  return (
    <div>
      <Link to="/" className="text-sm text-blue-800 hover:underline">← All canteens</Link>
      <h1 className="mt-2 text-xl font-semibold">{canteen.name}</h1>
      <p className="text-sm text-stone-600">
        {canteen.opensAt}–{canteen.closesAt} · {open ? 'Taking orders now' : 'Not taking orders right now'}
      </p>

      {categories.length === 0 && <Empty text="No items on the menu right now." />}

      {categories.map((cat) => (
        <section key={cat.id ?? cat.name} className="mt-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{cat.name}</h2>
          <ul className="mt-2 divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {cat.items.map((item) => (
              <li key={item.id} className={`flex items-start gap-3 p-4 ${item.stockStatus === 'SOLD_OUT' ? 'opacity-60' : ''}`}>
                <VegDot isVeg={item.isVeg} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-medium">{item.name}</h3>
                    <StockBadge item={item} />
                  </div>
                  {item.description && <p className="mt-0.5 text-sm text-stone-600">{item.description}</p>}
                </div>
                <p className="font-medium tabular-nums">{rupees(item.pricePaise)}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
