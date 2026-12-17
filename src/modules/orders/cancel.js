// Cancellation, refunds and end-of-day handling (Research answers #6 and #7).
//
// Rules agreed with Research:
//  - Students can cancel before preparation starts (PENDING_PAYMENT or CONFIRMED).
//  - The canteen admin can cancel an order that can't be made (CONFIRMED or PREPARING).
//  - A paid order that is cancelled gets a refund to the original payment method.
//    With UPI QR the canteen sends the money back and marks the refund "Refunded".
//  - After closing time: prepared/ready orders that weren't collected become
//    UNCOLLECTED (no automatic refund); paid orders never started are cancelled and refunded.
//  - A reminder is sent 30 minutes before closing.
const { pool, withTransaction } = require('../../db');
const { conflict, notFound, forbidden } = require('../../lib/errors');
const { audit } = require('../../lib/audit');
const { addHistory, releaseReservation } = require('./service');

// Puts sold plates back on the shelf (quantity-tracked items only).
async function restoreStock(client, orderId) {
  await client.query(
    `UPDATE inventory i SET qty_on_hand = i.qty_on_hand + oi.quantity, updated_at = now()
       FROM order_items oi, menu_items mi
      WHERE oi.order_id = $1 AND oi.menu_item_id = i.menu_item_id
        AND mi.id = oi.menu_item_id AND mi.stock_mode = 'QUANTITY'`,
    [orderId]
  );
}

// Creates a refund for the captured payment (if any). Approved automatically:
// these cases are refundable under the agreed policy.
async function refundIfPaid(client, orderId, reason, actorId) {
  const p = await client.query(
    `SELECT id, amount_paise FROM payments WHERE order_id = $1 AND status = 'CAPTURED'`, [orderId]);
  if (!p.rows.length) return null;
  const r = await client.query(
    `INSERT INTO refunds (payment_id, order_id, amount_paise, status, reason, requested_by, approved_by)
     VALUES ($1, $2, $3, 'APPROVED', $4, $5, $5) RETURNING id, amount_paise`,
    [p.rows[0].id, orderId, p.rows[0].amount_paise, reason, actorId || null]
  );
  return r.rows[0];
}

async function notify(client, userId, canteenId, orderId, type, title, body) {
  await client.query(
    `INSERT INTO notifications (user_id, canteen_id, order_id, type, title, body) VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, canteenId, orderId, type, title, body]
  );
}

// Cancels an order. by = 'student' | 'canteen'
async function cancelOrder({ orderId, user, by, reason, ip }) {
  return withTransaction(async (client) => {
    const { rows } = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    if (!rows.length) throw notFound('Order not found');
    const o = rows[0];
    if (by === 'student' && o.student_id !== user.id) throw notFound('Order not found');

    const allowed = by === 'student' ? ['PENDING_PAYMENT', 'CONFIRMED'] : ['CONFIRMED', 'PREPARING'];
    if (!allowed.includes(o.status)) {
      const msg = by === 'student'
        ? (o.status === 'PREPARING' || o.status === 'READY'
          ? 'The canteen has already started preparing this order, so it can no longer be cancelled.'
          : 'This order can no longer be cancelled.')
        : `A ${o.status.toLowerCase().replace('_', ' ')} order can't be cancelled here.`;
      throw conflict('CANNOT_CANCEL', msg);
    }

    let refund = null;
    if (o.status === 'PENDING_PAYMENT') {
      const sub = await client.query(`SELECT 1 FROM payments WHERE order_id = $1 AND status = 'SUBMITTED'`, [orderId]);
      if (sub.rows.length) {
        throw conflict('PAYMENT_UNDER_REVIEW', 'Your payment is being checked by the canteen. Please ask them at the counter to cancel.');
      }
      await releaseReservation(client, orderId);
      await client.query(
        `UPDATE payments SET status = 'FAILED', failure_reason = 'Order cancelled', updated_at = now()
          WHERE order_id = $1 AND status IN ('CREATED', 'PENDING')`, [orderId]);
    } else {
      await restoreStock(client, orderId);
      refund = await refundIfPaid(client, orderId,
        by === 'student' ? 'Cancelled by student before preparation' : `Cancelled by canteen: ${reason || 'item unavailable'}`,
        user.id);
    }

    await client.query(
      `UPDATE orders SET status = 'CANCELLED', reservation_expires_at = NULL, updated_at = now() WHERE id = $1`, [orderId]);
    await addHistory(client, orderId, o.status, 'CANCELLED', user.id, reason || (by === 'student' ? 'Cancelled by student' : 'Cancelled by canteen'));
    await audit(client, { actorId: user.id, canteenId: o.canteen_id, entityType: 'ORDER', entityId: orderId,
      action: by === 'student' ? 'CANCELLED_BY_STUDENT' : 'CANCELLED_BY_CANTEEN',
      before: { status: o.status }, after: { status: 'CANCELLED', reason: reason || null, refund }, ip });
    if (by === 'canteen') {
      await notify(client, o.student_id, o.canteen_id, orderId, 'ORDER_CANCELLED', 'Your order was cancelled',
        `${reason || 'The canteen could not prepare it.'}${refund ? ' Your money will be refunded.' : ''}`);
    }
    return { orderId, status: 'CANCELLED', refund: refund ? { refundId: refund.id, amountPaise: refund.amount_paise, status: 'APPROVED' } : null };
  });
}

// ---------------------------------------------------------------------------
// End-of-day job (runs every minute)
// ---------------------------------------------------------------------------
const NOW_IST_TIME = `(now() AT TIME ZONE 'Asia/Kolkata')::time`;
const TODAY_IST = `(now() AT TIME ZONE 'Asia/Kolkata')::date`;
const ORDER_DAY = `(o.created_at AT TIME ZONE 'Asia/Kolkata')::date`;

async function closingJob() {
  let reminded = 0, uncollected = 0, cancelled = 0;

  // 1. Reminder 30 minutes before closing (once per order).
  const r = await pool.query(
    `INSERT INTO notifications (user_id, canteen_id, order_id, type, title, body)
     SELECT o.student_id, o.canteen_id, o.id, 'CLOSING_REMINDER',
            c.name || ' closes at ' || to_char(c.closes_at, 'HH12:MI AM'),
            'Please collect your order before closing time.'
       FROM orders o JOIN canteens c ON c.id = o.canteen_id
      WHERE o.status IN ('CONFIRMED', 'PREPARING', 'READY')
        AND ${ORDER_DAY} = ${TODAY_IST}
        AND ${NOW_IST_TIME} BETWEEN c.closes_at - interval '30 minutes' AND c.closes_at
        AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.order_id = o.id AND n.type = 'CLOSING_REMINDER')`
  );
  reminded = r.rowCount;

  // 2. Orders whose canteen day is over (after closing today, or from an earlier day),
  //    and READY orders held longer than their food category allows.
  const due = await pool.query(
    `SELECT o.id, o.status, o.canteen_id, o.student_id,
            CASE WHEN ${ORDER_DAY} < ${TODAY_IST} OR ${NOW_IST_TIME} > c.closes_at THEN 'CLOSED' ELSE 'HOLD' END AS why,
            h.minutes AS hold_minutes
       FROM orders o
       JOIN canteens c ON c.id = o.canteen_id
       LEFT JOIN LATERAL (
         SELECT min(mc.max_hold_minutes) AS minutes
           FROM order_items oi JOIN menu_items mi ON mi.id = oi.menu_item_id
           LEFT JOIN menu_categories mc ON mc.id = mi.category_id
          WHERE oi.order_id = o.id
       ) h ON TRUE
      WHERE o.status IN ('CONFIRMED', 'PREPARING', 'READY')
        AND (
          ${ORDER_DAY} < ${TODAY_IST}
          OR ${NOW_IST_TIME} > c.closes_at
          OR (o.status = 'READY' AND h.minutes IS NOT NULL AND
              (SELECT max(created_at) FROM order_status_history WHERE order_id = o.id AND to_status = 'READY')
                < now() - make_interval(mins => h.minutes))
        )
      LIMIT 500`
  );

  for (const d of due.rows) {
    await withTransaction(async (client) => {
      const cur = await client.query('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [d.id]);
      const status = cur.rows[0].status;
      if (!['CONFIRMED', 'PREPARING', 'READY'].includes(status)) return; // changed meanwhile

      if (status === 'CONFIRMED' && d.why === 'CLOSED') {
        // Paid but never started: cancel and refund.
        await restoreStock(client, d.id);
        const refund = await refundIfPaid(client, d.id, 'Canteen closed before the order was prepared', null);
        await client.query(`UPDATE orders SET status = 'CANCELLED', updated_at = now() WHERE id = $1`, [d.id]);
        await addHistory(client, d.id, status, 'CANCELLED', null, 'Canteen closed before preparation');
        await notify(client, d.student_id, d.canteen_id, d.id, 'ORDER_CANCELLED', 'Your order was cancelled',
          `The canteen closed before preparing it.${refund ? ' Your money will be refunded.' : ''}`);
        cancelled++;
      } else if (status !== 'CONFIRMED') {
        // Prepared (or being prepared) but not collected: no automatic refund.
        const note = d.why === 'CLOSED' ? 'Not collected before closing' : `Not collected within ${d.hold_minutes} minutes`;
        await client.query(`UPDATE orders SET status = 'UNCOLLECTED', updated_at = now() WHERE id = $1`, [d.id]);
        await addHistory(client, d.id, status, 'UNCOLLECTED', null, note);
        await notify(client, d.student_id, d.canteen_id, d.id, 'ORDER_UNCOLLECTED', 'Order not collected', note + '.');
        uncollected++;
      }
    });
  }
  return { reminded, uncollected, cancelled };
}

module.exports = { cancelOrder, restoreStock, refundIfPaid, closingJob };
