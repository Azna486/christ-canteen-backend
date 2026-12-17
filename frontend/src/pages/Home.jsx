import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Empty, ErrorBox, Loading } from '../components/Status.jsx';
import Menu from './Menu.jsx';

export default function Home() {
  const { user } = useAuth();
  const [canteens, setCanteens] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    setError(null);
    api('/canteens').then((d) => setCanteens(d.data)).catch(setError);
  }, []);

  useEffect(load, [load]);

  // Only one canteen running (Version 1: South Canteen): go straight to its menu.
  if (canteens && canteens.length === 1) return <Menu canteenId={canteens[0].id} single />;

  return (
    <div>
      <h1 className="text-xl font-semibold">Hi {user.fullName.split(' ')[0]} 👋</h1>
      <p className="mt-1 text-sm text-stone-600">Pick a canteen. Pay online, then collect with your token whenever it suits you.</p>

      <div className="mt-6">
        <ErrorBox error={error} onRetry={load} />
        {!canteens && !error && <Loading />}
        {canteens && canteens.length === 0 && <Empty text="No canteens are available right now." />}
        {canteens && (
          <ul className="grid gap-3 sm:grid-cols-2">
            {canteens.map((c) => {
              const open = c.isOpenNow && c.acceptingOrders;
              return (
                <li key={c.id}>
                  <Link
                    to={`/canteens/${c.id}`}
                    className="block rounded-xl border border-stone-200 bg-white p-4 shadow-sm transition hover:border-blue-300 hover:shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-semibold">{c.name}</h2>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${open ? 'bg-green-100 text-green-800' : 'bg-stone-200 text-stone-700'}`}>
                        {open ? 'Open' : c.acceptingOrders ? 'Closed' : 'Paused'}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-stone-600">{c.opensAt}–{c.closesAt}</p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
