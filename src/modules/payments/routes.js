// Task 5: Payment gateway integration
const crypto = require('crypto');
const express = require('express');
const { pool, withTransaction } = require('../../db');
const { requireAuth, requireRole } = require('../../lib/auth');
const { AppError, conflict, notFound, badRequest } = require('../../lib/errors');
const v = require('../../lib/validate');
const gateway = require('./gateway');
const { addHistory, commitReservation } = require('../orders/service');

const router = express.Router();

// Short code students see in their UPI app's note, e.g. "CC-8B0C2F4E".
const shortRef = (orderId) => 'CC-' + orderId.replace(/-/g, '').slice(0, 8).toUpperCase();

async function ownOrder(orderId, userId) {
  const { rows } = await pool.query('SELECT * FROM orders WHERE id = $1', [orderId]);
  if (!rows.length || rows[0].student_id !== userId) throw notFound('Order not found');
  return rows[0];
}

// POST /orders/:orderId/payment: start (or restart) payment for an unpaid order
router.post('/orders/:orderId/payment', requireAuth, requireRole('STUDENT'), async (req, res) => {
  const orderId = v.uuid(req.params.orderId, 'orderId');
  const order = await ownOrder(orderId, req.user.id);
  if (order.status !== 'PENDING_PAYMENT' || new Date(order.reservation_expires_at) <= new Date()) {
    throw conflict('ORDER_NOT_PAYABLE', 'This order can no longer be paid. Please place a new order.');
  }

  const result = await withTransaction(async (client) => {
    await client.query('SELECT id FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    const review = await client.query(
      `SELECT 1 FROM payments WHERE order_id = $1 AND status = 'SUBMITTED'`, [orderId]);
    if (review.rows.length) {
      throw conflict('PAYMENT_UNDER_REVIEW', 'Your payment is being checked by the canteen. Please wait.');
    }
    // Reuse the gateway order if one exists (a retry after a failed attempt).
    const existing = await client.query(
      `SELECT * FROM payments WHERE order_id = $1 AND gateway = $2 AND status <> 'CAPTURED'
        ORDER BY created_at DESC LIMIT 1`,
      [orderId, gateway.name()]
    );
    if (existing.rows.length) {
      await client.query(
        `UPDATE payments SET status = 'CREATED', failure_reason = NULL, updated_at = now() WHERE id = $1`,
        [existing.rows[0].id]
      );
      return { gatewayOrderId: existing.rows[0].gateway_order_id };
    }
    const g = await gateway.createOrder({ amountPaise: order.total_paise, currency: order.currency, receipt: orderId.slice(0, 40) });
    await client.query(
      `INSERT INTO payments (order_id, gateway, gateway_order_id, amount_paise, currency, status)
       VALUES ($1, $2, $3, $4, $5, 'CREATED')`,
      [orderId, gateway.name(), g.gatewayOrderId, order.total_paise, order.currency]
    );
    return { gatewayOrderId: g.gatewayOrderId };
  });

  let upi = null;
  if (gateway.isUpiQr()) {
    const c = await pool.query('SELECT upi_id, upi_payee_name, name FROM canteens WHERE id = $1', [order.canteen_id]);
    const cn = c.rows[0];
    if (!cn.upi_id) throw new AppError(503, 'PAYMENT_UNAVAILABLE', 'This canteen has not set up UPI payments yet');
    const reference = shortRef(orderId);
    const amount = (order.total_paise / 100).toFixed(2);
    const enc = encodeURIComponent; // the UPI ID is kept as-is (UPI apps expect a plain "@")
    const link = `upi://pay?pa=${cn.upi_id}&pn=${enc(cn.upi_payee_name || cn.name)}&am=${amount}&cu=INR&tn=${enc('CHRIST Canteen ' + reference)}`;
    upi = { payeeId: cn.upi_id, payeeName: cn.upi_payee_name || cn.name, amount, reference, link };
  }

  res.json({
    orderId,
    gateway: gateway.name(),
    gatewayOrderId: result.gatewayOrderId,
    upi,
    amountPaise: order.total_paise,
    currency: order.currency,
    keyId: gateway.isFake() ? 'fake_key' : process.env.PAYMENT_KEY_ID,
    prefill: { name: req.user.fullName, email: req.user.email }
  });
});

// POST /orders/:orderId/payment/submitted   { "utr": "412345678901" }
// The student paid in their UPI app and gives us the 12-digit transaction ID
// (UTR). Each ID can be used once. This does NOT confirm the order:
// canteen staff must find that transaction in their UPI app first.
async function markSubmitted(req, res) {
  const orderId = v.uuid(req.params.orderId, 'orderId');
  const utr = String((req.body && req.body.utr) || '').replace(/\s/g, '');
  if (!/^[0-9]{12}$/.test(utr)) {
    throw badRequest('Enter the 12-digit UPI transaction ID shown in your UPI app after paying', { utr: 'invalid' });
  }
  const order = await ownOrder(orderId, req.user.id);
  // Late payments are still accepted for checking (money may already have left the student's account).
  const lateOk = order.status === 'EXPIRED' && Date.now() - new Date(order.updated_at).getTime() < 2 * 3600 * 1000;
  if (order.status !== 'PENDING_PAYMENT' && !lateOk) {
    throw conflict('ORDER_NOT_PAYABLE', 'This order can no longer be paid. If money was taken, show the transaction to the canteen.');
  }
  try {
    const r = await pool.query(
      `UPDATE payments SET status = 'SUBMITTED', utr = $2, gateway_payment_id = $2, method = 'upi',
              submitted_at = now(), failure_reason = NULL, updated_at = now()
        WHERE id = (SELECT id FROM payments WHERE order_id = $1 AND gateway = 'UPI_QR'
                     AND status IN ('CREATED', 'FAILED', 'PENDING') ORDER BY created_at DESC LIMIT 1)
        RETURNING id`,
      [orderId, utr]
    );
    if (!r.rows.length) throw conflict('PAYMENT_NOT_STARTED', 'Tap Pay first, then enter the transaction ID');
  } catch (e) {
    if (e.code === '23505') throw conflict('UTR_ALREADY_USED', 'This transaction ID has already been used for another order');
    throw e;
  }
  res.json({ orderId, paymentStatus: 'SUBMITTED', message: 'Thanks! The canteen will check your payment shortly.' });
}
router.post('/orders/:orderId/payment/submitted', requireAuth, requireRole('STUDENT'), markSubmitted);
router.post('/orders/:orderId/payment/utr', requireAuth, requireRole('STUDENT'), markSubmitted); // older name

// GET /orders/:orderId/payment-status: the frontend polls this after paying
router.get('/orders/:orderId/payment-status', requireAuth, async (req, res) => {
  const orderId = v.uuid(req.params.orderId, 'orderId');
  const order = await ownOrder(orderId, req.user.id);
  const p = await pool.query(
    `SELECT status, failure_reason FROM payments WHERE order_id = $1
      ORDER BY (status = 'CAPTURED') DESC, updated_at DESC LIMIT 1`, [orderId]);
  const t = await pool.query('SELECT token_code, business_date, qr_secret FROM tokens WHERE order_id = $1', [orderId]);
  const pay = p.rows[0];
  res.json({
    orderId,
    orderStatus: order.status,
    paymentStatus: !pay ? 'NOT_STARTED' : pay.status === 'CREATED' ? 'PENDING' : pay.status,
    failureReason: pay && pay.status === 'FAILED' ? pay.failure_reason : null,
    token: t.rows.length ? { code: t.rows[0].token_code, businessDate: t.rows[0].business_date, qrValue: t.rows[0].qr_secret } : null
  });
});

// ---------------------------------------------------------------------------
// Webhook: the ONLY way an order becomes paid. Never trust the browser.
// ---------------------------------------------------------------------------
async function processEvent(ev) {
  return withTransaction(async (client) => {
    const pr = await client.query(
      `SELECT p.*, o.status AS order_status, o.total_paise, o.currency AS order_currency
         FROM payments p JOIN orders o ON o.id = p.order_id
        WHERE p.gateway = $1 AND p.gateway_order_id = $2
        FOR UPDATE OF p, o`,
      [ev.gateway || gateway.name(), ev.gatewayOrderId]
    );
    // Reconciliation: money arrived for something we don't know about.
    if (!pr.rows.length) return 'NO_MATCHING_ORDER';
    const pay = pr.rows[0];

    if (ev.type === 'payment.failed') {
      if (pay.status === 'CAPTURED') return 'IGNORED_ALREADY_CAPTURED';
      await client.query(
        `UPDATE payments SET status = 'FAILED', gateway_payment_id = COALESCE($2, gateway_payment_id),
                failure_reason = $3, updated_at = now() WHERE id = $1`,
        [pay.id, ev.gatewayPaymentId, ev.failureReason || 'Payment failed']
      );
      return 'MARKED_FAILED'; // order stays unpaid; the student can retry until the hold expires
    }

    if (ev.type !== 'payment.captured') return 'IGNORED_EVENT_TYPE';
    if (pay.status === 'CAPTURED') return 'IGNORED_ALREADY_CAPTURED';

    // The amount and currency must match what WE asked for.
    if (ev.amountPaise !== pay.amount_paise || ev.currency !== pay.currency || pay.amount_paise !== pay.total_paise) {
      return 'AMOUNT_MISMATCH';
    }

    await client.query(
      `UPDATE payments SET status = 'CAPTURED', gateway_payment_id = $2, method = $3,
              failure_reason = NULL, verified_at = now(), verified_by = $4, updated_at = now() WHERE id = $1`,
      [pay.id, ev.gatewayPaymentId, ev.method, ev.verifiedBy || null]
    );

    if (pay.order_status === 'PENDING_PAYMENT') {
      await commitReservation(client, pay.order_id);
      await confirm(client, pay.order_id, 'PENDING_PAYMENT', 'Payment verified');
      return 'CONFIRMED';
    }

    if (pay.order_status === 'EXPIRED') {
      // Late payment: the hold ran out first. Accept it if the food is still there.
      const ok = await takeStockNow(client, pay.order_id);
      if (ok) {
        await confirm(client, pay.order_id, 'EXPIRED', 'Late payment accepted, stock still available');
        return 'CONFIRMED_LATE';
      }
    }

    // Paid, but the order can't be fulfilled → refund automatically requested.
    await client.query(
      `INSERT INTO refunds (payment_id, order_id, amount_paise, status, reason)
       VALUES ($1, $2, $3, 'REQUESTED', $4)`,
      [pay.id, pay.order_id, pay.amount_paise, 'Payment arrived after the order expired and the items were no longer available']
    );
    return 'REFUND_REQUESTED';
  });
}

async function confirm(client, orderId, fromStatus, note) {
  await client.query(
    `UPDATE orders SET status = 'CONFIRMED', confirmed_at = now(), reservation_expires_at = NULL, updated_at = now()
      WHERE id = $1`,
    [orderId]
  );
  await addHistory(client, orderId, fromStatus, 'CONFIRMED', null, note);
  const t = await client.query('SELECT (allocate_token($1)).token_code AS code', [orderId]); // unique token, only now
  await client.query(
    `INSERT INTO notifications (user_id, canteen_id, order_id, type, title, body)
     SELECT student_id, canteen_id, id, 'ORDER_CONFIRMED', 'Payment confirmed: token ' || $2,
            'We''ll tell you when it''s ready. Collect any time during opening hours.'
       FROM orders WHERE id = $1`,
    [orderId, t.rows[0].code]);
}

// For a late payment: take the stock directly if every item is still available.
async function takeStockNow(client, orderId) {
  const { rows } = await client.query(
    `SELECT oi.menu_item_id, oi.quantity, mi.stock_mode, mi.status, i.is_available, i.is_paused,
            i.qty_on_hand, i.qty_reserved
       FROM order_items oi
       JOIN menu_items mi ON mi.id = oi.menu_item_id
       JOIN inventory i ON i.menu_item_id = oi.menu_item_id
      WHERE oi.order_id = $1 ORDER BY oi.menu_item_id FOR UPDATE OF i`,
    [orderId]
  );
  const ok = rows.every((r) => r.status === 'PUBLISHED' && r.is_available && !r.is_paused &&
    (r.stock_mode !== 'QUANTITY' || r.qty_on_hand - r.qty_reserved >= r.quantity));
  if (!ok) return false;
  for (const r of rows) {
    if (r.stock_mode === 'QUANTITY') {
      await client.query('UPDATE inventory SET qty_on_hand = qty_on_hand - $1, updated_at = now() WHERE menu_item_id = $2',
        [r.quantity, r.menu_item_id]);
    }
  }
  return true;
}

// POST /payments/webhook
router.post('/payments/webhook', async (req, res) => {
  const sig = req.get('x-razorpay-signature');
  if (!gateway.verifySignature(req.rawBody, sig)) {
    throw badRequest('Invalid signature');
  }
  const ev = gateway.parseEvent(req.body, req.headers);
  const eventId = (ev && ev.eventId) || 'sha256:' + crypto.createHash('sha256').update(req.rawBody).digest('hex');

  // Store each event exactly once. A repeat is acknowledged and ignored.
  const ins = await pool.query(
    `INSERT INTO payment_webhook_events (gateway, gateway_event_id, event_type, signature_valid, payload)
     VALUES ($1, $2, $3, TRUE, $4)
     ON CONFLICT (gateway, gateway_event_id) DO NOTHING RETURNING id`,
    [gateway.name(), eventId, (req.body && req.body.event) || 'unknown', req.body]
  );
  if (!ins.rows.length) return res.json({ ok: true, duplicate: true });
  const rowId = ins.rows[0].id;

  let outcome;
  try {
    outcome = ev ? await processEvent(ev) : 'IGNORED_NO_PAYMENT';
  } catch (e) {
    await pool.query('UPDATE payment_webhook_events SET processing_error = $2 WHERE id = $1', [rowId, String(e.message).slice(0, 500)]);
    // Let the gateway retry later; allow the retry through by removing the stored copy.
    await pool.query('DELETE FROM payment_webhook_events WHERE id = $1', [rowId]);
    throw e;
  }
  const problem = ['NO_MATCHING_ORDER', 'AMOUNT_MISMATCH', 'REFUND_REQUESTED'].includes(outcome) ? outcome : null;
  await pool.query(
    'UPDATE payment_webhook_events SET processed_at = now(), processing_error = $2 WHERE id = $1',
    [rowId, problem]
  );
  if (problem) console.warn(`Payment webhook needs attention: ${outcome} (${ev && ev.gatewayOrderId})`);
  res.json({ ok: true, outcome });
});

// ---------------------------------------------------------------------------
// FAKE gateway (development only): pretends to be Razorpay. It signs an event
// exactly like Razorpay would and sends it to our own webhook.
// ---------------------------------------------------------------------------
router.post('/dev/fake-gateway/pay', requireAuth, async (req, res) => {
  if (!gateway.isFake() || process.env.NODE_ENV === 'production') throw notFound();
  const { gatewayOrderId, outcome } = req.body || {};
  if (typeof gatewayOrderId !== 'string' || !['success', 'failure'].includes(outcome)) {
    throw badRequest('gatewayOrderId and outcome (success|failure) are required');
  }
  const p = await pool.query(
    `SELECT p.amount_paise, p.currency, o.student_id FROM payments p JOIN orders o ON o.id = p.order_id
      WHERE p.gateway = 'FAKE' AND p.gateway_order_id = $1`, [gatewayOrderId]);
  if (!p.rows.length || p.rows[0].student_id !== req.user.id) throw notFound('Payment not found');

  const paymentId = 'pay_fake_' + crypto.randomBytes(8).toString('hex');
  const event = {
    event: outcome === 'success' ? 'payment.captured' : 'payment.failed',
    payload: {
      payment: {
        entity: {
          id: paymentId,
          order_id: gatewayOrderId,
          amount: p.rows[0].amount_paise,
          currency: p.rows[0].currency,
          status: outcome === 'success' ? 'captured' : 'failed',
          method: 'upi',
          error_description: outcome === 'failure' ? 'Payment declined (test)' : null
        }
      }
    }
  };
  const body = JSON.stringify(event);
  const port = process.env.PORT || 4000;
  // Like a real gateway, the result arrives a moment later, separately from the browser.
  setTimeout(() => {
    fetch(`http://127.0.0.1:${port}/api/v1/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Razorpay-Signature': gateway.sign(body),
        'X-Razorpay-Event-Id': 'evt_fake_' + crypto.randomBytes(8).toString('hex')
      },
      body
    }).catch((e) => console.error('Fake gateway could not reach webhook:', e.message));
  }, 1000);
  res.json({ ok: true, paymentId, note: 'Result will arrive at the webhook in about 1 second' });
});

module.exports = router;
module.exports.processEvent = processEvent;
