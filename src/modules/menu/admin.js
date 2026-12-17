// Task 3: Menu and inventory management (canteen admin / staff side)
const express = require('express');
const { pool, withTransaction } = require('../../db');
const { requireAuth, requireRole, assertCanteenAccess } = require('../../lib/auth');
const { badRequest, conflict, notFound } = require('../../lib/errors');
const { audit } = require('../../lib/audit');
const v = require('../../lib/validate');

const router = express.Router();
const ADMINS = ['CANTEEN_ADMIN', 'SUPER_ADMIN'];               // can change the menu, prices and hours
const STAFF = ['CANTEEN_ADMIN', 'CANTEEN_STAFF', 'SUPER_ADMIN']; // can also update stock

// ---- small input checkers -------------------------------------------------
const str = (val, field, { min = 0, max }) => {
  if (val == null) return null;
  if (typeof val !== 'string') throw badRequest(`${field} must be text`, { [field]: 'invalid' });
  const t = val.trim();
  if (t.length < min || t.length > max) throw badRequest(`${field} must be ${min}–${max} characters`, { [field]: 'length' });
  return t || null;
};
const int = (val, field, min, max) => {
  const n = Number(val);
  if (!Number.isInteger(n) || n < min || n > max) throw badRequest(`${field} must be a whole number from ${min} to ${max}`, { [field]: 'range' });
  return n;
};
const time = (val, field) => {
  if (val == null || val === '') return null;
  if (typeof val !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(val)) throw badRequest(`${field} must be a time like 08:30`, { [field]: 'invalid' });
  return val;
};
const bool = (val, field) => {
  if (typeof val !== 'boolean') throw badRequest(`${field} must be true or false`, { [field]: 'invalid' });
  return val;
};
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function itemJson(r) {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    imageUrl: r.image_url,
    pricePaise: r.price_paise,
    isVeg: r.is_veg,
    status: r.status,
    stockMode: r.stock_mode,
    maxPerOrder: r.max_per_order,
    availableFrom: r.available_from ? String(r.available_from).slice(0, 5) : null,
    availableUntil: r.available_until ? String(r.available_until).slice(0, 5) : null,
    category: r.category_id ? { id: r.category_id, name: r.category_name } : null,
    inventory: {
      isAvailable: r.is_available,
      isPaused: r.is_paused,
      qtyOnHand: r.qty_on_hand,
      qtyReserved: r.qty_reserved,
      lowStockThreshold: r.low_stock_threshold
    },
    updatedAt: r.updated_at
  };
}

const ITEM_SQL = `
  SELECT mi.*, mc.name AS category_name, mc.sort_order,
         i.is_available, i.is_paused, i.qty_on_hand, i.qty_reserved, i.low_stock_threshold
    FROM menu_items mi
    JOIN inventory i ON i.menu_item_id = mi.id
    LEFT JOIN menu_categories mc ON mc.id = mi.category_id`;

async function loadItem(db, canteenId, itemId) {
  const { rows } = await db.query(`${ITEM_SQL} WHERE mi.id = $1 AND mi.canteen_id = $2`, [itemId, canteenId]);
  if (!rows.length) throw notFound('Menu item not found');
  return rows[0];
}

function canteenParam(req, roles = STAFF) {
  const canteenId = v.intId(req.params.canteenId, 'canteenId');
  assertCanteenAccess(req.user, canteenId, roles.filter((r) => r !== 'SUPER_ADMIN'));
  return canteenId;
}

// GET /admin/canteens/:canteenId/menu-items  (all items, including drafts and archived)
router.get('/admin/canteens/:canteenId/menu-items', requireAuth, requireRole(...STAFF), async (req, res) => {
  const canteenId = canteenParam(req);
  const items = await pool.query(
    `${ITEM_SQL} WHERE mi.canteen_id = $1
      ORDER BY (mi.status = 'ARCHIVED'), mc.sort_order NULLS LAST, mc.name, mi.name`, [canteenId]);
  const cats = await pool.query('SELECT id, name, sort_order FROM menu_categories WHERE canteen_id = $1 ORDER BY sort_order, name', [canteenId]);
  const c = await pool.query('SELECT id, code, name, opens_at, closes_at, accepting_orders, upi_id, upi_payee_name FROM canteens WHERE id = $1', [canteenId]);
  const ct = c.rows[0];
  res.json({
    canteen: {
      id: ct.id, code: ct.code, name: ct.name,
      opensAt: String(ct.opens_at).slice(0, 5), closesAt: String(ct.closes_at).slice(0, 5),
      acceptingOrders: ct.accepting_orders, upiId: ct.upi_id, upiPayeeName: ct.upi_payee_name
    },
    categories: cats.rows.map((r) => ({ id: r.id, name: r.name, sortOrder: r.sort_order })),
    items: items.rows.map(itemJson)
  });
});

// POST /admin/canteens/:canteenId/categories  { "name": "Desserts" }
router.post('/admin/canteens/:canteenId/categories', requireAuth, requireRole(...ADMINS), async (req, res) => {
  const canteenId = canteenParam(req, ADMINS);
  const name = str(req.body && req.body.name, 'name', { min: 1, max: 40 });
  try {
    const { rows } = await pool.query(
      `INSERT INTO menu_categories (canteen_id, name, sort_order)
       VALUES ($1, $2, (SELECT coalesce(max(sort_order), 0) + 1 FROM menu_categories WHERE canteen_id = $1))
       RETURNING id, name, sort_order`, [canteenId, name]);
    res.status(201).json({ id: rows[0].id, name: rows[0].name, sortOrder: rows[0].sort_order });
  } catch (e) {
    if (e.code === '23505') throw conflict('ALREADY_EXISTS', 'A category with that name already exists');
    throw e;
  }
});

// Reads the editable item fields from a request body. `partial` = PATCH.
function readItem(body, partial) {
  const out = {};
  const need = (k) => !partial || has(body, k);
  if (need('name')) out.name = str(body.name, 'name', { min: 1, max: 80 });
  if (!partial && !out.name) throw badRequest('Name is required', { name: 'required' });
  if (has(body, 'description')) out.description = str(body.description, 'description', { max: 300 });
  if (need('pricePaise')) out.price_paise = int(body.pricePaise, 'pricePaise', 100, 1000000); // ₹1 – ₹10,000
  if (has(body, 'categoryId')) out.category_id = body.categoryId == null ? null : v.intId(body.categoryId, 'categoryId');
  if (has(body, 'isVeg')) out.is_veg = body.isVeg == null ? null : bool(body.isVeg, 'isVeg');
  if (has(body, 'stockMode')) {
    if (!['AVAILABILITY', 'QUANTITY'].includes(body.stockMode)) throw badRequest('stockMode must be AVAILABILITY or QUANTITY', { stockMode: 'invalid' });
    out.stock_mode = body.stockMode;
  }
  if (has(body, 'maxPerOrder')) out.max_per_order = int(body.maxPerOrder, 'maxPerOrder', 1, 20);
  if (has(body, 'imageUrl')) {
    const u = str(body.imageUrl, 'imageUrl', { max: 500 });
    if (u && !/^https:\/\//.test(u) && !/^\/uploads\/menu\/[\w.-]+$/.test(u)) throw badRequest('Image link must start with https://', { imageUrl: 'invalid' });
    out.image_url = u;
  }
  if (has(body, 'availableFrom') || has(body, 'availableUntil')) {
    out.available_from = time(body.availableFrom, 'availableFrom');
    out.available_until = time(body.availableUntil, 'availableUntil');
    if ((out.available_from == null) !== (out.available_until == null)) {
      throw badRequest('Give both a start and an end time, or neither', { availableFrom: 'pair' });
    }
  }
  if (has(body, 'status')) {
    if (!['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(body.status)) throw badRequest('status must be DRAFT, PUBLISHED or ARCHIVED', { status: 'invalid' });
    out.status = body.status;
  }
  return out;
}

const fkError = (e) => {
  if (e.code === '23503') return badRequest('That category does not belong to this canteen', { categoryId: 'invalid' });
  return e;
};

// POST /admin/canteens/:canteenId/menu-items
router.post('/admin/canteens/:canteenId/menu-items', requireAuth, requireRole(...ADMINS), async (req, res) => {
  const canteenId = canteenParam(req, ADMINS);
  const body = req.body || {};
  const f = readItem(body, false);
  const qty = has(body, 'qtyOnHand') ? int(body.qtyOnHand, 'qtyOnHand', 0, 100000) : 0;
  const low = has(body, 'lowStockThreshold') ? int(body.lowStockThreshold, 'lowStockThreshold', 0, 10000) : 5;

  try {
    const item = await withTransaction(async (client) => {
      const cols = ['canteen_id', 'created_by', ...Object.keys(f)];
      const vals = [canteenId, req.user.id, ...Object.values(f)];
      const { rows } = await client.query(
        `INSERT INTO menu_items (${cols.join(', ')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(', ')}) RETURNING id`, vals);
      const id = rows[0].id;
      await client.query(
        `INSERT INTO inventory (menu_item_id, canteen_id, qty_on_hand, low_stock_threshold, updated_by)
         VALUES ($1, $2, $3, $4, $5)`, [id, canteenId, qty, low, req.user.id]);
      const created = await loadItem(client, canteenId, id);
      await audit(client, { actorId: req.user.id, canteenId, entityType: 'MENU_ITEM', entityId: id, action: 'CREATE',
        after: itemJson(created), ip: req.ip });
      return created;
    });
    res.status(201).json(itemJson(item));
  } catch (e) { throw fkError(e); }
});

// PATCH /admin/canteens/:canteenId/menu-items/:itemId
router.patch('/admin/canteens/:canteenId/menu-items/:itemId', requireAuth, requireRole(...ADMINS), async (req, res) => {
  const canteenId = canteenParam(req, ADMINS);
  const itemId = v.intId(req.params.itemId, 'itemId');
  const f = readItem(req.body || {}, true);
  if (!Object.keys(f).length) throw badRequest('Nothing to change');

  try {
    const item = await withTransaction(async (client) => {
      const before = await loadItem(client, canteenId, itemId);
      const sets = Object.keys(f).map((k, i) => `${k} = $${i + 3}`);
      await client.query(
        `UPDATE menu_items SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 AND canteen_id = $2`,
        [itemId, canteenId, ...Object.values(f)]);
      const after = await loadItem(client, canteenId, itemId);
      const action = has(f, 'price_paise') && f.price_paise !== before.price_paise ? 'UPDATE_PRICE'
        : has(f, 'status') && f.status !== before.status ? `STATUS_${f.status}` : 'UPDATE';
      await audit(client, { actorId: req.user.id, canteenId, entityType: 'MENU_ITEM', entityId: itemId, action,
        before: itemJson(before), after: itemJson(after), ip: req.ip });
      return after;
    });
    res.json(itemJson(item));
  } catch (e) { throw fkError(e); }
});

// PATCH /admin/canteens/:canteenId/inventory/:itemId
// { "qtyOnHand": 30, "isAvailable": true, "isPaused": false, "lowStockThreshold": 5 }
router.patch('/admin/canteens/:canteenId/inventory/:itemId', requireAuth, requireRole(...STAFF), async (req, res) => {
  const canteenId = canteenParam(req);
  const itemId = v.intId(req.params.itemId, 'itemId');
  const b = req.body || {};
  const f = {};
  if (has(b, 'qtyOnHand')) f.qty_on_hand = int(b.qtyOnHand, 'qtyOnHand', 0, 100000);
  if (has(b, 'isAvailable')) f.is_available = bool(b.isAvailable, 'isAvailable');
  if (has(b, 'isPaused')) f.is_paused = bool(b.isPaused, 'isPaused');
  if (has(b, 'lowStockThreshold')) f.low_stock_threshold = int(b.lowStockThreshold, 'lowStockThreshold', 0, 10000);
  if (!Object.keys(f).length) throw badRequest('Nothing to change');

  const item = await withTransaction(async (client) => {
    const lock = await client.query(
      'SELECT qty_reserved FROM inventory WHERE menu_item_id = $1 AND canteen_id = $2 FOR UPDATE', [itemId, canteenId]);
    if (!lock.rows.length) throw notFound('Menu item not found');
    if (has(f, 'qty_on_hand') && f.qty_on_hand < lock.rows[0].qty_reserved) {
      throw conflict('STOCK_RESERVED',
        `${lock.rows[0].qty_reserved} are held for students who are paying right now. Set at least ${lock.rows[0].qty_reserved}.`,
        { qtyOnHand: { minimum: lock.rows[0].qty_reserved } });
    }
    const before = await loadItem(client, canteenId, itemId);
    const sets = Object.keys(f).map((k, i) => `${k} = $${i + 3}`);
    await client.query(
      `UPDATE inventory SET ${sets.join(', ')}, updated_by = $${Object.keys(f).length + 3}, updated_at = now()
        WHERE menu_item_id = $1 AND canteen_id = $2`,
      [itemId, canteenId, ...Object.values(f), req.user.id]);
    const after = await loadItem(client, canteenId, itemId);
    await audit(client, { actorId: req.user.id, canteenId, entityType: 'INVENTORY', entityId: itemId, action: 'STOCK_UPDATE',
      before: itemJson(before).inventory, after: itemJson(after).inventory, ip: req.ip });
    return after;
  });
  res.json(itemJson(item));
});

// PATCH /admin/canteens/:canteenId/settings  { "opensAt": "08:00", "closesAt": "18:00", "acceptingOrders": true }
router.patch('/admin/canteens/:canteenId/settings', requireAuth, requireRole(...ADMINS), async (req, res) => {
  const canteenId = canteenParam(req, ADMINS);
  const b = req.body || {};
  const f = {};
  if (has(b, 'opensAt')) f.opens_at = time(b.opensAt, 'opensAt');
  if (has(b, 'closesAt')) f.closes_at = time(b.closesAt, 'closesAt');
  if (has(b, 'acceptingOrders')) f.accepting_orders = bool(b.acceptingOrders, 'acceptingOrders');
  if (has(b, 'upiId')) {
    const u = str(b.upiId, 'upiId', { max: 100 });
    if (u && !/^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9]{2,32}$/.test(u)) throw badRequest('UPI ID looks wrong (example: name@okaxis)', { upiId: 'invalid' });
    f.upi_id = u;
  }
  if (has(b, 'upiPayeeName')) f.upi_payee_name = str(b.upiPayeeName, 'upiPayeeName', { max: 60 });
  if (!Object.keys(f).length) throw badRequest('Nothing to change');
  if ((has(f, 'opens_at') && !f.opens_at) || (has(f, 'closes_at') && !f.closes_at)) throw badRequest('Opening and closing times are required');

  const out = await withTransaction(async (client) => {
    const before = await client.query('SELECT opens_at, closes_at, accepting_orders, upi_id, upi_payee_name FROM canteens WHERE id = $1 FOR UPDATE', [canteenId]);
    const sets = Object.keys(f).map((k, i) => `${k} = $${i + 2}`);
    const { rows } = await client.query(
      `UPDATE canteens SET ${sets.join(', ')}, updated_at = now() WHERE id = $1
       RETURNING opens_at, closes_at, accepting_orders, upi_id, upi_payee_name`, [canteenId, ...Object.values(f)]);
    if (rows[0].opens_at >= rows[0].closes_at) throw badRequest('Closing time must be after opening time', { closesAt: 'order' });
    await audit(client, { actorId: req.user.id, canteenId, entityType: 'CANTEEN', entityId: canteenId, action: 'SETTINGS_UPDATE',
      before: before.rows[0], after: rows[0], ip: req.ip });
    return rows[0];
  });
  res.json({
    opensAt: String(out.opens_at).slice(0, 5), closesAt: String(out.closes_at).slice(0, 5),
    acceptingOrders: out.accepting_orders, upiId: out.upi_id, upiPayeeName: out.upi_payee_name
  });
});

module.exports = router;
