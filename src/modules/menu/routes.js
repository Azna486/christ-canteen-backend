// Task 3: Canteen, menu and inventory APIs (student side)
const express = require('express');
const { pool } = require('../../db');
const { requireAuth } = require('../../lib/auth');
const { notFound } = require('../../lib/errors');
const v = require('../../lib/validate');
const { queueInfo } = require('../orders/queue');

const router = express.Router();

// Shared SQL: is the canteen open right now (Indian time)?
const OPEN_NOW_SQL = `((now() AT TIME ZONE 'Asia/Kolkata')::time BETWEEN c.opens_at AND c.closes_at)`;

const fmtTime = (t) => (t ? String(t).slice(0, 5) : null);

function canteenJson(c) {
  return {
    id: c.id,
    code: c.code,
    name: c.name,
    locationNote: c.location_note,
    opensAt: fmtTime(c.opens_at),
    closesAt: fmtTime(c.closes_at),
    isOpenNow: c.is_open_now,
    acceptingOrders: c.accepting_orders,
    uncollectedPolicy: c.uncollected_policy
  };
}

// Works out what the student sees for an item's stock.
function stockView(row) {
  if (row.is_paused || !row.is_available) return { stockStatus: 'SOLD_OUT', quantityLeft: row.stock_mode === 'QUANTITY' ? 0 : null };
  if (row.stock_mode !== 'QUANTITY') return { stockStatus: 'AVAILABLE', quantityLeft: null };
  const left = Math.max(0, row.qty_on_hand - row.qty_reserved);
  if (left === 0) return { stockStatus: 'SOLD_OUT', quantityLeft: 0 };
  if (left <= row.low_stock_threshold) return { stockStatus: 'LOW_STOCK', quantityLeft: left };
  return { stockStatus: 'AVAILABLE', quantityLeft: left };
}

// GET /canteens
router.get('/canteens', requireAuth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT c.*, ${OPEN_NOW_SQL} AS is_open_now
       FROM canteens c WHERE c.is_active ORDER BY c.id`
  );
  res.json({ data: rows.map(canteenJson) });
});

// GET /canteens/:canteenId/menu
router.get('/canteens/:canteenId/menu', requireAuth, async (req, res) => {
  const canteenId = v.intId(req.params.canteenId, 'canteenId');
  const c = await pool.query(
    `SELECT c.*, ${OPEN_NOW_SQL} AS is_open_now FROM canteens c WHERE c.id = $1 AND c.is_active`,
    [canteenId]
  );
  if (!c.rows.length) throw notFound('Canteen not found');

  // Published items only, and only inside their time window (if they have one).
  const { rows } = await pool.query(
    `SELECT mi.id, mi.name, mi.description, mi.image_url, mi.price_paise, mi.is_veg,
            mi.stock_mode, mi.max_per_order,
            mc.id AS category_id, mc.name AS category_name, mc.sort_order,
            i.is_available, i.is_paused, i.qty_on_hand, i.qty_reserved, i.low_stock_threshold
       FROM menu_items mi
       JOIN inventory i ON i.menu_item_id = mi.id
       LEFT JOIN menu_categories mc ON mc.id = mi.category_id
      WHERE mi.canteen_id = $1
        AND mi.status = 'PUBLISHED'
        AND (mi.available_from IS NULL
             OR (now() AT TIME ZONE 'Asia/Kolkata')::time BETWEEN mi.available_from AND mi.available_until)
      ORDER BY mc.sort_order NULLS LAST, mc.name, mi.name`,
    [canteenId]
  );

  const categories = [];
  const byId = new Map();
  for (const r of rows) {
    const key = r.category_id || 0;
    if (!byId.has(key)) {
      const cat = { id: r.category_id, name: r.category_name || 'Other', items: [] };
      byId.set(key, cat);
      categories.push(cat);
    }
    byId.get(key).items.push({
      id: r.id,
      name: r.name,
      description: r.description,
      imageUrl: r.image_url,
      pricePaise: r.price_paise,
      isVeg: r.is_veg,
      maxPerOrder: r.max_per_order,
      ...stockView(r)
    });
  }

  const ct = canteenJson(c.rows[0]);
  res.json({ canteen: ct, categories, queue: await queueInfo(canteenId) });
});

module.exports = router;
module.exports.stockView = stockView;
