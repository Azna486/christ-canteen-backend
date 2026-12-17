// Task 4: Cart, checkout and order processing (shared logic)
const { pool, withTransaction } = require('../../db');

const RESERVATION_MINUTES = Number(process.env.RESERVATION_MINUTES || 5);

// Records a status change with who made it (NULL actor = the system).
async function addHistory(client, orderId, from, to, actorId, note) {
  await client.query(
    `INSERT INTO order_status_history (order_id, from_status, to_status, actor_user_id, note)
     VALUES ($1, $2, $3, $4, $5)`,
    [orderId, from, to, actorId || null, note || null]
  );
}

// Gives back the stock held for an unpaid order (quantity-tracked items only).
async function releaseReservation(client, orderId) {
  await client.query(
    `UPDATE inventory i
        SET qty_reserved = i.qty_reserved - oi.quantity, updated_at = now()
       FROM order_items oi, menu_items mi
      WHERE oi.order_id = $1 AND oi.menu_item_id = i.menu_item_id
        AND mi.id = oi.menu_item_id AND mi.stock_mode = 'QUANTITY'`,
    [orderId]
  );
}

// Turns held stock into sold stock once payment is verified.
async function commitReservation(client, orderId) {
  await client.query(
    `UPDATE inventory i
        SET qty_reserved = i.qty_reserved - oi.quantity,
            qty_on_hand  = i.qty_on_hand  - oi.quantity,
            updated_at = now()
       FROM order_items oi, menu_items mi
      WHERE oi.order_id = $1 AND oi.menu_item_id = i.menu_item_id
        AND mi.id = oi.menu_item_id AND mi.stock_mode = 'QUANTITY'`,
    [orderId]
  );
}

// Expires unpaid orders whose payment window has ended and releases their stock.
// Safe to run from several places at once (SKIP LOCKED).
async function expireStaleOrders() {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id FROM orders
        WHERE status = 'PENDING_PAYMENT' AND reservation_expires_at < now()
          -- A UPI payment waiting for staff to check it keeps its stock held.
          AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = orders.id AND p.status = 'SUBMITTED')
        ORDER BY reservation_expires_at
        LIMIT 200
        FOR UPDATE SKIP LOCKED`
    );
    for (const { id } of rows) {
      await releaseReservation(client, id);
      await client.query(`UPDATE orders SET status = 'EXPIRED', updated_at = now() WHERE id = $1`, [id]);
      await client.query(
        `UPDATE payments SET status = 'FAILED', failure_reason = 'Payment window expired', updated_at = now()
          WHERE order_id = $1 AND status IN ('CREATED', 'PENDING')`,
        [id]
      );
      await addHistory(client, id, 'PENDING_PAYMENT', 'EXPIRED', null, 'Payment window expired');
    }
    return rows.length;
  });
}

// Full order as the API contract describes it.
async function loadOrder(orderId, db = pool) {
  const o = await db.query(
    `SELECT o.*, c.code AS canteen_code, c.name AS canteen_name, c.closes_at,
            u.full_name AS student_name,
            t.token_code, t.business_date, t.qr_secret
       FROM orders o
       JOIN canteens c ON c.id = o.canteen_id
       JOIN users u ON u.id = o.student_id
       LEFT JOIN tokens t ON t.order_id = o.id
      WHERE o.id = $1`,
    [orderId]
  );
  if (!o.rows.length) return null;
  const r = o.rows[0];
  const [items, history, pay, refund] = await Promise.all([
    db.query(
      `SELECT menu_item_id, item_name, unit_price_paise, quantity, line_total_paise
         FROM order_items WHERE order_id = $1 ORDER BY id`, [orderId]),
    db.query(
      `SELECT to_status, created_at, note FROM order_status_history WHERE order_id = $1 ORDER BY created_at, id`, [orderId]),
    db.query(
      `SELECT status, gateway_payment_id, failure_reason, utr FROM payments
        WHERE order_id = $1 ORDER BY (status = 'CAPTURED') DESC, updated_at DESC LIMIT 1`, [orderId]),
    db.query(
      `SELECT status, amount_paise, reason, updated_at FROM refunds WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1`, [orderId])
  ]);
  return {
    orderId: r.id,
    studentId: r.student_id,
    studentName: r.student_name,
    status: r.status,
    canteen: { id: r.canteen_id, code: r.canteen_code, name: r.canteen_name, closesAt: r.closes_at ? String(r.closes_at).slice(0, 5) : null },
    items: items.rows.map((i) => ({
      menuItemId: i.menu_item_id,
      name: i.item_name,
      unitPricePaise: i.unit_price_paise,
      quantity: i.quantity,
      lineTotalPaise: i.line_total_paise
    })),
    totalPaise: r.total_paise,
    currency: r.currency,
    reservationExpiresAt: r.status === 'PENDING_PAYMENT' ? r.reservation_expires_at : null,
    payment: pay.rows.length
      ? { status: pay.rows[0].status, reference: pay.rows[0].gateway_payment_id, utr: pay.rows[0].utr, failureReason: pay.rows[0].failure_reason }
      : null,
    token: r.token_code
      ? { code: r.token_code, businessDate: fmtDate(r.business_date), qrValue: r.qr_secret }
      : null,
    refund: refund.rows.length
      ? { status: refund.rows[0].status, amountPaise: refund.rows[0].amount_paise, reason: refund.rows[0].reason, updatedAt: refund.rows[0].updated_at }
      : null,
    statusHistory: history.rows.map((h) => ({ status: h.to_status, at: h.created_at, note: h.note })),
    createdAt: r.created_at,
    confirmedAt: r.confirmed_at,
    collectedAt: r.collected_at
  };
}

function fmtDate(d) {
  if (!d) return null;
  if (typeof d === 'string') return d.slice(0, 10);
  // pg returns DATE as a local-midnight Date; format it back without shifting the day
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

module.exports = {
  RESERVATION_MINUTES, addHistory, releaseReservation, commitReservation, expireStaleOrders, loadOrder, fmtDate
};
