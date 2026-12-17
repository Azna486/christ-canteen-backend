// End-to-end test of the whole order flow, against the RUNNING backend.
//
//   1. Start the backend:   npm run dev
//   2. In another terminal: npm test
//
// It uses the test accounts from the seed data and creates its own test
// item, so it doesn't depend on (or disturb) the normal menu. Safe to rerun.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

const API = process.env.API_URL || 'http://localhost:4000/api/v1';
const ACCOUNTS = {
  student1: 'student1@test.christuniversity.in',
  student2: 'student2@test.christuniversity.in',
  admin: 'admin.south@test.christuniversity.in',
  staff: 'staff.south@test.christuniversity.in'
};
const CANTEEN = 1; // South Canteen

const s = {}; // shared state between steps

async function call(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  return { status: res.status, data };
}
const order = (token, items, key = crypto.randomUUID()) =>
  call('POST', '/orders', { token, body: { canteenId: CANTEEN, items }, headers: { 'Idempotency-Key': key } });

test('backend and database are up', async () => {
  let r;
  try {
    r = await call('GET', '/health');
  } catch {
    console.error(`\n  ✖ Can't reach the backend at ${API}.\n    Start it first in another terminal with:  npm run dev\n`);
    process.exit(1);
  }
  assert.equal(r.status, 200, 'Is the backend running? Start it with npm run dev');
  assert.equal(r.data.status, 'ok');
});

test('test accounts can log in', async () => {
  for (const [name, email] of Object.entries(ACCOUNTS)) {
    const r = await call('POST', '/auth/login', { body: { email } });
    assert.equal(r.status, 200, `${name} login failed: ${JSON.stringify(r.data)}`);
    s[name] = r.data.token;
  }
});

test('protected data needs the right role and canteen', async () => {
  assert.equal((await call('GET', '/canteens')).status, 401, 'no login → 401');
  assert.equal((await call('GET', `/admin/canteens/${CANTEEN}/orders`, { token: s.student1 })).status, 403, 'student → staff queue');
  assert.equal((await call('PATCH', `/admin/canteens/${CANTEEN}/settings`, { token: s.staff, body: { acceptingOrders: true } })).status, 403, 'staff → settings');
  assert.equal((await call('GET', '/orders/00000000-0000-0000-0000-000000000000', { token: s.student1 })).status, 404);
});

test('setup: canteen open, test item with 2 plates', async () => {
  const m = await call('GET', `/admin/canteens/${CANTEEN}/menu-items`, { token: s.admin });
  assert.equal(m.status, 200);
  s.hours = { opensAt: m.data.canteen.opensAt, closesAt: m.data.canteen.closesAt, acceptingOrders: m.data.canteen.acceptingOrders };
  // Open all day while testing (restored at the end).
  const set = await call('PATCH', `/admin/canteens/${CANTEEN}/settings`, { token: s.admin, body: { opensAt: '00:00', closesAt: '23:59', acceptingOrders: true } });
  assert.equal(set.status, 200);

  const item = await call('POST', `/admin/canteens/${CANTEEN}/menu-items`, {
    token: s.admin,
    body: { name: `E2E Test Laddu ${Date.now()}`, pricePaise: 1500, stockMode: 'QUANTITY', qtyOnHand: 2, maxPerOrder: 2, status: 'PUBLISHED', isVeg: true }
  });
  assert.equal(item.status, 201, JSON.stringify(item.data));
  s.item = item.data;
});

test('students see the item with 2 left', async () => {
  const r = await call('GET', `/canteens/${CANTEEN}/menu`, { token: s.student1 });
  const all = r.data.categories.flatMap((c) => c.items);
  const it = all.find((i) => i.id === s.item.id);
  assert.ok(it, 'test item should be on the menu');
  assert.equal(it.quantityLeft, 2);
  assert.equal(it.stockStatus, 'LOW_STOCK');
});

test('per-order limit is enforced', async () => {
  const r = await order(s.student1, [{ menuItemId: s.item.id, quantity: 3 }]);
  assert.equal(r.status, 400);
  assert.equal(r.data.error.code, 'QUANTITY_LIMIT_EXCEEDED');
});

test('two students racing for the last 2 plates: exactly one wins', async () => {
  const [a, b] = await Promise.all([
    order(s.student1, [{ menuItemId: s.item.id, quantity: 2, expectedPricePaise: 1500 }], s.key1 = crypto.randomUUID()),
    order(s.student2, [{ menuItemId: s.item.id, quantity: 2, expectedPricePaise: 1500 }])
  ]);
  const statuses = [a.status, b.status].sort();
  assert.deepEqual(statuses, [201, 409], `got ${statuses}`);
  const winner = a.status === 201 ? a : b;
  const loser = a.status === 201 ? b : a;
  assert.equal(loser.data.error.code, 'ITEM_SOLD_OUT');
  s.order = winner.data;
  s.buyer = a.status === 201 ? s.student1 : s.student2;
  s.other = a.status === 201 ? s.student2 : s.student1;
  s.buyerKey = a.status === 201 ? s.key1 : null;
  assert.equal(s.order.totalPaise, 3000, 'total is calculated by the server');
});

test('repeating the same checkout does not create a second order', async () => {
  if (!s.buyerKey) return; // student2 won the race; key not tracked
  const r = await order(s.buyer, [{ menuItemId: s.item.id, quantity: 2 }], s.buyerKey);
  assert.equal(r.status, 200);
  assert.equal(r.data.orderId, s.order.orderId);
});

test('another student cannot see this order', async () => {
  const r = await call('GET', `/orders/${s.order.orderId}`, { token: s.other });
  assert.equal(r.status, 404);
});

test('UPI payment: student enters transaction ID, staff confirm, token issued', async (t) => {
  const start = await call('POST', `/orders/${s.order.orderId}/payment`, { token: s.buyer });
  assert.equal(start.status, 200, JSON.stringify(start.data));
  if (start.data.gateway !== 'UPI_QR') {
    t.skip(`PAYMENT_GATEWAY is ${start.data.gateway}, not UPI_QR`);
    return;
  }
  assert.ok(start.data.upi.link.startsWith('upi://pay?pa='));
  assert.ok(start.data.upi.link.includes('am=30.00'), 'UPI link carries the exact amount');

  const before = await call('GET', `/orders/${s.order.orderId}`, { token: s.buyer });
  assert.equal(before.data.token, null, 'no token before payment is verified');

  const noId = await call('POST', `/orders/${s.order.orderId}/payment/submitted`, { token: s.buyer, body: {} });
  assert.equal(noId.status, 400, 'transaction ID is required');
  const utr = String(Date.now()).slice(-12).padStart(12, '4');
  const sub = await call('POST', `/orders/${s.order.orderId}/payment/submitted`, { token: s.buyer, body: { utr } });
  assert.equal(sub.status, 200);

  const q = await call('GET', `/admin/canteens/${CANTEEN}/orders?view=verify`, { token: s.staff });
  const row = q.data.data.find((o) => o.orderId === s.order.orderId);
  assert.ok(row, 'order is in the staff "To verify" list');

  const ok = await call('POST', `/admin/payments/${row.payment.paymentId}/verify`, { token: s.staff, body: { approve: true } });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.outcome, 'CONFIRMED');
  const again = await call('POST', `/admin/payments/${row.payment.paymentId}/verify`, { token: s.staff, body: { approve: true } });
  assert.equal(again.status, 409, 'cannot verify twice');

  const after = await call('GET', `/orders/${s.order.orderId}`, { token: s.buyer });
  assert.equal(after.data.status, 'CONFIRMED');
  assert.match(after.data.token.code, /^SOU-\d{4}$/);
  s.token = after.data.token.code;
});

test('staff move the order to Ready; status rules are enforced', async (t) => {
  if (!s.token) { t.skip('payment step was skipped'); return; }
  const bad = await call('POST', `/admin/canteens/${CANTEEN}/tokens/collect`, { token: s.staff, body: { orderId: s.order.orderId } });
  assert.equal(bad.status, 409, 'cannot hand over before Ready');
  assert.equal((await call('PATCH', `/admin/orders/${s.order.orderId}/status`, { token: s.staff, body: { status: 'PREPARING' } })).status, 200);
  assert.equal((await call('PATCH', `/admin/orders/${s.order.orderId}/status`, { token: s.staff, body: { status: 'READY' } })).status, 200);
  const back = await call('PATCH', `/admin/orders/${s.order.orderId}/status`, { token: s.staff, body: { status: 'PREPARING' } });
  assert.equal(back.status, 409, 'cannot go backwards');
});

test('token is handed over exactly once, even with simultaneous taps', async (t) => {
  if (!s.token) { t.skip('payment step was skipped'); return; }
  const v = await call('POST', `/admin/canteens/${CANTEEN}/tokens/validate`, { token: s.staff, body: { tokenCode: s.token } });
  assert.equal(v.status, 200);
  assert.equal(v.data.canCollect, true);

  const taps = await Promise.all([1, 2, 3].map(() =>
    call('POST', `/admin/canteens/${CANTEEN}/tokens/collect`, { token: s.staff, body: { orderId: s.order.orderId } })));
  assert.deepEqual(taps.map((r) => r.status).sort(), [200, 409, 409]);

  const v2 = await call('POST', `/admin/canteens/${CANTEEN}/tokens/validate`, { token: s.staff, body: { tokenCode: s.token } });
  assert.equal(v2.data.canCollect, false);
  assert.equal(v2.data.reason, 'ALREADY_COLLECTED');
});

test('stock ends at exactly 0 sold-out, nothing left held', async (t) => {
  if (!s.token) { t.skip('payment step was skipped'); return; }
  const m = await call('GET', `/admin/canteens/${CANTEEN}/menu-items`, { token: s.admin });
  const it = m.data.items.find((i) => i.id === s.item.id);
  assert.equal(it.inventory.qtyOnHand, 0);
  assert.equal(it.inventory.qtyReserved, 0);
});

test('cleanup: archive test item, restore canteen hours', async () => {
  if (s.item) {
    const r = await call('PATCH', `/admin/canteens/${CANTEEN}/menu-items/${s.item.id}`, { token: s.admin, body: { status: 'ARCHIVED' } });
    assert.equal(r.status, 200);
  }
  if (s.hours) {
    const r = await call('PATCH', `/admin/canteens/${CANTEEN}/settings`, { token: s.admin, body: s.hours });
    assert.equal(r.status, 200);
  }
});
