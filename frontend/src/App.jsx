import { Navigate, Route, Routes, useLocation, useOutletContext } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Home from './pages/Home.jsx';
import Menu from './pages/Menu.jsx';
import Cart from './pages/Cart.jsx';
import Order from './pages/Order.jsx';
import MyOrders from './pages/MyOrders.jsx';
import Notifications from './pages/Notifications.jsx';

// Only lets logged-in users through; others go to /login.
function RequireLogin({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p className="p-6 text-stone-500">Loading…</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}

// The student app is for students only. Staff accounts are sent to the Canteen Portal.
function StudentOnly({ children }) {
  const { hasRole, logout } = useAuth();
  if (hasRole('STUDENT')) return children;
  return (
    <div className="py-10 text-center">
      <p className="text-stone-700">This is the student ordering app.</p>
      <a href="/canteen/" className="mt-3 inline-block font-medium text-blue-800 hover:underline">Go to the Canteen Portal →</a>
      <button onClick={logout} className="mt-3 block w-full text-sm text-stone-600 hover:underline">Log out</button>
    </div>
  );
}

function NotificationsPage() {
  const ctx = useOutletContext();
  return <Notifications onRead={ctx && ctx.refreshUnread} />;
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
        <Route path="/notifications" element={<StudentOnly><NotificationsPage /></StudentOnly>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
