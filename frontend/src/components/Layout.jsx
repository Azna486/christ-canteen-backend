import { useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Bell, LogOut, ReceiptText, ShoppingBag, UtensilsCrossed } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useCart } from '../cart.jsx';
import BrandBar from './BrandBar.jsx';
import Dock from './Dock.jsx';

export default function Layout() {
  const { logout, hasRole } = useAuth();
  const navigate = useNavigate();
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

  async function onLogout() {
    if (!window.confirm('Log out?')) return;
    await logout();
    navigate('/login');
  }

  const path = location.pathname;
  const items = [
    { label: 'Menu', to: '/', icon: UtensilsCrossed, active: path === '/' || path.startsWith('/canteens') },
    { label: 'Cart', to: '/cart', icon: ShoppingBag, active: path === '/cart', badge: count },
    { label: 'Orders', to: '/orders', icon: ReceiptText, active: path.startsWith('/orders') },
    { label: 'Alerts', to: '/notifications', icon: Bell, active: path === '/notifications', badge: unread },
    { label: 'Log out', onClick: onLogout, icon: LogOut }
  ];

  return (
    <div className="min-h-screen">
      <BrandBar />
      <main className="mx-auto max-w-xl px-4 pb-36 pt-6">
        <Outlet context={{ refreshUnread: checkUnread }} />
      </main>
      {hasRole('STUDENT') && <Dock items={items} />}
    </div>
  );
}
