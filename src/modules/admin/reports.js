// Task 8: Reports. Built ONLY from verified (captured) payments, as the brief requires.
const express = require('express');
const { pool } = require('../../db');
const { requireAuth, requireRole, assertCanteenAccess } = require('../../lib/auth');
const { badRequest } = require('../../lib/errors');
const v = require('../../lib/validate');

const router = express.Router();
const ADMINS = ['CANTEEN_ADMIN', 'SUPER_ADMIN'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const IST_DATE = (col) => `(${col} AT TIME ZONE 'Asia/Kolkata')::date`;

function range(req) {
  const today = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
  const from = req.query.from || today;
  const to = req.query.to || from;
  if (!DAY.test(from) || !DAY.test(to) || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) {
    throw badRequest('Dates must look like 2026-12-17', { from: 'invalid' });
  }
  if (from > to) throw badRequest('"from" must be on or before "to"');
  if ((Date.parse(to) - Date.parse(from)) / 86400000 > 366) throw badRequest('Choose at most one year');
  return { from, to };
}

function canteenParam(req) {
  const canteenId = v.intId(req.params.canteenId, 'canteenId');
  assertCanteenAccess(req.user, canteenId, ['CANTEEN_ADMIN']);
  return canteenId;
}

// Paid orders = orders with a CAPTURED payment. Dated by when the payment was verified.
const PAID = `
  FROM orders o
  JOIN payments p ON p.order_id = o.id AND p.status = 'CAPTURED'
 WHERE o.canteen_id = $1 AND ${IST_DATE('p.verified_at')} BETWEEN $2::date AND $3::date`;

// GET /admin/canteens/:canteenId/reports?from=2026-12-01&to=2026-12-17
router.get('/admin/canteens/:canteenId/reports', requireAuth, requireRole(...ADMINS), async (req, res) => {
  const canteenId = canteenParam(req);
  const { from, to } = range(req);
  const args = [canteenId, from, to];

  const [summary, refunds, byDay, items, hours] = await Promise.all([
    pool.query(`
      SELECT count(*)::int AS paid_orders,
             coalesce(sum(p.amount_paise), 0)::bigint AS gross_paise,
             count(*) FILTER (WHERE o.status = 'COLLECTED')::int AS collected,
             count(*) FILTER (WHERE o.status = 'UNCOLLECTED')::int AS uncollected,
             count(*) FILTER (WHERE o.status = 'CANCELLED')::int AS cancelled,
             count(*) FILTER (WHERE o.status IN ('CONFIRMED', 'PREPARING', 'READY'))::int AS in_progress,
             round(avg(EXTRACT(EPOCH FROM (o.collected_at - o.confirmed_at)) / 60) FILTER (WHERE o.collected_at IS NOT NULL))::int AS avg_minutes_to_collect
      ${PAID}`, args),
    pool.query(`
      SELECT count(*)::int AS n, coalesce(sum(rf.amount_paise), 0)::bigint AS paise,
             count(*) FILTER (WHERE rf.status <> 'COMPLETED')::int AS pending
        FROM refunds rf JOIN orders o ON o.id = rf.order_id
       WHERE o.canteen_id = $1 AND rf.status IN ('APPROVED', 'PROCESSING', 'COMPLETED', 'REQUESTED')
         AND ${IST_DATE('rf.created_at')} BETWEEN $2::date AND $3::date`, args),
    pool.query(`
      SELECT ${IST_DATE('p.verified_at')}::text AS day, count(*)::int AS orders, sum(p.amount_paise)::bigint AS paise
      ${PAID} GROUP BY 1 ORDER BY 1`, args),
    pool.query(`
      SELECT oi.item_name AS name, sum(oi.quantity)::int AS quantity, sum(oi.line_total_paise)::bigint AS paise
        FROM order_items oi
       WHERE oi.order_id IN (SELECT o.id ${PAID} AND o.status <> 'CANCELLED')
       GROUP BY 1 ORDER BY 2 DESC, 3 DESC LIMIT 10`, args),
    pool.query(`
      SELECT extract(hour FROM (p.verified_at AT TIME ZONE 'Asia/Kolkata'))::int AS hour, count(*)::int AS orders
      ${PAID} GROUP BY 1 ORDER BY 1`, args)
  ]);

  const s = summary.rows[0];
  const r = refunds.rows[0];
  res.json({
    from, to,
    summary: {
      paidOrders: s.paid_orders,
      grossPaise: Number(s.gross_paise),
      refundsPaise: Number(r.paise),
      refundsCount: r.n,
      refundsPending: r.pending,
      netPaise: Number(s.gross_paise) - Number(r.paise),
      averageOrderPaise: s.paid_orders ? Math.round(Number(s.gross_paise) / s.paid_orders) : 0,
      collected: s.collected,
      uncollected: s.uncollected,
      cancelled: s.cancelled,
      inProgress: s.in_progress,
      avgMinutesToCollect: s.avg_minutes_to_collect
    },
    byDay: byDay.rows.map((d) => ({ day: d.day, orders: d.orders, paise: Number(d.paise) })),
    topItems: items.rows.map((i) => ({ name: i.name, quantity: i.quantity, paise: Number(i.paise) })),
    byHour: hours.rows
  });
});

// GET /admin/canteens/:canteenId/reports/orders.csv?from=...&to=...
const csvCell = (val) => {
  let t = val == null ? '' : String(val);
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; // stop spreadsheet formula injection
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

router.get('/admin/canteens/:canteenId/reports/orders.csv', requireAuth, requireRole(...ADMINS), async (req, res) => {
  const canteenId = canteenParam(req);
  const { from, to } = range(req);
  const { rows } = await pool.query(`
    SELECT to_char(p.verified_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
           to_char(p.verified_at AT TIME ZONE 'Asia/Kolkata', 'HH24:MI') AS time,
           t.token_code, u.full_name, u.email, o.status,
           (SELECT string_agg(oi.quantity || ' x ' || oi.item_name, '; ' ORDER BY oi.id) FROM order_items oi WHERE oi.order_id = o.id) AS items,
           p.amount_paise, p.method, p.utr,
           (SELECT rf.status || ' ' || rf.amount_paise FROM refunds rf WHERE rf.order_id = o.id ORDER BY rf.created_at DESC LIMIT 1) AS refund
      FROM orders o
      JOIN payments p ON p.order_id = o.id AND p.status = 'CAPTURED'
      JOIN users u ON u.id = o.student_id
      LEFT JOIN tokens t ON t.order_id = o.id
     WHERE o.canteen_id = $1 AND ${IST_DATE('p.verified_at')} BETWEEN $2::date AND $3::date
     ORDER BY p.verified_at`, [canteenId, from, to]);

  const header = ['Date', 'Time', 'Token', 'Student', 'Email', 'Status', 'Items', 'Amount (Rs)', 'Paid by', 'UPI transaction', 'Refund'];
  const lines = [header.join(',')].concat(rows.map((r) => [
    r.day, r.time, r.token_code, r.full_name, r.email, r.status, r.items,
    (r.amount_paise / 100).toFixed(2), r.method, r.utr,
    r.refund ? `${r.refund.split(' ')[0]} Rs ${(Number(r.refund.split(' ')[1]) / 100).toFixed(2)}` : ''
  ].map(csvCell).join(',')));

  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="south-canteen-orders-${from}-to-${to}.csv"`);
  res.send('\uFEFF' + lines.join('\n')); // BOM so Excel shows ₹/names correctly
});

module.exports = router;
