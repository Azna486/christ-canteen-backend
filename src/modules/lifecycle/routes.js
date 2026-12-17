// Task 7: Order lifecycle (canteen side) + UPI payment verification by staff
const express = require('express');
const { pool, withTransaction } = require('../../db');
const { requireAuth, requireRole, assertCanteenAccess } = require('../../lib/auth');
const { badRequest, conflict, notFound } = require('../../lib/errors');
const { audit } = require('../../lib/audit');
const v = require('../../lib/validate');
const { addHistory } = require('../orders/service');
const { processEvent } = require('../payments/routes');

const router = express.Router();
const STAFF = ['CANTEEN_ADMIN', 'CANTEEN_STAFF', 'SUPER_ADMIN'];

// Which status may follow which (staff actions only; payment and collection have their own endpoints).
const NEXT = {
  CONFIRMED: ['PREPARING', 'READY'],
  PREPARING: ['READY']
};

const VIEWS = {
  verify: null, // special: payments waiting for staff
  new: ['CONFIRMED'],
  preparing: ['PREPARING'],
  ready: ['READY'],
  done: ['COLLECTED', 'CANCELLED', 'UNCOLLECTED']
};

// GET /admin/canteens/:canteenId/orders?view=verify|new|preparing|ready|done&search=SOU-0042
router.get('/admin/canteens/:canteenId/orders', requireAuth, requireRole(...STAFF), async (req, res) => {
  const canteenId = v.intId(req.params.canteenId, 'canteenId');
  assertCanteenAccess(req.user, canteenId);
  const view = Object.prototype.hasOwnProperty.call(VIEWS, req.query.view) ? req.query.view : 'new';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toUpperCase().slice(0, 20) : '';
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));

  const params = [canteenId];
  let where;
  if (search) {
    params.push(`%${search}%`);
    where = `(t.token_code ILIKE $2 AND t.business_date = (now() AT TIME ZONE 'Asia/Kolkata')::date)`;
  } else if (view === 'verify') {
    where = `EXISTS (SELECT 1 FROM payments px WHERE px.order_id = o.id AND px.status = 'SUBMITTED')`;
  } else {
    params.push(VIEWS[view]);
    where = `o.status = ANY($2::order_status[])` +
      (view === 'done' ? ` AND o.updated_at > now() - interval '1 day'` : '');
  }
  params.push(limit);

  const { rows } = await pool.query(
    `SELECT o.id, o.status, o.total_paise, o.created_at, o.updated_at,
            u.full_name AS student_name, u.register_number,
            t.token_code,
            p.id AS payment_id, p.status AS payment_status, p.utr, p.submitted_at,
            (SELECT json_agg(json_build_object('name', oi.item_name, 'quantity', oi.quantity) ORDER BY oi.id)
               FROM order_items oi WHERE oi.order_id = o.id) AS items
       FROM orders o
       JOIN users u ON u.id = o.student_id
       LEFT JOIN tokens t ON t.order_id = o.id
       LEFT JOIN LATERAL (
         SELECT * FROM payments pp WHERE pp.order_id = o.id
          ORDER BY (pp.status = 'CAPTURED') DESC, (pp.status = 'SUBMITTED') DESC, pp.updated_at DESC LIMIT 1
       ) p ON TRUE
      WHERE o.canteen_id = $1 AND ${where}
      ORDER BY ${view === 'done' ? 'o.updated_at DESC' : view === 'verify' ? 'p.submitted_at ASC' : 'o.created_at ASC'}
      LIMIT $${params.length}`,
    params
  );

  const counts = await pool.query(
    `SELECT
       count(*) FILTER (WHERE o.status = 'CONFIRMED')::int AS new,
       count(*) FILTER (WHERE o.status = 'PREPARING')::int AS preparing,
       count(*) FILTER (WHERE o.status = 'READY')::int AS ready,
       (SELECT count(*)::int FROM payments p JOIN orders o2 ON o2.id = p.order_id
         WHERE o2.canteen_id = $1 AND p.status = 'SUBMITTED') AS verify
     FROM orders o WHERE o.canteen_id = $1`,
    [canteenId]
  );

  res.json({
    data: rows.map((r) => ({
      orderId: r.id,
      tokenCode: r.token_code,
      status: r.status,
      studentName: r.student_name,
      registerNumber: r.register_number,
      items: r.items || [],
      totalPaise: r.total_paise,
      payment: r.payment_id
        ? { paymentId: r.payment_id, status: r.payment_status, utr: r.utr, submittedAt: r.submitted_at,
            reference: 'CC-' + r.id.replace(/-/g, '').slice(0, 8).toUpperCase() }
        : null,
      createdAt: r.created_at,
      updatedAt: r.updated_at
    })),
    counts: counts.rows[0]
  });
});

// PATCH /admin/orders/:orderId/status  { "status": "PREPARING" | "READY" }
router.patch('/admin/orders/:orderId/status', requireAuth, requireRole(...STAFF), async (req, res) => {
  const orderId = v.uuid(req.params.orderId, 'orderId');
  const to = req.body && req.body.status;
  if (!['PREPARING', 'READY'].includes(to)) throw badRequest('status must be PREPARING or READY', { status: 'invalid' });
  const note = typeof req.body.note === 'string' ? req.body.note.slice(0, 200) : null;

  const result = await withTransaction(async (client) => {
    const { rows } = await client.query('SELECT id, canteen_id, student_id, status FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    if (!rows.length) throw notFound('Order not found');
    const o = rows[0];
    assertCanteenAccess(req.user, o.canteen_id);
    if (!(NEXT[o.status] || []).includes(to)) {
      throw conflict('INVALID_STATUS_CHANGE', `Cannot change status from ${o.status} to ${to}`);
    }
    const upd = await client.query(
      'UPDATE orders SET status = $2, updated_at = now() WHERE id = $1 RETURNING updated_at', [orderId, to]);
    await addHistory(client, orderId, o.status, to, req.user.id, note);
    await audit(client, { actorId: req.user.id, canteenId: o.canteen_id, entityType: 'ORDER', entityId: orderId,
      action: 'STATUS_CHANGE', before: { status: o.status }, after: { status: to }, ip: req.ip });
    if (to === 'READY') {
      await client.query(
        `INSERT INTO notifications (user_id, canteen_id, order_id, type, title, body)
         SELECT $1, $2, $3, 'ORDER_READY', 'Your order is ready', 'Show token ' || coalesce(t.token_code, '') || ' at the counter.'
           FROM (SELECT token_code FROM tokens WHERE order_id = $3) t`,
        [o.student_id, o.canteen_id, orderId]
      );
    }
    return { orderId, status: to, updatedAt: upd.rows[0].updated_at };
  });
  res.json(result);
});

// POST /admin/payments/:paymentId/verify  { "approve": true } or { "approve": false, "reason": "..." }
// Staff checked their UPI app for this transaction ID and amount.
router.post('/admin/payments/:paymentId/verify', requireAuth, requireRole(...STAFF), async (req, res) => {
  const paymentId = v.uuid(req.params.paymentId, 'paymentId');
  const approve = req.body && req.body.approve === true;
  const reason = typeof (req.body && req.body.reason) === 'string' ? req.body.reason.slice(0, 200) : '';

  const p = await pool.query(
    `SELECT p.*, o.canteen_id, o.status AS order_status FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.id = $1`,
    [paymentId]
  );
  if (!p.rows.length) throw notFound('Payment not found');
  const pay = p.rows[0];
  assertCanteenAccess(req.user, pay.canteen_id);
  if (pay.status !== 'SUBMITTED') throw conflict('PAYMENT_NOT_PENDING', 'This payment has already been handled');

  if (approve) {
    const outcome = await processEvent({
      gateway: pay.gateway,
      type: 'payment.captured',
      gatewayOrderId: pay.gateway_order_id,
      gatewayPaymentId: pay.utr || `upi_manual_${paymentId.slice(0, 8)}`,
      amountPaise: pay.amount_paise,
      currency: pay.currency,
      method: 'upi',
      verifiedBy: req.user.id
    });
    await audit(pool, { actorId: req.user.id, canteenId: pay.canteen_id, entityType: 'PAYMENT', entityId: paymentId,
      action: 'UPI_VERIFIED', after: { utr: pay.utr, amountPaise: pay.amount_paise, outcome }, ip: req.ip });
    return res.json({ ok: true, outcome });
  }

  await withTransaction(async (client) => {
    const r = await client.query(
      `UPDATE payments SET status = 'FAILED', failure_reason = $2, utr = NULL, verified_by = $3, updated_at = now()
        WHERE id = $1 AND status = 'SUBMITTED' RETURNING id`,
      [paymentId, reason || 'The canteen could not find this payment. Check the transaction ID.', req.user.id]
    );
    if (!r.rows.length) throw conflict('PAYMENT_NOT_PENDING', 'This payment has already been handled');
    await audit(client, { actorId: req.user.id, canteenId: pay.canteen_id, entityType: 'PAYMENT', entityId: paymentId,
      action: 'UPI_REJECTED', before: { utr: pay.utr }, after: { reason }, ip: req.ip });
  });
  res.json({ ok: true, outcome: 'REJECTED' });
});

module.exports = router;
