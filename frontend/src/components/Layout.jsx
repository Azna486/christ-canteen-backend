import { Link, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { useCart } from '../cart.jsx';

export default function Layout() {
  const { user, logout, hasRole } = useAuth();
  const { count } = useCart();
  const navigate = useNavigate();

  async function onLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link to="/" className="text-lg font-semibold tracking-tight text-blue-900">
            CHRIST Canteen
          </Link>
          <div className="flex items-center gap-3 text-sm">
            {hasRole('CANTEEN_ADMIN', 'CANTEEN_STAFF', 'SUPER_ADMIN') && (
              <>
                <Link to="/admin" className="text-stone-700 hover:text-blue-900">Orders</Link>
                <Link to="/admin/menu" className="text-stone-700 hover:text-blue-900">Menu</Link>
              </>
            )}
            {hasRole('STUDENT') && (
              <>
                <Link to="/orders" className="text-stone-700 hover:text-blue-900">My orders</Link>
                <Link to="/cart" className="text-stone-700 hover:text-blue-900">
                  Cart{count > 0 && <span className="ml-1 rounded-full bg-blue-900 px-1.5 text-xs font-semibold text-white">{count}</span>}
                </Link>
              </>
            )}
            <span className="hidden text-stone-600 md:inline">{user.fullName}</span>
            <button
              onClick={onLogout}
              className="rounded-md border border-stone-300 px-3 py-1.5 hover:bg-stone-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Log out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
