import { useCallback, useEffect, useState } from 'react';
import { api, rupees } from '../../api.js';
import { Empty, ErrorBox, Loading } from '../../components/Status.jsx';

const fmt = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// Refunds to send back. With UPI QR the canteen admin sends the money from the
// canteen's UPI app (to the student's UPI ID), then marks it Refunded here.
export default function Refunds({ canteenId, isAdmin, onChange }) {
  const [which, setWhich] = useState('open');
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    api(`/admin/canteens/${canteenId}/refunds?status=${which}`).then((d) => { setList(d.data); setError(null); }).catch(setError);
  }, [canteenId, which]);
  useEffect(() => { setList(null); load(); }, [load]);

  async function complete(r) {
    if (!window.confirm(`Have you sent ${rupees(r.amountPaise)} back to ${r.studentName}?`)) return;
    setBusy(r.refundId); setMsg('');
    try {
      await api(`/admin/refunds/${r.refundId}/complete`, { method: 'POST', body: { note: 'Sent back by UPI' } });
      setMsg(`Refund to ${r.studentName} marked as sent`);
      load(); onChange();
    } catch (e) { setMsg(e.message); }
    finally { setBusy(null); }
  }

  const btn = (w) => `rounded-md px-3 py-1 text-sm ${which === w ? 'bg-stone-800 text-white' : 'text-stone-700 hover:bg-stone-200'}`;

  return (
    <div className="mt-4">
      <div className="flex items-center gap-2">
        <button className={btn('open')} onClick={() => setWhich('open')}>To send</button>
        <button className={btn('done')} onClick={() => setWhich('done')}>Sent</button>
      </div>
      {!isAdmin && which === 'open' && <p className="mt-2 text-sm text-stone-600">Only the canteen admin can send refunds.</p>}
      {msg && <p className="mt-3 rounded-lg bg-stone-100 px-3 py-2 text-sm" role="status">{msg}</p>}
      <div className="mt-3">
        <ErrorBox error={error} onRetry={load} />
        {!list && !error && <Loading />}
        {list && list.length === 0 && <Empty text={which === 'open' ? 'No refunds to send.' : 'No refunds sent yet.'} />}
        {list && list.length > 0 && (
          <ul className="grid gap-3 md:grid-cols-2">
            {list.map((r) => (
              <li key={r.refundId} className="rounded-xl border border-stone-200 bg-white p-4 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-lg font-semibold tabular-nums">{rupees(r.amountPaise)}</p>
                    <p className="text-stone-700">{r.studentName}{r.registerNumber ? ` · ${r.registerNumber}` : ''}</p>
                    <p className="text-stone-500">{r.studentEmail}</p>
                  </div>
                  <span className="text-stone-500">{fmt(which === 'open' ? r.createdAt : r.updatedAt)}</span>
                </div>
                <p className="mt-2">{r.reason}</p>
                <p className="mt-1 text-stone-500">
                  Order note <span className="font-mono">{r.reference}</span>{r.tokenCode ? ` · token ${r.tokenCode}` : ''}{r.payment.utr ? ` · paid with transaction ${r.payment.utr}` : ''}
                </p>
                {which === 'open' && isAdmin && (
                  <button disabled={busy === r.refundId} onClick={() => complete(r)}
                    className="mt-3 rounded-lg bg-green-700 px-3 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-50">
                    I've sent it back, mark refunded
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
