const crypto = require('crypto');
const { pool } = require('../db');
const { unauthenticated, forbidden } = require('./errors');

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('base64url');

// Loads the user and their roles for a session token, or null.
async function userForToken(token) {
  const { rows } = await pool.query(
    `SELECT u.id, u.email, u.full_name, u.register_number, u.status
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
    [hashToken(token)]
  );
  if (!rows.length || rows[0].status !== 'ACTIVE') return null;
  const u = rows[0];
  const roles = await pool.query(
    `SELECT r.code, cur.canteen_id, c.code AS canteen_code, c.name AS canteen_name
       FROM canteen_user_roles cur
       JOIN roles r ON r.id = cur.role_id
       LEFT JOIN canteens c ON c.id = cur.canteen_id
      WHERE cur.user_id = $1
      ORDER BY r.code, cur.canteen_id`,
    [u.id]
  );
  return {
    id: u.id,
    email: u.email,
    fullName: u.full_name,
    registerNumber: u.register_number,
    roles: roles.rows.map((r) => ({
      role: r.code,
      canteenId: r.canteen_id,
      canteenCode: r.canteen_code,
      canteenName: r.canteen_name
    }))
  };
}

// Middleware: request must carry a valid "Authorization: Bearer <token>".
async function requireAuth(req, res, next) {
  const header = req.get('authorization') || '';
  const match = header.match(/^Bearer ([A-Za-z0-9_-]{20,})$/);
  if (!match) throw unauthenticated();
  const user = await userForToken(match[1]);
  if (!user) throw unauthenticated();
  req.user = user;
  req.sessionTokenHash = hashToken(match[1]);
  next();
}

const hasRole = (user, ...codes) => user.roles.some((r) => codes.includes(r.role));
const isSuperAdmin = (user) => hasRole(user, 'SUPER_ADMIN');

// True if the user can work on this canteen's data (its admin/staff, or Super Admin).
function canManageCanteen(user, canteenId, allowed = ['CANTEEN_ADMIN', 'CANTEEN_STAFF']) {
  if (isSuperAdmin(user)) return true;
  return user.roles.some((r) => allowed.includes(r.role) && r.canteenId === canteenId);
}

// Middleware factory: user must hold at least one of these roles.
const requireRole = (...codes) => (req, res, next) => {
  if (!hasRole(req.user, ...codes)) throw forbidden();
  next();
};

function assertCanteenAccess(user, canteenId, allowed) {
  if (!canManageCanteen(user, canteenId, allowed)) throw forbidden('You can only manage your own canteen');
}

module.exports = {
  hashToken, newToken, userForToken, requireAuth, requireRole, hasRole, isSuperAdmin, canManageCanteen, assertCanteenAccess
};
