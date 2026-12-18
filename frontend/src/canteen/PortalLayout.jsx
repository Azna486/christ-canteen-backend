import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import BrandBar from '../components/BrandBar.jsx';

export default function PortalLayout() {
  const { user, logout, hasRole } = useAuth();
  const isAdmin = hasRole('CANTEEN_ADMIN', 'SUPER_ADMIN');
  const navigate = useNavigate();
  const role = user.roles.find((r) => r.role !== 'STUDENT');
  const roleLabel = { SUPER_ADMIN: 'Super Admin', CANTEEN_ADMIN: 'Admin', CANTEEN_STAFF: 'Staff' }[role?.role] || '';

  const tab = ({ isActive }) =>
    `shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-white/15 text-white' : 'text-blue-100 hover:bg-white/10'}`;

  return (
    <div className="min-h-screen">
      <BrandBar wide />
      <header className="sticky top-0 z-10 bg-blue-950 text-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-2.5 md:flex-row md:items-center md:justify-between md:py-3">
          <div className="flex items-center justify-between gap-4 md:justify-start">
            <span className="whitespace-nowrap font-semibold tracking-tight">Canteen Portal</span>
            {/* On phones the nav sits in its own scrollable row below */}
            <nav className="hidden gap-1 md:flex" aria-label="Portal">
              <NavLink to="/" end className={tab}>Orders</NavLink>
              <NavLink to="/menu" className={tab}>Menu & stock</NavLink>
              {isAdmin && <NavLink to="/reports" className={tab}>Reports</NavLink>}
              {isAdmin && <NavLink to="/team" className={tab}>Team</NavLink>}
            </nav>
            <div className="flex items-center gap-2 text-sm md:hidden">
              <span className="text-xs text-blue-200">{roleLabel}</span>
              <button onClick={async () => { await logout(); navigate('/login'); }} className="rounded-md border border-white/30 px-2.5 py-1 hover:bg-white/10">Log out</button>
            </div>
          </div>
          <nav className="-mx-1 flex gap-1 overflow-x-auto pb-0.5 md:hidden" aria-label="Portal">
            <NavLink to="/" end className={tab}>Orders</NavLink>
            <NavLink to="/menu" className={tab}>Menu & stock</NavLink>
            {isAdmin && <NavLink to="/reports" className={tab}>Reports</NavLink>}
            {isAdmin && <NavLink to="/team" className={tab}>Team</NavLink>}
          </nav>
          <div className="hidden items-center gap-3 text-sm md:flex">
            <span className="text-blue-100">{user.fullName}{roleLabel ? ` · ${roleLabel}` : ''}</span>
            <button onClick={async () => { await logout(); navigate('/login'); }} className="rounded-md border border-white/30 px-3 py-1.5 hover:bg-white/10">Log out</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-5 md:py-6">
        <Outlet />
      </main>
    </div>
  );
}
