// Task 8: Canteen team management (real staff accounts).
// - Super Admin can add Canteen Admins and Staff to any canteen.
// - A Canteen Admin can add / remove Staff at their own canteen.
// New team members log in with the email + code login.
const express = require('express');
const { pool, withTransaction } = require('../../db');
const { requireAuth, requireRole, assertCanteenAccess, isSuperAdmin } = require('../../lib/auth');
const { badRequest, conflict, forbidden, notFound } = require('../../lib/errors');
const { audit } = require('../../lib/audit');
const v = require('../../lib/validate');

const router = express.Router();
const ADMINS = ['CANTEEN_ADMIN', 'SUPER_ADMIN'];
const TEAM_ROLES = ['CANTEEN_ADMIN', 'CANTEEN_STAFF'];

function canteenParam(req) {
  const canteenId = v.intId(req.params.canteenId, 'canteenId');
  assertCanteenAccess(req.user, canteenId, ['CANTEEN_ADMIN']);
  return canteenId;
}

// Only the Super Admin may create or remove Canteen Admins.
function assertMayManageRole(user, role) {
  if (role === 'CANTEEN_ADMIN' && !isSuperAdmin(user)) throw forbidden('Only the Super Admin can add or remove canteen admins');
}

// GET /admin/canteens/:canteenId/team
router.get('/admin/canteens/:canteenId/team', requireAuth, requireRole(...ADMINS), async (req, res) => {
  const canteenId = canteenParam(req);
  const { rows } = await pool.query(
    `SELECT u.id, u.email, u.full_name, u.status, u.last_login_at, r.code AS role, cur.granted_at
       FROM canteen_user_roles cur
       JOIN roles r ON r.id = cur.role_id
       JOIN users u ON u.id = cur.user_id
      WHERE cur.canteen_id = $1
      ORDER BY (r.code = 'CANTEEN_ADMIN') DESC, u.full_name`,
    [canteenId]
  );
  res.json({
    data: rows.map((r) => ({
      userId: r.id, email: r.email, fullName: r.full_name, status: r.status, role: r.role,
      lastLoginAt: r.last_login_at, addedAt: r.granted_at, isYou: r.id === req.user.id
    }))
  });
});

// POST /admin/canteens/:canteenId/team  { "email": "...", "fullName": "...", "role": "CANTEEN_STAFF" }
router.post('/admin/canteens/:canteenId/team', requireAuth, requireRole(...ADMINS), async (req, res) => {
  const canteenId = canteenParam(req);
  const b = req.body || {};
  const email = v.email(b.email);
  const role = b.role;
  if (!TEAM_ROLES.includes(role)) throw badRequest('role must be CANTEEN_ADMIN or CANTEEN_STAFF', { role: 'invalid' });
  assertMayManageRole(req.user, role);
  const fullName = typeof b.fullName === 'string' ? b.fullName.trim().slice(0, 80) : '';

  const out = await withTransaction(async (client) => {
    let u = await client.query('SELECT id, full_name, status FROM users WHERE lower(email) = $1', [email]);
    let userId;
    if (u.rows.length) {
      userId = u.rows[0].id;
      if (u.rows[0].status !== 'ACTIVE') {
        await client.query(`UPDATE users SET status = 'ACTIVE', updated_at = now() WHERE id = $1`, [userId]);
      }
      if (fullName && fullName !== u.rows[0].full_name) {
        await client.query('UPDATE users SET full_name = $2, updated_at = now() WHERE id = $1', [userId, fullName]);
      }
    } else {
      if (!fullName) throw badRequest('Enter their name', { fullName: 'required' });
      const c = await client.query(
        `INSERT INTO users (email, full_name, auth_provider) VALUES ($1, $2, 'EMAIL_OTP') RETURNING id`, [email, fullName]);
      userId = c.rows[0].id;
    }
    // One team role per person per canteen: replace any existing one.
    const existing = await client.query(
      `SELECT r.code FROM canteen_user_roles cur JOIN roles r ON r.id = cur.role_id
        WHERE cur.user_id = $1 AND cur.canteen_id = $2`, [userId, canteenId]);
    if (existing.rows.some((r) => r.code === role)) throw conflict('ALREADY_EXISTS', 'This person is already on the team with that role');
    existing.rows.forEach((r) => assertMayManageRole(req.user, r.code));
    await client.query('DELETE FROM canteen_user_roles WHERE user_id = $1 AND canteen_id = $2', [userId, canteenId]);
    await client.query(
      `INSERT INTO canteen_user_roles (user_id, role_id, canteen_id, granted_by)
       SELECT $1, id, $2, $3 FROM roles WHERE code = $4`, [userId, canteenId, req.user.id, role]);
    await audit(client, { actorId: req.user.id, canteenId, entityType: 'ROLE', entityId: userId, action: 'GRANT_ROLE',
      before: existing.rows.length ? { role: existing.rows[0].code } : null, after: { email, role }, ip: req.ip });
    return { userId, email, role };
  });
  res.status(201).json(out);
});

// DELETE /admin/canteens/:canteenId/team/:userId  (removes them from this canteen and logs them out)
router.delete('/admin/canteens/:canteenId/team/:userId', requireAuth, requireRole(...ADMINS), async (req, res) => {
  const canteenId = canteenParam(req);
  const userId = v.uuid(req.params.userId, 'userId');
  if (userId === req.user.id) throw badRequest("You can't remove yourself");

  await withTransaction(async (client) => {
    const roles = await client.query(
      `SELECT r.code FROM canteen_user_roles cur JOIN roles r ON r.id = cur.role_id
        WHERE cur.user_id = $1 AND cur.canteen_id = $2`, [userId, canteenId]);
    if (!roles.rows.length) throw notFound('Not on this canteen team');
    roles.rows.forEach((r) => assertMayManageRole(req.user, r.code));
    await client.query('DELETE FROM canteen_user_roles WHERE user_id = $1 AND canteen_id = $2', [userId, canteenId]);
    await client.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
    await audit(client, { actorId: req.user.id, canteenId, entityType: 'ROLE', entityId: userId, action: 'REVOKE_ROLE',
      before: { role: roles.rows[0].code }, ip: req.ip });
  });
  res.json({ ok: true });
});

module.exports = router;
