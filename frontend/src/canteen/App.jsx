import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import Login from '../pages/Login.jsx';
import Queue from '../pages/admin/Queue.jsx';
import MenuAdmin from '../pages/admin/MenuAdmin.jsx';
import PortalLayout from './PortalLayout.jsx';
import Reports from '../pages/admin/Reports.jsx';
import Team from '../pages/admin/Team.jsx';

const STAFF = ['CANTEEN_ADMIN', 'CANTEEN_STAFF', 'SUPER_ADMIN'];

const STAFF_ACCOUNTS = [
  ['admin.south@test.christuniversity.in', 'South Canteen admin'],
  ['staff.south@test.christuniversity.in', 'South Canteen staff'],
  ['superadmin@test.christuniversity.in', 'Super Admin']
];

function RequireStaff({ children }) {
  const { user, loading, hasRole, logout } = useAuth();
  const location = useLocation();
  if (loading) return <p className="p-6 text-stone-500">Loading…</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (!hasRole(...STAFF)) {
    return (
      <div className="mx-auto max-w-sm py-16 text-center">
        <p className="text-stone-700">This account is not canteen staff.</p>
        <a href="/" className="mt-3 inline-block font-medium text-blue-800 hover:underline">Open the student app →</a>
        <button onClick={logout} className="mt-3 block w-full text-sm text-stone-600 hover:underline">Log out</button>
      </div>
    );
  }
  return children;
}

function AdminOnly({ children }) {
  const { hasRole } = useAuth();
  return hasRole('CANTEEN_ADMIN', 'SUPER_ADMIN') ? children : <Navigate to="/" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <Login
            title="Canteen Portal"
            subtitle="For canteen admins and staff: orders, payments, menu and stock."
            accounts={STAFF_ACCOUNTS}
            otherApp={{ href: '/', label: 'Student? Open the ordering app' }}
          />
        }
      />
      <Route element={<RequireStaff><PortalLayout /></RequireStaff>}>
        <Route path="/" element={<Queue />} />
        <Route path="/menu" element={<MenuAdmin />} />
        <Route path="/reports" element={<AdminOnly><Reports /></AdminOnly>} />
        <Route path="/team" element={<AdminOnly><Team /></AdminOnly>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
