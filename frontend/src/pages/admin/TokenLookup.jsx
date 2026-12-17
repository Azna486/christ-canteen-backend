import { useState } from 'react';
import { api } from '../../api.js';

const REASONS = {
  ALREADY_COLLECTED: 'Already collected. Do not hand over again.',
  NOT_TODAY: "This token is from another day.",
  WRONG_CANTEEN: 'This token belongs to another canteen.'
};

// Staff type the token the student shows (e.g. "42" or "SOU-0042") and hand over once.
export default function TokenLookup({ canteenId, onDone }) {
  const [code, setCode] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function lookup(e) {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true); setError(''); setResult(null);
    try {
      setResult(await api(`/admin/canteens/${canteenId}/tokens/validate`, { method: 'POST', body: { tokenCode: code } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handOver() {
    setBusy(true); setError('');
    try {
      await api(`/admin/canteens/${canteenId}/tokens/collect`, { method: 'POST', body: { orderId: result.orderId } });
      setResult({ ...result, canCollect: false, status: 'COLLECTED', justCollected: true });
      setCode('');
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const why = result && !result.canCollect && !result.justCollected
    ? (REASONS[result.reason] || (result.reason || '').startsWith('NOT_READY') && `Not ready yet (status: ${result.status.toLowerCase()}).`)
    : '';

  return (
    <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4">
      <form onSubmit={lookup} className="flex gap-2">
        <label htmlFor="tok" className="sr-only">Token</label>
        <input
          id="tok"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Student's token, e.g. 42"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono uppercase focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
        />
        <button disabled={busy} className="rounded-lg bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60">Check</button>
      </form>
      {error && <p className="mt-2 text-sm text-red-700" role="alert">{error}</p>}
      {result && (
        <div className="mt-3 rounded-lg bg-white p-3 text-sm">
          <p><span className="font-mono text-lg font-bold">{result.tokenCode}</span> · {result.studentName}</p>
          <p className="mt-1">{result.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}</p>
          {result.justCollected && <p className="mt-2 font-medium text-green-800">Handed over ✓</p>}
          {why && <p className="mt-2 font-medium text-red-700">{why}</p>}
          {result.canCollect && (
            <button onClick={handOver} disabled={busy} className="mt-2 rounded-lg bg-green-700 px-4 py-2 font-medium text-white hover:bg-green-800 disabled:opacity-60">
              Hand over
            </button>
          )}
        </div>
      )}
    </div>
  );
}
