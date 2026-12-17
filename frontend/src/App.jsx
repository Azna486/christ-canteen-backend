import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Home from './pages/Home.jsx';
import Menu from './pages/Menu.jsx';
import Cart from './pages/Cart.jsx';
import Order from './pages/Order.jsx';
import MyOrders from './pages/MyOrders.jsx';
import Queue from './pages/admin/Queue.jsx';
import MenuAdmin from './pages/admin/MenuAdmin.jsx';

// Only lets logged-in users through; others go to /login.
function RequireLogin({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p className="p-6 text-stone-500">Loading…</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}

const STAFF = ['CANTEEN_ADMIN', 'CANTEEN_STAFF', 'SUPER_ADMIN'];

// Students see the ordering pages; canteen staff and admins go to the order queue.
function StudentOnly({ children }) {
  const { hasRole } = useAuth();
  if (!hasRole('STUDENT') && hasRole(...STAFF)) return <Navigate to="/admin" replace />;
  return children;
}

function StaffOnly({ children }) {
  const { hasRole } = useAuth();
  if (!hasRole(...STAFF)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RequireLogin><Layout /></RequireLogin>}>
        <Route path="/" element={<StudentOnly><Home /></StudentOnly>} />
        <Route path="/canteens/:canteenId" element={<StudentOnly><Menu /></StudentOnly>} />
        <Route path="/cart" element={<StudentOnly><Cart /></StudentOnly>} />
        <Route path="/orders" element={<StudentOnly><MyOrders /></StudentOnly>} />
        <Route path="/orders/:orderId" element={<StudentOnly><Order /></StudentOnly>} />
        <Route path="/admin" element={<StaffOnly><Queue /></StaffOnly>} />
        <Route path="/admin/menu" element={<StaffOnly><MenuAdmin /></StaffOnly>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
