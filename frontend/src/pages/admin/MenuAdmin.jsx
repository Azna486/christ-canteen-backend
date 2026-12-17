import { useCallback, useEffect, useState } from 'react';
import { api, rupees, shrinkImage, uploadImage } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Empty, ErrorBox, Loading } from '../../components/Status.jsx';
import ItemForm from './ItemForm.jsx';
import useMyCanteens, { CanteenPicker, useSelectedCanteen } from './useMyCanteens.jsx';

// Stock box for items counted in plates: type the number left, press Enter or Save.
function QtyEditor({ item, onSave, busy }) {
  const [val, setVal] = useState(String(item.inventory.qtyOnHand));
  useEffect(() => setVal(String(item.inventory.qtyOnHand)), [item.inventory.qtyOnHand]);
  const changed = val !== String(item.inventory.qtyOnHand);
  return (
    <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); if (changed) onSave({ qtyOnHand: Number(val) }); }}>
      <label htmlFor={`q${item.id}`} className="text-xs text-stone-500">Plates</label>
      <input id={`q${item.id}`} type="number" min="0" value={val} onChange={(e) => setVal(e.target.value)}
        className="w-16 rounded-md border border-stone-300 px-2 py-1 text-right tabular-nums" />
      {changed && <button disabled={busy} className="rounded-md bg-blue-900 px-2 py-1 text-xs font-medium text-white">Save</button>}
      {!changed && [5, 10].map((n) => (
        <button key={n} type="button" disabled={busy} onClick={() => onSave({ qtyOnHand: item.inventory.qtyOnHand + n })}
          className="rounded-md border border-stone-300 px-1.5 py-1 text-xs hover:bg-stone-100" aria-label={`Add ${n} plates`}>+{n}</button>
      ))}
    </form>
  );
}

function Toggle({ on, onChange, label, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}
      className="flex items-center gap-2 text-sm disabled:opacity-50">
      <span className={`relative inline-block h-5 w-9 rounded-full transition ${on ? 'bg-green-600' : 'bg-stone-300'}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${on ? 'left-4' : 'left-0.5'}`} />
      </span>
      {label}
    </button>
  );
}

function Settings({ canteen, onSaved }) {
  const [f, setF] = useState(canteen);
  const [msg, setMsg] = useState('');
  useEffect(() => setF(canteen), [canteen]);
  async function save(patch) {
    setMsg('');
    try {
      const r = await api(`/admin/canteens/${canteen.id}/settings`, { method: 'PATCH', body: patch });
      onSaved(r);
      setMsg('Saved ✓');
    } catch (e) { setMsg(e.message); }
  }
  return (
    <div className="mt-4 rounded-xl border border-stone-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Toggle on={f.acceptingOrders} onChange={(v) => save({ acceptingOrders: v })}
          label={f.acceptingOrders ? 'Taking orders' : 'Orders paused'} />
        <form className="flex flex-wrap items-center gap-2 text-sm" onSubmit={(e) => { e.preventDefault(); save({ opensAt: f.opensAt, closesAt: f.closesAt, upiId: f.upiId || null, upiPayeeName: f.upiPayeeName || null }); }}>
          <label htmlFor="s-open">Open</label>
          <input id="s-open" type="time" aria-label="Opening time" value={f.opensAt} onChange={(e) => setF({ ...f, opensAt: e.target.value })} className="rounded-md border border-stone-300 px-2 py-1" />
          <label htmlFor="s-close">to</label>
          <input id="s-close" type="time" aria-label="Closing time" value={f.closesAt} onChange={(e) => setF({ ...f, closesAt: e.target.value })} className="rounded-md border border-stone-300 px-2 py-1" />
          <label htmlFor="s-upi" className="ml-2">UPI ID</label>
          <input id="s-upi" value={f.upiId || ''} onChange={(e) => setF({ ...f, upiId: e.target.value })} placeholder="name@bank" className="w-48 rounded-md border border-stone-300 px-2 py-1 font-mono" />
          <button className="rounded-md bg-blue-900 px-3 py-1 font-medium text-white">Save</button>
        </form>
        {msg && <span className="text-sm text-stone-600" role="status">{msg}</span>}
      </div>
    </div>
  );
}

export default function MenuAdmin() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('CANTEEN_ADMIN', 'SUPER_ADMIN');
  const canteens = useMyCanteens();
  const [canteenId, setCanteenId] = useSelectedCanteen(canteens);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null); // item, or {} for new
  const [busyId, setBusyId] = useState(null);
  const [flash, setFlash] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  const load = useCallback(() => {
    if (!canteenId) return;
    api(`/admin/canteens/${canteenId}/menu-items`).then((d) => { setData(d); setError(null); }).catch(setError);
  }, [canteenId]);
  useEffect(() => { setData(null); load(); }, [load]);

  async function stock(item, patch) {
    setBusyId(item.id); setFlash('');
    try {
      await api(`/admin/canteens/${canteenId}/inventory/${item.id}`, { method: 'PATCH', body: patch });
      load();
    } catch (e) { setFlash(`${item.name}: ${e.message}`); }
    finally { setBusyId(null); }
  }

  async function setPhoto(item, file) {
    if (!file) return;
    setBusyId(item.id); setFlash('');
    try {
      const blob = await shrinkImage(file);
      await uploadImage(`/admin/canteens/${canteenId}/menu-items/${item.id}/image`, blob);
      setFlash(`Photo added to ${item.name}`);
      load();
    } catch (e) { setFlash(`${item.name}: ${e.message}`); }
    finally { setBusyId(null); }
  }

  async function removePhoto(item) {
    if (!window.confirm(`Remove the photo of ${item.name}?`)) return;
    setBusyId(item.id);
    try {
      await api(`/admin/canteens/${canteenId}/menu-items/${item.id}/image`, { method: 'DELETE' });
      load();
    } catch (e) { setFlash(`${item.name}: ${e.message}`); }
    finally { setBusyId(null); }
  }

  async function setStatus(item, status) {
    setBusyId(item.id); setFlash('');
    try {
      await api(`/admin/canteens/${canteenId}/menu-items/${item.id}`, { method: 'PATCH', body: { status } });
      load();
    } catch (e) { setFlash(`${item.name}: ${e.message}`); }
    finally { setBusyId(null); }
  }

  if (!canteens) return <Loading />;
  if (!canteens.length) return <Empty text="Your account isn't linked to a canteen yet." />;

  const items = data ? data.items.filter((i) => showArchived || i.status !== 'ARCHIVED') : [];
  const groups = [];
  const byCat = new Map();
  for (const i of items) {
    const k = i.status === 'ARCHIVED' ? 'Archived' : i.category ? i.category.name : 'No category';
    if (!byCat.has(k)) { byCat.set(k, []); groups.push(k); }
    byCat.get(k).push(i);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{data ? data.canteen.name : ''} · Menu & stock</h1>
        <div className="flex items-center gap-2">
          <CanteenPicker canteens={canteens} value={canteenId} onChange={setCanteenId} />
          {isAdmin && data && (
            <button onClick={() => setEditing({})} className="rounded-lg bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">+ Add item</button>
          )}
        </div>
      </div>

      {isAdmin && data && (
        <Settings canteen={data.canteen} onSaved={(s) => setData({ ...data, canteen: { ...data.canteen, ...s } })} />
      )}

      {flash && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert">{flash}</p>}

      <div className="mt-4">
        <ErrorBox error={error} onRetry={load} />
        {!data && !error && <Loading />}
        {data && items.length === 0 && <Empty text="No menu items yet." />}
        {groups.map((g) => (
          <section key={g} className="mt-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{g}</h2>
            <ul className="mt-2 divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
              {byCat.get(g).map((i) => {
                const left = i.inventory.qtyOnHand - i.inventory.qtyReserved;
                const out = !i.inventory.isAvailable || i.inventory.isPaused || (i.stockMode === 'QUANTITY' && left <= 0);
                return (
                  <li key={i.id} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                    {isAdmin ? (
                      <label className="group relative h-14 w-14 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-dashed border-stone-300 bg-stone-50 text-center text-[10px] leading-tight text-stone-500 hover:border-blue-400" title={i.imageUrl ? 'Change photo' : 'Add photo'}>
                        {i.imageUrl
                          ? <img src={i.imageUrl} alt="" className="h-full w-full object-cover" />
                          : <span className="flex h-full items-center justify-center p-1">+ Photo</span>}
                        <input type="file" accept="image/*" className="sr-only" aria-label={`Photo for ${i.name}`}
                          disabled={busyId === i.id} onChange={(e) => { setPhoto(i, e.target.files[0]); e.target.value = ''; }} />
                      </label>
                    ) : i.imageUrl && <img src={i.imageUrl} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{i.name}</span>
                        <span className="text-sm tabular-nums text-stone-600">{rupees(i.pricePaise)}</span>
                        {i.status === 'DRAFT' && <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs">Draft</span>}
                        {i.status === 'ARCHIVED' && <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs">Archived</span>}
                        {i.status === 'PUBLISHED' && out && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800">Students see: sold out</span>}
                        {i.availableFrom && <span className="text-xs text-stone-500">{i.availableFrom}–{i.availableUntil} only</span>}
                      </div>
                      {i.stockMode === 'QUANTITY' && i.inventory.qtyReserved > 0 && (
                        <p className="mt-0.5 text-xs text-stone-500">{i.inventory.qtyReserved} held for students paying now</p>
                      )}
                      {isAdmin && i.imageUrl && (
                        <button onClick={() => removePhoto(i)} className="mt-0.5 text-xs text-stone-500 hover:text-red-700 hover:underline">Remove photo</button>
                      )}
                    </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      {i.stockMode === 'QUANTITY'
                        ? <QtyEditor item={i} busy={busyId === i.id} onSave={(p) => stock(i, p)} />
                        : <Toggle on={i.inventory.isAvailable} disabled={busyId === i.id} onChange={(v) => stock(i, { isAvailable: v })} label={i.inventory.isAvailable ? 'Available' : 'Sold out'} />}
                      <Toggle on={!i.inventory.isPaused} disabled={busyId === i.id} onChange={(v) => stock(i, { isPaused: !v })} label={i.inventory.isPaused ? 'Paused' : 'Selling'} />
                      {isAdmin && i.status !== 'ARCHIVED' && (
                        <button disabled={busyId === i.id} onClick={() => setStatus(i, i.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED')}
                          className="rounded-md border border-stone-300 px-2.5 py-1 text-sm hover:bg-stone-100">
                          {i.status === 'PUBLISHED' ? 'Hide' : 'Publish'}
                        </button>
                      )}
                      {isAdmin && i.status === 'ARCHIVED' && (
                        <button disabled={busyId === i.id} onClick={() => setStatus(i, 'DRAFT')} className="rounded-md border border-stone-300 px-2.5 py-1 text-sm hover:bg-stone-100">Restore</button>
                      )}
                      {isAdmin && <button onClick={() => setEditing(i)} className="rounded-md border border-stone-300 px-2.5 py-1 text-sm hover:bg-stone-100">Edit</button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {data && data.items.some((i) => i.status === 'ARCHIVED') && (
          <label className="mt-4 flex items-center gap-2 text-sm text-stone-600">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived items
          </label>
        )}
      </div>

      {editing && data && (
        <ItemForm
          canteenId={canteenId}
          item={editing.id ? editing : null}
          categories={data.categories}
          onClose={() => setEditing(null)}
          onSaved={(saved) => { setEditing(null); setFlash(''); load(); setFlash(`${saved.name} saved`); }}
        />
      )}
    </div>
  );
}
