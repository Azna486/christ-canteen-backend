import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { ErrorBox, Loading } from '../../components/Status.jsx';
import useMyCanteens, { CanteenPicker, useSelectedCanteen } from './useMyCanteens.jsx';

const ROLE = { CANTEEN_ADMIN: 'Admin', CANTEEN_STAFF: 'Staff' };
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'Never');

export default function Team() {
  const { hasRole } = useAuth();
  const isSuper = hasRole('SUPER_ADMIN');
  const canteens = useMyCanteens();
  const [canteenId, setCanteenId] = useSelectedCanteen(canteens);
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [f, setF] = useState({ fullName: '', email: '', role: 'CANTEEN_STAFF' });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!canteenId) return;
    api(`/admin/canteens/${canteenId}/team`).then((d) => { setList(d.data); setError(null); }).catch(setError);
  }, [canteenId]);
  useEffect(load, [load]);

  async function add(e) {
    e.preventDefault();
    setBusy(true); setMsg('');
    try {
      await api(`/admin/canteens/${canteenId}/team`, { method: 'POST', body: f });
      setMsg(`${f.fullName || f.email} added. They can now log in to the Canteen Portal with their email and a code.`);
      setF({ fullName: '', email: '', role: 'CANTEEN_STAFF' });
      load();
    } catch (err) { setMsg(err.message); }
    finally { setBusy(false); }
  }

  async function remove(m) {
    if (!window.confirm(`Remove ${m.fullName} from the team? They will be logged out.`)) return;
    setMsg('');
    try {
      await api(`/admin/canteens/${canteenId}/team/${m.userId}`, { method: 'DELETE' });
      setMsg(`${m.fullName} removed`);
      load();
    } catch (err) { setMsg(err.message); }
  }

  if (!canteens) return <Loading />;
  const input = 'rounded-lg border border-stone-300 bg-white px-3 py-2 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30';

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Team</h1>
        <CanteenPicker canteens={canteens} value={canteenId} onChange={setCanteenId} />
      </div>
      <p className="mt-1 text-sm text-stone-600">
        Staff can handle orders, payments and stock. Admins can also change the menu, prices, hours, refunds and the team.
      </p>

      <form onSubmit={add} className="mt-4 flex flex-wrap items-end gap-2 rounded-xl border border-stone-200 bg-white p-4">
        <div className="min-w-40 flex-1">
          <label htmlFor="t-name" className="block text-sm font-medium">Name</label>
          <input id="t-name" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} maxLength={80} className={`${input} w-full`} placeholder="Ravi Kumar" />
        </div>
        <div className="min-w-52 flex-1">
          <label htmlFor="t-email" className="block text-sm font-medium">Email</label>
          <input id="t-email" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className={`${input} w-full`} placeholder="ravi@example.com" />
        </div>
        <div>
          <label htmlFor="t-role" className="block text-sm font-medium">Role</label>
          <select id="t-role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} className={input}>
            <option value="CANTEEN_STAFF">Staff</option>
            {isSuper && <option value="CANTEEN_ADMIN">Admin</option>}
          </select>
        </div>
        <button disabled={busy} className="rounded-lg bg-blue-900 px-4 py-2 font-medium text-white hover:bg-blue-800 disabled:opacity-60">{busy ? 'Adding…' : 'Add to team'}</button>
      </form>
      {msg && <p className="mt-3 rounded-lg bg-stone-100 px-3 py-2 text-sm" role="status">{msg}</p>}

      <div className="mt-4">
        <ErrorBox error={error} onRetry={load} />
        {!list && !error && <Loading />}
        {list && (
          <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {list.map((m) => (
              <li key={m.userId} className="flex items-start gap-3 p-4 sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {m.fullName}
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${m.role === 'CANTEEN_ADMIN' ? 'bg-blue-100 text-blue-900' : 'bg-stone-200 text-stone-700'}`}>{ROLE[m.role]}</span>
                    {m.isYou && <span className="text-xs font-normal text-stone-500">(you)</span>}
                  </p>
                  <p className="truncate text-sm text-stone-600">{m.email}</p>
                  <p className="text-xs text-stone-500">Last login: {fmt(m.lastLoginAt)}</p>
                </div>
                {!m.isYou && (m.role === 'CANTEEN_STAFF' || isSuper) && (
                  <button onClick={() => remove(m)} className="shrink-0 text-sm text-red-700 hover:underline">Remove</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
