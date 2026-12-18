import { useCallback, useEffect, useRef, useState } from 'react';
import { ding, setSoundEnabled, soundEnabled, unlock } from './sound.js';
import { Bell, BellOff } from 'lucide-react';
import { api, rupees } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import Refunds from './Refunds.jsx';
import { Empty, ErrorBox, Loading } from '../../components/Status.jsx';
import TokenLookup from './TokenLookup.jsx';
import useMyCanteens, { CanteenPicker, useSelectedCanteen } from './useMyCanteens.jsx';

const REFRESH_MS = 10000;
const TABS = [
  ['verify', 'To verify'],
  ['new', 'New'],
  ['preparing', 'Preparing'],
  ['ready', 'Ready'],
  ['done', 'Done today'],
  ['refunds', 'Refunds']
];

const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const fmtUtr = (u) => (u || '').replace(/(\d{4})(?=\d)/g, '$1 ');

function Btn({ children, tone = 'primary', ...rest }) {
  const cls = {
    primary: 'bg-navy text-white hover:bg-navy-dark',
    green: 'bg-green-700 text-white hover:bg-green-800',
    plain: 'border border-stone-300 hover:bg-stone-100'
  }[tone];
  return <button {...rest} className={`rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50 ${cls}`}>{children}</button>;
}

export default function Queue() {
  const canteens = useMyCanteens();
  const { hasRole } = useAuth();
  const isAdmin = hasRole('CANTEEN_ADMIN', 'SUPER_ADMIN');
  const [canteenId, setCanteenId] = useSelectedCanteen(canteens);
  const [tab, setTab] = useState('new');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [flash, setFlash] = useState('');
  const [sound, setSound] = useState(soundEnabled);
  const prev = useRef(null);


  const load = useCallback(() => {
    if (!canteenId) return;
    api(`/admin/canteens/${canteenId}/orders?view=${tab === 'refunds' ? 'new' : tab}`)
      .then((d) => {
        // Ding when a new payment to check or a new paid order arrives.
        const c = d.counts;
        if (prev.current && (c.verify > prev.current.verify || c.new > prev.current.new)) ding();
        prev.current = c;
        setData(d); setError(null);
      })
      .catch(setError);
  }, [canteenId, tab]);

  useEffect(() => { prev.current = null; }, [canteenId]);

  // Browsers only allow sound after the first click/tap on the page.
  useEffect(() => {
    const f = () => { if (soundEnabled()) unlock(); };
    window.addEventListener('pointerdown', f);
    return () => window.removeEventListener('pointerdown', f);
  }, []);

  // Show waiting work in the browser tab title, e.g. "(3) Canteen Portal".
  useEffect(() => {
    const n = data ? data.counts.verify + data.counts.new : 0;
    document.title = (n ? `(${n}) ` : '') + 'Canteen Portal · CHRIST Canteen';
  }, [data]);

  useEffect(() => {
    setData(null);
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  async function act(orderId, fn, okMsg) {
    setBusyId(orderId);
    setFlash('');
    try {
      await fn();
      setFlash(okMsg);
    } catch (e) {
      setFlash(e.message);
    } finally {
      setBusyId(null);
      load();
    }
  }

  const setStatus = (o, status) => act(o.orderId,
    () => api(`/admin/orders/${o.orderId}/status`, { method: 'PATCH', body: { status } }),
    `${o.tokenCode}: ${status === 'READY' ? 'marked ready, student notified' : 'preparing'}`);

  const verify = (o, approve) => {
    let reason = '';
    if (!approve) {
      reason = window.prompt('Why are you rejecting this payment? (the student will see this)', 'Payment not found in our UPI account') || '';
      if (!reason) return;
    }
    act(o.orderId,
      () => api(`/admin/payments/${o.payment.paymentId}/verify`, { method: 'POST', body: { approve, reason } }),
      approve ? `Payment verified. Order confirmed for ${o.studentName}` : 'Payment rejected');
  };

  const cancelOrder = (o) => {
    const reason = window.prompt(`Cancel ${o.tokenCode}? Tell the student why (they'll get a refund):`, 'Sorry, this item ran out');
    if (!reason) return;
    act(o.orderId,
      () => api(`/admin/orders/${o.orderId}/cancel`, { method: 'POST', body: { reason } }),
      `${o.tokenCode} cancelled. Refund added to the Refunds tab`);
  };

  const collect = (o) => act(o.orderId,
    () => api(`/admin/canteens/${canteenId}/tokens/collect`, { method: 'POST', body: { orderId: o.orderId } }),
    `${o.tokenCode} handed over`);

  if (!canteens) return <Loading />;
  if (!canteens.length) return <Empty text="Your account isn't linked to a canteen yet. Ask the Super Admin." />;

  const counts = data ? data.counts : {};
  const current = canteens.find((c) => c.id === canteenId);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{current ? current.name : ''} · Orders</h1>
        <div className="flex items-center gap-2">
          <button
            onClick={() => { const on = !sound; setSoundEnabled(on); setSound(on); if (on) setTimeout(ding, 50); }}
            className={`rounded-full border px-3.5 py-2 text-sm font-medium ${sound ? 'border-green-700 bg-green-50 text-green-800' : 'border-stone-300 bg-white text-muted'}`}
            aria-pressed={sound}
          >
            {sound ? <><Bell className="mr-1.5 inline h-4 w-4" aria-hidden="true" />Sound on</> : <><BellOff className="mr-1.5 inline h-4 w-4" aria-hidden="true" />Sound off</>}
          </button>
          <CanteenPicker canteens={canteens} value={canteenId} onChange={setCanteenId} />
        </div>
      </div>

      {canteenId && <TokenLookup canteenId={canteenId} onDone={load} />}

      <div className="mt-5 flex gap-1 overflow-x-auto rounded-xl bg-stone-100 p-1" role="tablist">
        {TABS.map(([key, label]) => {
          const n = counts[key];
          const urgent = key === 'verify' && n > 0;
          return (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${tab === key ? 'bg-navy text-white' : 'text-stone-700 hover:bg-stone-200'}`}
            >
              {label}
              {n > 0 && <span className={`ml-1.5 rounded-full px-1.5 text-xs ${urgent && tab !== key ? 'bg-amber-500 text-white' : tab === key ? 'bg-white/20' : 'bg-stone-300'}`}>{n}</span>}
            </button>
          );
        })}
      </div>

      {flash && <p className="mt-3 rounded-lg bg-stone-100 px-3 py-2 text-sm" role="status">{flash}</p>}

      {tab === 'refunds' && <Refunds canteenId={canteenId} isAdmin={isAdmin} onChange={load} />}

      <div className={`mt-4 ${tab === 'refunds' ? 'hidden' : ''}`}>
        <ErrorBox error={error} onRetry={load} />
        {!data && !error && <Loading />}
        {data && data.data.length === 0 && <Empty text={tab === 'verify' ? 'No payments waiting to be checked.' : 'No orders here.'} />}
        {data && data.data.length > 0 && (
          <ul className="grid gap-3 md:grid-cols-2">
            {data.data.map((o) => (
              <li key={o.orderId} className="rounded-xl border border-line bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-2xl font-bold text-navy">{o.tokenCode || 'No token yet'}</p>
                    <p className="text-sm text-muted">{o.studentName}{o.registerNumber ? ` · ${o.registerNumber}` : ''}</p>
                  </div>
                  <p className="text-sm text-muted">{fmtTime(o.createdAt)}</p>
                </div>
                <ul className="mt-3 text-sm">
                  {o.items.map((i, idx) => <li key={idx}><span className="font-semibold">{i.quantity} ×</span> {i.name}</li>)}
                </ul>
                <p className="mt-2 text-sm font-medium tabular-nums">{rupees(o.totalPaise)}</p>

                {tab === 'verify' && o.payment && (
                  <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                    <p>In your UPI app, find this transaction:</p>
                    <p className="mt-1 font-mono text-lg font-semibold tracking-wider">{fmtUtr(o.payment.utr)}</p>
                    <p className="mt-1">Amount must be exactly <span className="font-semibold">{rupees(o.totalPaise)}</span>{o.payment.submittedAt ? ` · paid around ${fmtTime(o.payment.submittedAt)}` : ''} · note {o.payment.reference}</p>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  {tab === 'verify' && (
                    <>
                      <Btn tone="green" disabled={busyId === o.orderId} onClick={() => verify(o, true)}>Received, confirm</Btn>
                      <Btn tone="plain" disabled={busyId === o.orderId} onClick={() => verify(o, false)}>Not received</Btn>
                    </>
                  )}
                  {o.status === 'CONFIRMED' && tab !== 'verify' && (
                    <>
                      <Btn disabled={busyId === o.orderId} onClick={() => setStatus(o, 'PREPARING')}>Start preparing</Btn>
                      <Btn tone="plain" disabled={busyId === o.orderId} onClick={() => setStatus(o, 'READY')}>Mark ready</Btn>
                    </>
                  )}
                  {o.status === 'PREPARING' && <Btn disabled={busyId === o.orderId} onClick={() => setStatus(o, 'READY')}>Mark ready</Btn>}
                  {isAdmin && ['CONFIRMED', 'PREPARING'].includes(o.status) && tab !== 'verify' && (
                    <button disabled={busyId === o.orderId} onClick={() => cancelOrder(o)} className="ml-auto text-sm text-red-700 hover:underline disabled:opacity-50">Cancel</button>
                  )}
                  {o.status === 'READY' && <Btn tone="green" disabled={busyId === o.orderId} onClick={() => collect(o)}>Hand over</Btn>}
                  {tab === 'done' && <span className="text-sm text-muted">{o.status.toLowerCase()} at {fmtTime(o.updatedAt)}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
