import { useCallback, useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useCart } from '../cart.jsx';
import BrandBar from './BrandBar.jsx';

export default function Layout() {
  const { user, logout, hasRole } = useAuth();
  const { count } = useCart();
  const location = useLocation();
  const [unread, setUnread] = useState(0);

  // Check for new notifications every 20 seconds (and whenever the page changes).
  const checkUnread = useCallback(() => {
    if (!hasRole('STUDENT')) return;
    api('/notifications/unread-count').then((d) => setUnread(d.unread)).catch(() => {});
  }, [hasRole]);
  useEffect(() => {
    checkUnread();
    const t = setInterval(checkUnread, 20000);
    return () => clearInterval(t);
  }, [checkUnread, location.pathname]);
  const navigate = useNavigate();

  async function onLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <div className="min-h-screen">
      <BrandBar />
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3">
          <Link to="/" className="whitespace-nowrap text-base font-semibold tracking-tight text-blue-900 sm:text-lg">
            CHRIST Canteen
          </Link>
          <div className="flex items-center gap-3 whitespace-nowrap text-sm">
            {hasRole('STUDENT') && (
              <>
                <Link to="/notifications" className="relative text-stone-700 hover:text-blue-900" aria-label={`Notifications${unread ? `, ${unread} new` : ''}`}>
                  <span aria-hidden="true">🔔</span>
                  {unread > 0 && <span className="absolute -right-2 -top-1.5 rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-4 text-white">{unread}</span>}
                </Link>
                <Link to="/orders" className="text-stone-700 hover:text-blue-900">My orders</Link>
                <Link to="/cart" className="text-stone-700 hover:text-blue-900">
                  Cart{count > 0 && <span className="ml-1 rounded-full bg-blue-900 px-1.5 text-xs font-semibold text-white">{count}</span>}
                </Link>
              </>
            )}
            <span className="hidden text-stone-600 md:inline">{user.fullName}</span>
            <button
              onClick={onLogout}
              className="rounded-md border border-stone-300 px-2.5 py-1.5 hover:bg-stone-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Log out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet context={{ refreshUnread: checkUnread }} />
      </main>
    </div>
  );
}
