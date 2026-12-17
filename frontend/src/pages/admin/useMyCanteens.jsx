import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';

// Canteens this user can manage (Super Admin: all of them).
export default function useMyCanteens() {
  const { user, hasRole } = useAuth();
  const [list, setList] = useState(null);
  useEffect(() => {
    if (hasRole('SUPER_ADMIN')) {
      api('/canteens').then((d) => setList(d.data.map((c) => ({ id: c.id, name: c.name, code: c.code })))).catch(() => setList([]));
    } else {
      const seen = new Map();
      user.roles.filter((r) => r.canteenId).forEach((r) => seen.set(r.canteenId, { id: r.canteenId, name: r.canteenName, code: r.canteenCode }));
      setList([...seen.values()]);
    }
  }, [user, hasRole]);
  return list;
}

// Remembers the chosen canteen across the Orders and Menu pages.
const KEY = 'canteen_admin_selected';
export function useSelectedCanteen(canteens) {
  const [id, setId] = useState(() => { try { return Number(sessionStorage.getItem(KEY)) || null; } catch { return null; } });
  useEffect(() => {
    if (canteens && canteens.length && !canteens.some((c) => c.id === id)) setId(canteens[0].id);
  }, [canteens, id]);
  useEffect(() => { try { if (id) sessionStorage.setItem(KEY, String(id)); } catch { /* storage blocked */ } }, [id]);
  return [id, setId];
}

export function CanteenPicker({ canteens, value, onChange }) {
  if (!canteens || canteens.length < 2) return null;
  return (
    <select value={value || ''} onChange={(e) => onChange(Number(e.target.value))}
      className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm" aria-label="Canteen">
      {canteens.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}
