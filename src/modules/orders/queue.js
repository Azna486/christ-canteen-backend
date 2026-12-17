// Busy-time hint: how many paid orders are waiting, and how long orders have
// actually been taking recently (time from payment confirmed to "Ready").
// No guessing: if there isn't enough recent data, no time is shown.
const { pool } = require('../../db');

async function queueInfo(canteenId, { confirmedBefore = null, excludeOrderId = null } = {}) {
  const ahead = await pool.query(
    `SELECT count(*)::int AS n FROM orders
      WHERE canteen_id = $1 AND status IN ('CONFIRMED', 'PREPARING')
        AND ($2::timestamptz IS NULL OR confirmed_at < $2)
        AND ($3::uuid IS NULL OR id <> $3)`,
    [canteenId, confirmedBefore, excludeOrderId]
  );
  // Median minutes from confirmed to ready, over the last 2 hours (at least 3 orders),
  // otherwise over the last 7 days (at least 5 orders).
  const typical = await pool.query(
    `WITH ready AS (
       SELECT o.id, o.confirmed_at, max(h.created_at) AS ready_at
         FROM orders o JOIN order_status_history h ON h.order_id = o.id AND h.to_status = 'READY'
        WHERE o.canteen_id = $1 AND o.confirmed_at > now() - interval '7 days'
        GROUP BY o.id, o.confirmed_at
     ), mins AS (
       SELECT EXTRACT(EPOCH FROM (ready_at - confirmed_at)) / 60 AS m, ready_at FROM ready WHERE ready_at > confirmed_at
     )
     SELECT
       (SELECT CASE WHEN count(*) >= 3 THEN percentile_cont(0.5) WITHIN GROUP (ORDER BY m) END FROM mins WHERE ready_at > now() - interval '2 hours') AS recent,
       (SELECT CASE WHEN count(*) >= 5 THEN percentile_cont(0.5) WITHIN GROUP (ORDER BY m) END FROM mins) AS week`,
    [canteenId]
  );
  const t = typical.rows[0];
  const m = t.recent != null ? t.recent : t.week;
  return {
    ordersAhead: ahead.rows[0].n,
    typicalMinutes: m != null ? Math.max(1, Math.round(m)) : null,
    basedOn: t.recent != null ? 'last 2 hours' : t.week != null ? 'last 7 days' : null
  };
}

module.exports = { queueInfo };
