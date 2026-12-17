import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

// Test accounts from the seed data. Development only: real students will
// log in with university SSO or email + OTP.
const STUDENT_ACCOUNTS = [
  ['student1@test.christuniversity.in', 'Student'],
  ['student2@test.christuniversity.in', 'Student 2']
];

export default function Login({
  title = 'CHRIST Canteen',
  subtitle = 'Pre-order from South Canteen and skip the queue.',
  accounts = STUDENT_ACCOUNTS,
  otherApp = { href: '/canteen/', label: 'Canteen staff? Open the Canteen Portal' }
}) {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function submit(addr) {
    setError('');
    setBusy(true);
    try {
      await login(addr);
      navigate(location.state?.from?.pathname || '/', { replace: true });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold tracking-tight text-blue-900">{title}</h1>
        <p className="mt-1 text-sm text-stone-600">{subtitle}</p>

        <form
          className="mt-8 space-y-3"
          onSubmit={(e) => { e.preventDefault(); submit(email); }}
        >
          <label htmlFor="email" className="block text-sm font-medium">College email</label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@christuniversity.in"
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          />
          {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-blue-900 px-4 py-2.5 font-medium text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {busy ? 'Logging in…' : 'Log in'}
          </button>
        </form>

        <div className="mt-8 rounded-lg border border-dashed border-stone-300 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">Test accounts (development only)</p>
          <ul className="mt-2 space-y-1">
            {accounts.map(([addr, label]) => (
              <li key={addr}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => submit(addr)}
                  className="text-left text-sm text-blue-800 hover:underline disabled:opacity-60"
                >
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </div>

        {otherApp && (
          <a href={otherApp.href} className="mt-6 block text-center text-sm text-stone-600 hover:text-blue-900 hover:underline">
            {otherApp.label}
          </a>
        )}
      </div>
    </div>
  );
}
