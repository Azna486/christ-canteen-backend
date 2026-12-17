// Task 6: Token lookup and one-time collection
const express = require('express');
const { pool, withTransaction } = require('../../db');
const { requireAuth, requireRole, assertCanteenAccess } = require('../../lib/auth');
const { badRequest, conflict, notFound } = require('../../lib/errors');
const { audit } = require('../../lib/audit');
const v = require('../../lib/validate');
const { addHistory } = require('../orders/service');

const router = express.Router();
const STAFF = ['CANTEEN_ADMIN', 'CANTEEN_STAFF', 'SUPER_ADMIN'];

// POST /admin/canteens/:canteenId/tokens/validate  { "tokenCode": "SOU-0042" } or { "qrValue": "..." }
router.post('/admin/canteens/:canteenId/tokens/validate', requireAuth, requireRole(...STAFF), async (req, res) => {
  const canteenId = v.intId(req.params.canteenId, 'canteenId');
  assertCanteenAccess(req.user, canteenId);
  const body = req.body || {};
  let row;
  if (typeof body.qrValue === 'string' && /^[0-9a-f]{32}$/.test(body.qrValue)) {
    ({ rows: [row] } = await pool.query(
      `SELECT t.*, (t.business_date = (now() AT TIME ZONE 'Asia/Kolkata')::date) AS is_today FROM tokens t WHERE t.qr_secret = $1`,
      [body.qrValue]));
  } else if (typeof body.tokenCode === 'string' && body.tokenCode.trim()) {
    // Typed codes are matched against TODAY's tokens for this canteen only.
    let code = body.tokenCode.trim().toUpperCase().replace(/\s/g, '');
    if (/^\d{1,4}$/.test(code)) {
      const c = await pool.query('SELECT code FROM canteens WHERE id = $1', [canteenId]);
      code = `${c.rows[0].code}-${code.padStart(4, '0')}`;
    }
    ({ rows: [row] } = await pool.query(
      `SELECT t.*, TRUE AS is_today FROM tokens t
        WHERE t.canteen_id = $1 AND t.token_code = $2 AND t.business_date = (now() AT TIME ZONE 'Asia/Kolkata')::date`,
      [canteenId, code]));
  } else {
    throw badRequest('Enter a token code', { tokenCode: 'required' });
  }
  if (!row) throw notFound('No order with that token today');

  const o = await pool.query(
    `SELECT o.id, o.status, o.canteen_id, o.collected_at, u.full_name, u.register_number,
            (SELECT json_agg(json_build_object('name', oi.item_name, 'quantity', oi.quantity) ORDER BY oi.id)
               FROM order_items oi WHERE oi.order_id = o.id) AS items
       FROM orders o JOIN users u ON u.id = o.student_id WHERE o.id = $1`,
    [row.order_id]);
  const order = o.rows[0];

  let reason = null;
  if (order.canteen_id !== canteenId) reason = 'WRONG_CANTEEN';
  else if (!row.is_today) reason = 'NOT_TODAY';
  else if (order.status === 'COLLECTED') reason = 'ALREADY_COLLECTED';
  else if (order.status !== 'READY') reason = `NOT_READY_${order.status}`;

  res.json({
    valid: order.canteen_id === canteenId,
    canCollect: reason === null,
    reason,
    orderId: order.id,
    tokenCode: row.token_code,
    businessDate: row.business_date,
    status: order.status,
    studentName: order.full_name,
    registerNumber: order.register_number,
    items: order.items || [],
    collectedAt: order.collected_at
  });
});

// POST /admin/canteens/:canteenId/tokens/collect  { "orderId": "..." }
// One atomic change: works exactly once, even if two staff press at the same moment.
router.post('/admin/canteens/:canteenId/tokens/collect', requireAuth, requireRole(...STAFF), async (req, res) => {
  const canteenId = v.intId(req.params.canteenId, 'canteenId');
  assertCanteenAccess(req.user, canteenId);
  const orderId = v.uuid(req.body && req.body.orderId, 'orderId');

  const out = await withTransaction(async (client) => {
    const r = await client.query(
      `UPDATE orders SET status = 'COLLECTED', collected_at = now(), collected_by = $3, updated_at = now()
        WHERE id = $1 AND canteen_id = $2 AND status = 'READY'
        RETURNING collected_at`,
      [orderId, canteenId, req.user.id]
    );
    if (r.rows.length) {
      await addHistory(client, orderId, 'READY', 'COLLECTED', req.user.id, 'Handed over at counter');
      await audit(client, { actorId: req.user.id, canteenId, entityType: 'ORDER', entityId: orderId,
        action: 'COLLECTED', ip: req.ip });
      return { orderId, status: 'COLLECTED', collectedAt: r.rows[0].collected_at };
    }
    const cur = await client.query('SELECT status, canteen_id, collected_at FROM orders WHERE id = $1', [orderId]);
    if (!cur.rows.length || cur.rows[0].canteen_id !== canteenId) throw notFound('Order not found');
    if (cur.rows[0].status === 'COLLECTED') {
      const at = new Date(cur.rows[0].collected_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
      throw conflict('ALREADY_COLLECTED', `This order was already collected at ${at}`);
    }
    throw conflict('NOT_READY', `This order is ${cur.rows[0].status.toLowerCase().replace('_', ' ')}, not ready yet`);
  });
  res.json(out);
});

module.exports = router;
