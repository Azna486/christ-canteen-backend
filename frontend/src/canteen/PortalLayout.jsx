import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

export default function PortalLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const role = user.roles.find((r) => r.role !== 'STUDENT');
  const roleLabel = { SUPER_ADMIN: 'Super Admin', CANTEEN_ADMIN: 'Admin', CANTEEN_STAFF: 'Staff' }[role?.role] || '';

  const tab = ({ isActive }) =>
    `rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-white/15 text-white' : 'text-blue-100 hover:bg-white/10'}`;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 bg-blue-950 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-4">
            <span className="font-semibold tracking-tight">Canteen Portal</span>
            <nav className="flex gap-1">
              <NavLink to="/" end className={tab}>Orders</NavLink>
              <NavLink to="/menu" className={tab}>Menu & stock</NavLink>
            </nav>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-blue-100">{user.fullName}{roleLabel ? ` · ${roleLabel}` : ''}</span>
            <button
              onClick={async () => { await logout(); navigate('/login'); }}
              className="rounded-md border border-white/30 px-3 py-1.5 hover:bg-white/10"
            >
              Log out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
