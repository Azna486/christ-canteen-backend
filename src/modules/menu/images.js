// Task 3: Menu item photos.
// The browser shrinks the photo first (max 800px JPEG), then uploads the bytes here.
// Files are kept in UPLOAD_DIR (default: ./uploads) and served at /uploads/menu/...
// Note: on hosts with temporary disks (Render free tier, Railway, Heroku) uploaded
// files disappear on restart. Use a persistent disk or a storage bucket there.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const { pool } = require('../../db');
const { requireAuth, requireRole, assertCanteenAccess } = require('../../lib/auth');
const { badRequest, notFound } = require('../../lib/errors');
const { audit } = require('../../lib/audit');
const v = require('../../lib/validate');

const router = express.Router();
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', '..', 'uploads'));
const MENU_DIR = path.join(UPLOAD_DIR, 'menu');
fs.mkdirSync(MENU_DIR, { recursive: true });

// Check the actual file bytes, not just what the browser claims.
function imageType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}

function removeOldFile(url) {
  if (!url || !url.startsWith('/uploads/menu/')) return;
  const file = path.join(MENU_DIR, path.basename(url));
  fs.unlink(file, () => {}); // best effort
}

const raw = express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '2mb' });

async function itemFor(req) {
  const canteenId = v.intId(req.params.canteenId, 'canteenId');
  assertCanteenAccess(req.user, canteenId, ['CANTEEN_ADMIN']);
  const itemId = v.intId(req.params.itemId, 'itemId');
  const { rows } = await pool.query('SELECT id, image_url FROM menu_items WHERE id = $1 AND canteen_id = $2', [itemId, canteenId]);
  if (!rows.length) throw notFound('Menu item not found');
  return { canteenId, item: rows[0] };
}

// PUT /admin/canteens/:canteenId/menu-items/:itemId/image   (body = the image bytes)
router.put('/admin/canteens/:canteenId/menu-items/:itemId/image', requireAuth, requireRole('CANTEEN_ADMIN', 'SUPER_ADMIN'), raw, async (req, res) => {
  const { canteenId, item } = await itemFor(req);
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw badRequest('Send a JPEG, PNG or WebP photo (max 2 MB)');
  const ext = imageType(req.body);
  if (!ext) throw badRequest('That file is not a JPEG, PNG or WebP photo');

  const name = `${item.id}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  await fs.promises.writeFile(path.join(MENU_DIR, name), req.body);
  const url = `/uploads/menu/${name}`;
  await pool.query('UPDATE menu_items SET image_url = $2, updated_at = now() WHERE id = $1', [item.id, url]);
  removeOldFile(item.image_url);
  await audit(pool, { actorId: req.user.id, canteenId, entityType: 'MENU_ITEM', entityId: item.id, action: 'PHOTO_UPDATE',
    before: { imageUrl: item.image_url }, after: { imageUrl: url }, ip: req.ip });
  res.json({ imageUrl: url });
});

// DELETE /admin/canteens/:canteenId/menu-items/:itemId/image
router.delete('/admin/canteens/:canteenId/menu-items/:itemId/image', requireAuth, requireRole('CANTEEN_ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  const { canteenId, item } = await itemFor(req);
  await pool.query('UPDATE menu_items SET image_url = NULL, updated_at = now() WHERE id = $1', [item.id]);
  removeOldFile(item.image_url);
  await audit(pool, { actorId: req.user.id, canteenId, entityType: 'MENU_ITEM', entityId: item.id, action: 'PHOTO_REMOVED',
    before: { imageUrl: item.image_url }, ip: req.ip });
  res.json({ imageUrl: null });
});

// Serves the photos (public, cached for a week; names change on every upload).
const serve = express.static(UPLOAD_DIR, {
  maxAge: '7d',
  index: false,
  dotfiles: 'deny',
  setHeaders: (res) => res.set('Content-Security-Policy', "default-src 'none'")
});

module.exports = { router, serve, UPLOAD_DIR };
