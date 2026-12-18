import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { BrandLogos } from '../components/BrandBar.jsx';

// Test accounts from the seed data: shown only while developing (npm run dev).
const DEV = import.meta.env ? import.meta.env.DEV : true;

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
  const { user, login, requestCode, verifyCode } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [step, setStep] = useState('email'); // email | code
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0); // seconds until "send again" is allowed

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  if (user) return <Navigate to="/" replace />;
  const done = () => navigate(location.state?.from?.pathname || '/', { replace: true });

  async function run(fn) {
    setError(''); setBusy(true);
    try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  const sendCode = () => run(async () => {
    const r = await requestCode(email.trim());
    setInfo(r.message);
    setStep('code');
    setCode('');
    setWait(30);
  });

  const checkCode = () => run(async () => { await verifyCode(email.trim(), code); done(); });
  const testLogin = (addr) => run(async () => { await login(addr); done(); });

  const input = 'w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30';
  const primary = 'w-full rounded-lg bg-blue-900 px-4 py-2.5 font-medium text-white hover:bg-blue-800 disabled:opacity-60';

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <BrandLogos />
        <h1 className="mt-8 text-center text-2xl font-semibold tracking-tight text-blue-900">{title}</h1>
        <p className="mt-1 text-center text-sm text-stone-600">{subtitle}</p>

        {step === 'email' ? (
          <form className="mt-8 space-y-3" onSubmit={(e) => { e.preventDefault(); sendCode(); }}>
            <label htmlFor="email" className="block text-sm font-medium">CHRIST University email</label>
            <input id="email" type="email" required autoComplete="email" inputMode="email" value={email}
              onChange={(e) => setEmail(e.target.value)} placeholder="name@christuniversity.in" className={input} />
            {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
            <button type="submit" disabled={busy} className={primary}>{busy ? 'Sending…' : 'Send login code'}</button>
            <p className="text-xs text-stone-500">We'll email you a 6-digit code. No password needed.</p>
          </form>
        ) : (
          <form className="mt-8 space-y-3" onSubmit={(e) => { e.preventDefault(); checkCode(); }}>
            <p className="text-sm text-stone-700">{info}</p>
            <label htmlFor="code" className="block text-sm font-medium">6-digit code</label>
            <input id="code" required autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              placeholder="123456" className={`${input} text-center font-mono text-2xl tracking-[0.4em]`} />
            {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
            <button type="submit" disabled={busy || code.length !== 6} className={primary}>{busy ? 'Checking…' : 'Log in'}</button>
            <div className="flex justify-between text-sm">
              <button type="button" onClick={() => { setStep('email'); setError(''); }} className="text-stone-600 hover:underline">Change email</button>
              <button type="button" disabled={wait > 0 || busy} onClick={sendCode} className="text-blue-800 hover:underline disabled:text-stone-400 disabled:no-underline">
                {wait > 0 ? `Send again in ${wait}s` : 'Send a new code'}
              </button>
            </div>
            <p className="text-xs text-stone-500">Can't find it? Check your spam folder. The code works for 10 minutes.</p>
          </form>
        )}

        {DEV && accounts.length > 0 && (
          <div className="mt-8 rounded-lg border border-dashed border-stone-300 p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">Test accounts (development only)</p>
            <ul className="mt-2 space-y-1">
              {accounts.map(([addr, label]) => (
                <li key={addr}>
                  <button type="button" disabled={busy} onClick={() => testLogin(addr)}
                    className="text-left text-sm text-blue-800 hover:underline disabled:opacity-60">{label}</button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {otherApp && (
          <a href={otherApp.href} className="mt-6 block text-center text-sm text-stone-600 hover:text-blue-900 hover:underline">
            {otherApp.label}
          </a>
        )}
      </div>
    </div>
  );
}
