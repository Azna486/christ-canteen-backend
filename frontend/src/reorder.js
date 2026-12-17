import { api } from './api.js';

// "Order again": puts a past order's items back in the cart at TODAY's prices,
// skipping anything sold out, hidden or no longer on the menu.
export async function reorder(order, cartApi) {
  const menu = await api(`/canteens/${order.canteen.id}/menu`);
  const current = new Map(menu.categories.flatMap((c) => c.items).map((i) => [i.id, i]));
  const lines = [];
  const skipped = [];
  for (const it of order.items) {
    const now = current.get(it.menuItemId);
    if (!now || now.stockStatus === 'SOLD_OUT') { skipped.push(it.name); continue; }
    const max = Math.min(now.maxPerOrder, now.quantityLeft ?? now.maxPerOrder);
    lines.push({ id: now.id, name: now.name, pricePaise: now.pricePaise, maxPerOrder: now.maxPerOrder, quantity: Math.min(it.quantity, max) });
  }
  if (cartApi.lines.length && !window.confirm('Replace what is in your cart now with this order?')) return null;
  cartApi.replace(menu.canteen, lines);
  return { added: lines.length, skipped };
}
