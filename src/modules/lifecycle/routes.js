// Task 7: Order lifecycle (canteen side) + UPI payment verification by staff
const express = require('express');
const { pool, withTransaction } = require('../../db');
const { requireAuth, requireRole, assertCanteenAccess } = require('../../lib/auth');
const { badRequest, conflict, notFound } = require('../../lib/errors');
const { audit } = require('../../lib/audit');
const v = require('../../lib/validate');
const { addHistory } = require('../orders/service');
const { processEvent } = require('../payments/routes');
const { cancelOrder } = require('../orders/cancel');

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
         WHERE o2.canteen_id = $1 AND p.status = 'SUBMITTED') AS verify,
       (SELECT count(*)::int FROM refunds rf JOIN orders o3 ON o3.id = rf.order_id
         WHERE o3.canteen_id = $1 AND rf.status IN ('REQUESTED', 'APPROVED', 'PROCESSING')) AS refunds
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

// POST /admin/orders/:orderId/cancel  { "reason": "Biryani ran out" }
// Canteen admin cancels an order it can't make (before it's ready). A paid order gets a refund.
router.post('/admin/orders/:orderId/cancel', requireAuth, requireRole('CANTEEN_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  const orderId = v.uuid(req.params.orderId, 'orderId');
  const reason = typeof (req.body && req.body.reason) === 'string' ? req.body.reason.trim().slice(0, 200) : '';
  if (!reason) throw badRequest('Give a reason (the student will see it)', { reason: 'required' });
  const o = await pool.query('SELECT canteen_id FROM orders WHERE id = $1', [orderId]);
  if (!o.rows.length) throw notFound('Order not found');
  assertCanteenAccess(req.user, o.rows[0].canteen_id, ['CANTEEN_ADMIN']);
  res.json(await cancelOrder({ orderId, user: req.user, by: 'canteen', reason, ip: req.ip }));
});

// GET /admin/canteens/:canteenId/refunds?status=open|done
router.get('/admin/canteens/:canteenId/refunds', requireAuth, requireRole(...STAFF), async (req, res) => {
  const canteenId = v.intId(req.params.canteenId, 'canteenId');
  assertCanteenAccess(req.user, canteenId);
  const open = req.query.status !== 'done';
  const { rows } = await pool.query(
    `SELECT rf.id, rf.status, rf.amount_paise, rf.reason, rf.created_at, rf.updated_at,
            o.id AS order_id, t.token_code, u.full_name, u.register_number, u.email,
            p.utr, p.method, p.gateway
       FROM refunds rf
       JOIN orders o ON o.id = rf.order_id
       JOIN users u ON u.id = o.student_id
       JOIN payments p ON p.id = rf.payment_id
       LEFT JOIN tokens t ON t.order_id = o.id
      WHERE o.canteen_id = $1 AND rf.status ${open ? "IN ('REQUESTED', 'APPROVED', 'PROCESSING')" : "IN ('COMPLETED', 'REJECTED', 'FAILED')"}
      ORDER BY rf.created_at ${open ? 'ASC' : 'DESC'} LIMIT 100`,
    [canteenId]
  );
  res.json({
    data: rows.map((r) => ({
      refundId: r.id,
      status: r.status,
      amountPaise: r.amount_paise,
      reason: r.reason,
      orderId: r.order_id,
      tokenCode: r.token_code,
      reference: 'CC-' + r.order_id.replace(/-/g, '').slice(0, 8).toUpperCase(),
      studentName: r.full_name,
      registerNumber: r.register_number,
      studentEmail: r.email,
      payment: { method: r.method, utr: r.utr, gateway: r.gateway },
      createdAt: r.created_at,
      updatedAt: r.updated_at
    }))
  });
});

// POST /admin/refunds/:refundId/complete  { "note": "Sent back via GPay" }
// With UPI QR, the canteen admin sends the money back from the canteen's UPI app, then marks it done.
router.post('/admin/refunds/:refundId/complete', requireAuth, requireRole('CANTEEN_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  const refundId = v.uuid(req.params.refundId, 'refundId');
  const note = typeof (req.body && req.body.note) === 'string' ? req.body.note.slice(0, 200) : null;
  const out = await withTransaction(async (client) => {
    const r = await client.query(
      `SELECT rf.*, o.canteen_id, o.student_id FROM refunds rf JOIN orders o ON o.id = rf.order_id WHERE rf.id = $1 FOR UPDATE OF rf`,
      [refundId]);
    if (!r.rows.length) throw notFound('Refund not found');
    const rf = r.rows[0];
    assertCanteenAccess(req.user, rf.canteen_id, ['CANTEEN_ADMIN']);
    if (!['REQUESTED', 'APPROVED', 'PROCESSING'].includes(rf.status)) throw conflict('REFUND_DONE', 'This refund has already been handled');
    await client.query(`UPDATE refunds SET status = 'COMPLETED', approved_by = COALESCE(approved_by, $2), updated_at = now() WHERE id = $1`, [refundId, req.user.id]);
    await client.query(
      `INSERT INTO notifications (user_id, canteen_id, order_id, type, title, body)
       VALUES ($1, $2, $3, 'REFUND_UPDATE', 'Refund sent', $4)`,
      [rf.student_id, rf.canteen_id, rf.order_id, `₹${(rf.amount_paise / 100).toFixed(2)} has been sent back to you.`]);
    await audit(client, { actorId: req.user.id, canteenId: rf.canteen_id, entityType: 'REFUND', entityId: refundId,
      action: 'REFUND_COMPLETED', before: { status: rf.status }, after: { status: 'COMPLETED', note }, ip: req.ip });
    return { refundId, status: 'COMPLETED' };
  });
  res.json(out);
});

module.exports = router;
