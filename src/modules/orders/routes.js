// Task 4: Cart, checkout and order processing (student side)
const express = require('express');
const { pool, withTransaction } = require('../../db');
const { requireAuth, requireRole } = require('../../lib/auth');
const { AppError, badRequest, conflict, notFound } = require('../../lib/errors');
const v = require('../../lib/validate');
const { RESERVATION_MINUTES, addHistory, loadOrder } = require('./service');
const { cancelOrder } = require('./cancel');
const { queueInfo } = require('./queue');

const router = express.Router();

const MAX_LINES = 20;
const MAX_PENDING_PER_STUDENT = 3; // stops one student holding lots of stock unpaid

function parseItems(body) {
  if (!body || typeof body !== 'object') throw badRequest('Request body is missing');
  const canteenId = v.intId(body.canteenId, 'canteenId');
  if (!Array.isArray(body.items) || body.items.length === 0) {
    throw badRequest('Your cart is empty', { items: 'required' });
  }
  if (body.items.length > MAX_LINES) throw badRequest(`At most ${MAX_LINES} different items per order`);
  const seen = new Set();
  const items = body.items.map((it, idx) => {
    const key = `items[${idx}]`;
    if (!it || typeof it !== 'object') throw badRequest('Invalid item', { [key]: 'invalid' });
    const menuItemId = v.intId(it.menuItemId, `${key}.menuItemId`);
    const quantity = Number(it.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) throw badRequest('Quantity must be at least 1', { [key]: 'quantity' });
    const expected = it.expectedPricePaise == null ? null : Number(it.expectedPricePaise);
    if (expected != null && (!Number.isInteger(expected) || expected < 0)) throw badRequest('Invalid price', { [key]: 'expectedPricePaise' });
    if (seen.has(menuItemId)) throw badRequest('The same item appears twice', { [key]: 'duplicate' });
    seen.add(menuItemId);
    return { idx, menuItemId, quantity, expected };
  });
  return { canteenId, items };
}

function idempotencyKey(req) {
  const k = req.get('idempotency-key');
  if (!k || !/^[A-Za-z0-9_-]{8,100}$/.test(k)) {
    throw badRequest('Idempotency-Key header is required', { 'Idempotency-Key': 'required' });
  }
  return k;
}

async function existingOrder(studentId, key) {
  const { rows } = await pool.query(
    'SELECT id FROM orders WHERE student_id = $1 AND idempotency_key = $2', [studentId, key]
  );
  return rows.length ? rows[0].id : null;
}

// POST /orders: create an order from the cart and hold the stock
router.post('/', requireAuth, requireRole('STUDENT'), async (req, res) => {
  const key = idempotencyKey(req);
  const studentId = req.user.id;

  // Same key again (double-click / retry) → same order, nothing new created.
  const prior = await existingOrder(studentId, key);
  if (prior) return res.status(200).json(await loadOrder(prior));

  const { canteenId, items } = parseItems(req.body);

  let orderId;
  try {
    orderId = await withTransaction(async (client) => {
      const c = await client.query(
        `SELECT id, accepting_orders, is_active,
                (now() AT TIME ZONE 'Asia/Kolkata')::time BETWEEN opens_at AND closes_at AS open_now
           FROM canteens WHERE id = $1`,
        [canteenId]
      );
      if (!c.rows.length || !c.rows[0].is_active) throw notFound('Canteen not found');
      if (!c.rows[0].accepting_orders || !c.rows[0].open_now) {
        throw conflict('CANTEEN_CLOSED', 'This canteen is not taking orders right now');
      }

      const pending = await client.query(
        `SELECT count(*)::int AS n FROM orders WHERE student_id = $1 AND status = 'PENDING_PAYMENT'`,
        [studentId]
      );
      if (pending.rows[0].n >= MAX_PENDING_PER_STUDENT) {
        throw new AppError(429, 'TOO_MANY_REQUESTS', 'You have unpaid orders. Pay for them or wait a few minutes.');
      }

      // Lock the inventory rows (in id order, so two checkouts can't deadlock).
      const ids = items.map((i) => i.menuItemId);
      const { rows } = await client.query(
        `SELECT mi.id, mi.name, mi.price_paise, mi.status, mi.stock_mode, mi.max_per_order,
                (mi.available_from IS NULL OR (now() AT TIME ZONE 'Asia/Kolkata')::time
                   BETWEEN mi.available_from AND mi.available_until) AS in_window,
                i.is_available, i.is_paused, i.qty_on_hand, i.qty_reserved
           FROM menu_items mi JOIN inventory i ON i.menu_item_id = mi.id
          WHERE mi.id = ANY($1::int[]) AND mi.canteen_id = $2
          ORDER BY mi.id
          FOR UPDATE OF i`,
        [ids, canteenId]
      );
      const byId = new Map(rows.map((r) => [r.id, r]));

      const unavailable = {}, soldOut = {}, priceChanged = {}, tooMany = {};
      for (const it of items) {
        const k = `items[${it.idx}]`;
        const r = byId.get(it.menuItemId);
        if (!r || r.status !== 'PUBLISHED' || !r.in_window || r.is_paused || !r.is_available) {
          unavailable[k] = { menuItemId: it.menuItemId, name: r ? r.name : null };
          continue;
        }
        if (it.quantity > r.max_per_order) {
          tooMany[k] = { menuItemId: it.menuItemId, name: r.name, maxPerOrder: r.max_per_order };
        }
        if (r.stock_mode === 'QUANTITY') {
          const left = r.qty_on_hand - r.qty_reserved;
          if (left < it.quantity) soldOut[k] = { menuItemId: it.menuItemId, name: r.name, available: Math.max(0, left) };
        }
        if (it.expected != null && it.expected !== r.price_paise) {
          priceChanged[k] = { menuItemId: it.menuItemId, name: r.name, currentPricePaise: r.price_paise };
        }
      }

      if (Object.keys(unavailable).length) {
        const names = Object.values(unavailable).map((x) => x.name).filter(Boolean);
        throw conflict('ITEM_UNAVAILABLE',
          names.length ? `${names.join(', ')} ${names.length > 1 ? 'are' : 'is'} not available right now` : 'Some items are not available',
          unavailable);
      }
      if (Object.keys(tooMany).length) {
        const x = Object.values(tooMany)[0];
        throw new AppError(400, 'QUANTITY_LIMIT_EXCEEDED', `You can order at most ${x.maxPerOrder} ${x.name} at a time`, tooMany);
      }
      if (Object.keys(soldOut).length) {
        const x = Object.values(soldOut)[0];
        throw conflict('ITEM_SOLD_OUT',
          x.available ? `Only ${x.available} ${x.name} left` : `${x.name} is sold out`, soldOut);
      }
      if (Object.keys(priceChanged).length) {
        throw conflict('PRICE_CHANGED', 'Some prices have changed. Please review your cart.', priceChanged);
      }

      // Hold the stock for quantity-tracked items.
      for (const it of items) {
        const r = byId.get(it.menuItemId);
        if (r.stock_mode === 'QUANTITY') {
          await client.query(
            'UPDATE inventory SET qty_reserved = qty_reserved + $1, updated_at = now() WHERE menu_item_id = $2',
            [it.quantity, it.menuItemId]
          );
        }
      }

      // Total is always calculated here, from the database prices.
      const total = items.reduce((s, it) => s + byId.get(it.menuItemId).price_paise * it.quantity, 0);

      const o = await client.query(
        `INSERT INTO orders (canteen_id, student_id, status, total_paise, idempotency_key, reservation_expires_at)
         VALUES ($1, $2, 'PENDING_PAYMENT', $3, $4, now() + make_interval(mins => $5))
         RETURNING id`,
        [canteenId, studentId, total, key, RESERVATION_MINUTES]
      );
      const id = o.rows[0].id;

      for (const it of items) {
        const r = byId.get(it.menuItemId);
        await client.query(
          `INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price_paise, quantity)
           VALUES ($1, $2, $3, $4, $5)`,
          [id, it.menuItemId, r.name, r.price_paise, it.quantity]
        );
      }
      await addHistory(client, id, null, 'PENDING_PAYMENT', studentId, 'Order placed');
      return id;
    });
  } catch (err) {
    // Two identical requests at the same instant: the second one loses the
    // unique-key race and simply returns the first one's order.
    if (err.code === '23505' && /idempotency/.test(err.constraint || err.detail || '')) {
      const again = await existingOrder(studentId, key);
      if (again) return res.status(200).json(await loadOrder(again));
    }
    throw err;
  }

  res.status(201).json(await loadOrder(orderId));
});

// GET /orders?status=active|history
router.get('/', requireAuth, async (req, res) => {
  const which = req.query.status === 'history' ? 'history' : 'active';
  const statuses = which === 'active'
    ? ['PENDING_PAYMENT', 'CONFIRMED', 'PREPARING', 'READY']
    : ['COLLECTED', 'CANCELLED', 'EXPIRED', 'UNCOLLECTED'];
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const page = Math.max(1, Number(req.query.page) || 1);
  const { rows } = await pool.query(
    `SELECT o.id, o.status, o.total_paise, o.created_at, o.reservation_expires_at,
            c.id AS canteen_id, c.code AS canteen_code, c.name AS canteen_name,
            t.token_code, count(*) OVER()::int AS total_count,
            (SELECT string_agg(oi.quantity || ' × ' || oi.item_name, ', ' ORDER BY oi.id)
               FROM order_items oi WHERE oi.order_id = o.id) AS summary
       FROM orders o
       JOIN canteens c ON c.id = o.canteen_id
       LEFT JOIN tokens t ON t.order_id = o.id
      WHERE o.student_id = $1 AND o.status = ANY($2::order_status[])
      ORDER BY o.created_at DESC
      LIMIT $3 OFFSET $4`,
    [req.user.id, statuses, limit, (page - 1) * limit]
  );
  res.json({
    data: rows.map((r) => ({
      orderId: r.id,
      status: r.status,
      canteen: { id: r.canteen_id, code: r.canteen_code, name: r.canteen_name },
      summary: r.summary,
      totalPaise: r.total_paise,
      tokenCode: r.token_code,
      reservationExpiresAt: r.status === 'PENDING_PAYMENT' ? r.reservation_expires_at : null,
      createdAt: r.created_at
    })),
    page,
    limit,
    total: rows.length ? rows[0].total_count : 0
  });
});

// POST /orders/:orderId/cancel: student cancels before preparation starts
router.post('/:orderId/cancel', requireAuth, requireRole('STUDENT'), async (req, res) => {
  const orderId = v.uuid(req.params.orderId, 'orderId');
  res.json(await cancelOrder({ orderId, user: req.user, by: 'student', ip: req.ip }));
});

// GET /orders/:orderId (a student can only see their own; others get 404)
router.get('/:orderId', requireAuth, async (req, res) => {
  const orderId = v.uuid(req.params.orderId, 'orderId');
  const order = await loadOrder(orderId);
  if (!order || order.studentId !== req.user.id) throw notFound('Order not found');
  if (['CONFIRMED', 'PREPARING'].includes(order.status)) {
    order.queue = await queueInfo(order.canteen.id, { confirmedBefore: order.confirmedAt, excludeOrderId: order.orderId });
  }
  res.json(order);
});

module.exports = router;
