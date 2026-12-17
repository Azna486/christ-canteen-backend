// Task 7: In-app notifications for students ("Order ready", refunds, closing reminder…)
const express = require('express');
const { pool } = require('../../db');
const { requireAuth } = require('../../lib/auth');
const { badRequest } = require('../../lib/errors');
const { UUID_RE } = require('../../lib/validate');

const router = express.Router();

// GET /notifications  → my latest 30 + how many are unread
router.get('/', requireAuth, async (req, res) => {
  const [list, unread] = await Promise.all([
    pool.query(
      `SELECT id, type, title, body, order_id, read_at, created_at
         FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 30`, [req.user.id]),
    pool.query('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [req.user.id])
  ]);
  res.json({
    unread: unread.rows[0].n,
    data: list.rows.map((n) => ({
      id: Number(n.id), type: n.type, title: n.title, body: n.body, orderId: n.order_id, read: !!n.read_at, createdAt: n.created_at
    }))
  });
});

// GET /notifications/unread-count  (cheap; the app checks this every few seconds)
router.get('/unread-count', requireAuth, async (req, res) => {
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [req.user.id]);
  res.json({ unread: rows[0].n });
});

// POST /notifications/read  { "all": true }  or  { "ids": [12, 13] }
router.post('/read', requireAuth, async (req, res) => {
  const b = req.body || {};
  if (b.all === true) {
    await pool.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [req.user.id]);
  } else if (Array.isArray(b.ids) && b.ids.length && b.ids.length <= 100 && b.ids.every((i) => Number.isInteger(i) && i > 0)) {
    await pool.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND id = ANY($2::bigint[]) AND read_at IS NULL', [req.user.id, b.ids]);
  } else {
    throw badRequest('Send { "all": true } or { "ids": [...] }');
  }
  res.json({ ok: true });
});

module.exports = router;
