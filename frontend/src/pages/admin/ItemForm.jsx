import { useState } from 'react';
import { api } from '../../api.js';

const toRupees = (p) => (p == null ? '' : (p / 100).toFixed(2).replace(/\.00$/, ''));

// Add / edit a menu item (canteen admin only).
export default function ItemForm({ canteenId, item, categories, onClose, onSaved }) {
  const editing = !!item;
  const [cats, setCats] = useState(categories);
  const [f, setF] = useState(() => ({
    name: item?.name || '',
    description: item?.description || '',
    categoryId: item?.category?.id ?? (categories[0]?.id ?? ''),
    price: toRupees(item?.pricePaise),
    isVeg: item ? (item.isVeg == null ? '' : String(item.isVeg)) : 'true',
    stockMode: item?.stockMode || 'QUANTITY',
    qtyOnHand: '20',
    lowStockThreshold: String(item?.inventory?.lowStockThreshold ?? 5),
    maxPerOrder: String(item?.maxPerOrder ?? 5),
    timed: !!item?.availableFrom,
    availableFrom: item?.availableFrom || '08:00',
    availableUntil: item?.availableUntil || '11:00',
    status: item?.status || 'PUBLISHED'
  }));
  const [newCat, setNewCat] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function addCategory() {
    if (!newCat.trim()) return;
    try {
      const c = await api(`/admin/canteens/${canteenId}/categories`, { method: 'POST', body: { name: newCat.trim() } });
      setCats([...cats, c]);
      setF({ ...f, categoryId: c.id });
      setNewCat('');
    } catch (e) { setError(e.message); }
  }

  async function save(e) {
    e.preventDefault();
    setError(''); setFieldErrors({});
    const pricePaise = Math.round(Number(f.price) * 100);
    if (!Number.isFinite(pricePaise) || pricePaise < 100) { setFieldErrors({ pricePaise: 1 }); setError('Enter a price of at least ₹1'); return; }
    const body = {
      name: f.name,
      description: f.description || null,
      categoryId: f.categoryId === '' ? null : Number(f.categoryId),
      pricePaise,
      isVeg: f.isVeg === '' ? null : f.isVeg === 'true',
      stockMode: f.stockMode,
      maxPerOrder: Number(f.maxPerOrder),
      availableFrom: f.timed ? f.availableFrom : null,
      availableUntil: f.timed ? f.availableUntil : null,
      status: f.status
    };
    if (!editing) {
      body.qtyOnHand = f.stockMode === 'QUANTITY' ? Number(f.qtyOnHand) : 0;
      body.lowStockThreshold = Number(f.lowStockThreshold);
    }
    setBusy(true);
    try {
      const saved = editing
        ? await api(`/admin/canteens/${canteenId}/menu-items/${item.id}`, { method: 'PATCH', body })
        : await api(`/admin/canteens/${canteenId}/menu-items`, { method: 'POST', body });
      onSaved(saved);
    } catch (err) {
      setError(err.message);
      setFieldErrors(err.fields || {});
    } finally {
      setBusy(false);
    }
  }

  const input = (k) => `w-full rounded-lg border px-3 py-2 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 ${fieldErrors[k] ? 'border-red-500' : 'border-stone-300'}`;
  const label = 'block text-sm font-medium';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="item-form-title">
      <form onSubmit={save} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <h2 id="item-form-title" className="text-lg font-semibold">{editing ? `Edit ${item.name}` : 'Add menu item'}</h2>

        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="f-name" className={label}>Name</label>
            <input id="f-name" required maxLength={80} value={f.name} onChange={set('name')} className={input('name')} />
          </div>
          <div>
            <label htmlFor="f-desc" className={label}>Description <span className="font-normal text-stone-500">(optional)</span></label>
            <input id="f-desc" maxLength={300} value={f.description} onChange={set('description')} className={input('description')} placeholder="e.g. 2 pieces with chutney" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="f-price" className={label}>Price (₹)</label>
              <input id="f-price" required inputMode="decimal" value={f.price} onChange={set('price')} className={input('pricePaise')} placeholder="45" />
            </div>
            <div>
              <label htmlFor="f-veg" className={label}>Type</label>
              <select id="f-veg" value={f.isVeg} onChange={set('isVeg')} className={input('isVeg')}>
                <option value="true">Veg</option>
                <option value="false">Non-veg</option>
                <option value="">Not shown</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="f-cat" className={label}>Category</label>
            <select id="f-cat" value={f.categoryId} onChange={set('categoryId')} className={input('categoryId')}>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value="">No category</option>
            </select>
            <div className="mt-2 flex gap-2">
              <input aria-label="New category name" value={newCat} onChange={(e) => setNewCat(e.target.value)} maxLength={40} placeholder="New category name" className="min-w-0 flex-1 rounded-lg border border-stone-300 px-3 py-1.5 text-sm" />
              <button type="button" onClick={addCategory} className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-100">Add category</button>
            </div>
          </div>

          <fieldset>
            <legend className={label}>Stock</legend>
            <div className="mt-1 flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" name="mode" value="QUANTITY" checked={f.stockMode === 'QUANTITY'} onChange={set('stockMode')} /> Count plates</label>
              <label className="flex items-center gap-2"><input type="radio" name="mode" value="AVAILABILITY" checked={f.stockMode === 'AVAILABILITY'} onChange={set('stockMode')} /> Just available / sold out</label>
            </div>
          </fieldset>
          <div className="grid grid-cols-3 gap-3">
            {!editing && f.stockMode === 'QUANTITY' && (
              <div>
                <label htmlFor="f-qty" className={label}>Plates now</label>
                <input id="f-qty" type="number" min="0" value={f.qtyOnHand} onChange={set('qtyOnHand')} className={input('qtyOnHand')} />
              </div>
            )}
            {!editing && f.stockMode === 'QUANTITY' && (
              <div>
                <label htmlFor="f-low" className={label}>"Low" below</label>
                <input id="f-low" type="number" min="0" value={f.lowStockThreshold} onChange={set('lowStockThreshold')} className={input('lowStockThreshold')} />
              </div>
            )}
            <div>
              <label htmlFor="f-max" className={label}>Max per order</label>
              <input id="f-max" type="number" min="1" max="20" value={f.maxPerOrder} onChange={set('maxPerOrder')} className={input('maxPerOrder')} />
            </div>
          </div>

          <div>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={f.timed} onChange={set('timed')} /> Only sell at certain times (e.g. breakfast)
            </label>
            {f.timed && (
              <div className="mt-2 flex items-center gap-2 text-sm">
                <input type="time" aria-label="From" value={f.availableFrom} onChange={set('availableFrom')} className="rounded-lg border border-stone-300 px-2 py-1.5" />
                <span>to</span>
                <input type="time" aria-label="Until" value={f.availableUntil} onChange={set('availableUntil')} className="rounded-lg border border-stone-300 px-2 py-1.5" />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="f-status" className={label}>Show to students?</label>
            <select id="f-status" value={f.status} onChange={set('status')} className={input('status')}>
              <option value="PUBLISHED">Yes, on the menu</option>
              <option value="DRAFT">No, save as draft</option>
              {editing && <option value="ARCHIVED">No, archive (remove from menu)</option>}
            </select>
          </div>
        </div>

        {error && <p className="mt-4 text-sm text-red-700" role="alert">{error}</p>}
        <div className="mt-5 flex gap-2">
          <button type="submit" disabled={busy} className="flex-1 rounded-xl bg-blue-900 px-4 py-2.5 font-medium text-white hover:bg-blue-800 disabled:opacity-60">
            {busy ? 'Saving…' : editing ? 'Save changes' : 'Add item'}
          </button>
          <button type="button" onClick={onClose} className="rounded-xl border border-stone-300 px-4 py-2.5 hover:bg-stone-100">Cancel</button>
        </div>
      </form>
    </div>
  );
}
