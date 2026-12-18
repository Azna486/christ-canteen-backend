import { useCallback, useState } from 'react';
import { ScanLine } from 'lucide-react';
import QrScanner from './QrScanner.jsx';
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
  const [scanning, setScanning] = useState(false);

  async function check(body) {
    setBusy(true); setError(''); setResult(null);
    try {
      setResult(await api(`/admin/canteens/${canteenId}/tokens/validate`, { method: 'POST', body }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function lookup(e) {
    e.preventDefault();
    if (code.trim()) check({ tokenCode: code });
  }

  const onScan = useCallback((text) => {
    setScanning(false);
    if (/^[0-9a-f]{32}$/.test(text)) check({ qrValue: text });
    else setError("That QR code isn't a canteen token.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canteenId]);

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
    <div className="mt-4 rounded-xl border border-sky/30 bg-mist p-4">
      <form onSubmit={lookup} className="flex gap-2">
        <label htmlFor="tok" className="sr-only">Token</label>
        <input
          id="tok"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Token, e.g. 42"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono uppercase placeholder:normal-case focus:border-sky focus:outline-none focus:ring-2 focus:ring-sky/25"
        />
        <button disabled={busy} className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-dark disabled:opacity-60">Check</button>
        <button type="button" onClick={() => setScanning(true)} className="rounded-lg border border-navy bg-white px-3 py-2 text-sm font-medium text-navy hover:bg-mist"><ScanLine className="mr-1.5 inline h-4 w-4" aria-hidden="true" />Scan</button>
      </form>
      {scanning && <QrScanner onResult={onScan} onClose={() => setScanning(false)} />}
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
