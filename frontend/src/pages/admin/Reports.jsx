import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { api, download, rupees } from '../../api.js';
import { ErrorBox, Loading } from '../../components/Status.jsx';
import useMyCanteens, { CanteenPicker, useSelectedCanteen } from './useMyCanteens.jsx';

// Dates in Indian time, as YYYY-MM-DD
const ist = (d) => new Date(d.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const daysAgo = (n) => ist(new Date(Date.now() - n * 86400000));
const PRESETS = [
  ['Today', () => [daysAgo(0), daysAgo(0)]],
  ['Yesterday', () => [daysAgo(1), daysAgo(1)]],
  ['Last 7 days', () => [daysAgo(6), daysAgo(0)]],
  ['Last 30 days', () => [daysAgo(29), daysAgo(0)]]
];
const fmtDay = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

function Stat({ label, value, sub }) {
  return (
    <div className="rounded-xl border border-line bg-white p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
    </div>
  );
}

export default function Reports() {
  const canteens = useMyCanteens();
  const [canteenId, setCanteenId] = useSelectedCanteen(canteens);
  const [[from, to], setRange] = useState(PRESETS[0][1]());
  const [preset, setPreset] = useState('Today');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [dlError, setDlError] = useState('');

  const load = useCallback(() => {
    if (!canteenId) return;
    setData(null);
    api(`/admin/canteens/${canteenId}/reports?from=${from}&to=${to}`).then((d) => { setData(d); setError(null); }).catch(setError);
  }, [canteenId, from, to]);
  useEffect(load, [load]);

  if (!canteens) return <Loading />;
  const s = data && data.summary;
  const maxDay = data ? Math.max(1, ...data.byDay.map((d) => d.paise)) : 1;
  const maxHour = data ? Math.max(1, ...data.byHour.map((h) => h.orders)) : 1;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Sales report</h1>
        <CanteenPicker canteens={canteens} value={canteenId} onChange={setCanteenId} />
      </div>
      <p className="mt-1 text-sm text-muted">Counts only payments the canteen has verified.</p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {PRESETS.map(([label, fn]) => (
          <button key={label} onClick={() => { setRange(fn()); setPreset(label); }}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${preset === label ? 'bg-navy text-white' : 'border border-stone-300 bg-white hover:bg-stone-100'}`}>
            {label}
          </button>
        ))}
        <span className="ml-1 flex items-center gap-1 text-sm">
          <input type="date" aria-label="From" value={from} max={to} onChange={(e) => { setRange([e.target.value, to]); setPreset(''); }} className="rounded-md border border-stone-300 px-2 py-1" />
          –
          <input type="date" aria-label="To" value={to} min={from} onChange={(e) => { setRange([from, e.target.value]); setPreset(''); }} className="rounded-md border border-stone-300 px-2 py-1" />
        </span>
        <button
          onClick={() => { setDlError(''); download(`/admin/canteens/${canteenId}/reports/orders.csv?from=${from}&to=${to}`, 'orders.csv').catch((e) => setDlError(e.message)); }}
          className="ml-auto rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-stone-100">
          <Download className="mr-1.5 inline h-4 w-4" aria-hidden="true" />Download orders (CSV)
        </button>
      </div>
      {dlError && <p className="mt-2 text-sm text-red-700" role="alert">{dlError}</p>}

      <div className="mt-5">
        <ErrorBox error={error} onRetry={load} />
        {!data && !error && <Loading />}
        {s && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Paid orders" value={s.paidOrders} sub={s.inProgress ? `${s.inProgress} still in progress` : null} />
              <Stat label="Money received" value={rupees(s.grossPaise)} sub={s.paidOrders ? `Average ${rupees(s.averageOrderPaise)} per order` : null} />
              <Stat label="Refunds" value={rupees(s.refundsPaise)} sub={`${s.refundsCount} refund${s.refundsCount === 1 ? '' : 's'}${s.refundsPending ? `, ${s.refundsPending} still to send` : ''}`} />
              <Stat label="Net" value={rupees(s.netPaise)} sub="Received minus refunds" />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Collected" value={s.collected} sub={s.avgMinutesToCollect != null ? `Avg ${s.avgMinutesToCollect} min from payment to pickup` : null} />
              <Stat label="Not collected" value={s.uncollected} />
              <Stat label="Cancelled" value={s.cancelled} />
              <Stat label="In progress" value={s.inProgress} />
            </div>

            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              <section className="rounded-xl border border-line bg-white p-4">
                <h2 className="font-semibold">Best sellers</h2>
                {data.topItems.length === 0 ? <p className="mt-2 text-sm text-muted">No sales in this period.</p> : (
                  <table className="mt-2 w-full text-sm">
                    <thead><tr className="text-left text-muted"><th className="py-1 font-medium">Item</th><th className="py-1 text-right font-medium">Sold</th><th className="py-1 text-right font-medium">Revenue</th></tr></thead>
                    <tbody>
                      {data.topItems.map((i) => (
                        <tr key={i.name} className="border-t border-line"><td className="py-1.5">{i.name}</td><td className="py-1.5 text-right tabular-nums">{i.quantity}</td><td className="py-1.5 text-right tabular-nums">{rupees(i.paise)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              <section className="rounded-xl border border-line bg-white p-4">
                <h2 className="font-semibold">Busiest hours</h2>
                {data.byHour.length === 0 ? <p className="mt-2 text-sm text-muted">No orders in this period.</p> : (
                  <ul className="mt-3 space-y-1.5">
                    {data.byHour.map((h) => (
                      <li key={h.hour} className="flex items-center gap-2 text-sm">
                        <span className="w-14 shrink-0 tabular-nums text-muted">{String(h.hour % 12 || 12)}{h.hour < 12 ? ' am' : ' pm'}</span>
                        <span className="h-4 rounded bg-navy" style={{ width: `${(h.orders / maxHour) * 75}%` }} aria-hidden="true" />
                        <span className="tabular-nums">{h.orders}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {data.byDay.length > 1 && (
              <section className="mt-4 rounded-xl border border-line bg-white p-4">
                <h2 className="font-semibold">By day</h2>
                <ul className="mt-3 space-y-1.5">
                  {data.byDay.map((d) => (
                    <li key={d.day} className="flex items-center gap-2 text-sm">
                      <span className="w-28 shrink-0 text-muted">{fmtDay(d.day)}</span>
                      <span className="h-4 rounded bg-navy" style={{ width: `${(d.paise / maxDay) * 60}%` }} aria-hidden="true" />
                      <span className="tabular-nums">{rupees(d.paise)} · {d.orders} orders</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
