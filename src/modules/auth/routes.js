// Task 2: Authentication
const express = require('express');
const { pool } = require('../../db');
const { hashToken, newToken, userForToken, requireAuth } = require('../../lib/auth');
const { AppError, unauthenticated } = require('../../lib/errors');
const v = require('../../lib/validate');

const router = express.Router();
const SESSION_HOURS = Number(process.env.SESSION_HOURS || 12);

// Test login is for development only. It is switched off in production,
// where students will log in with university SSO or email + OTP.
const testLoginEnabled = () => process.env.NODE_ENV !== 'production';

async function startSession(userId, req) {
  const token = newToken();
  await pool.query(
    `INSERT INTO sessions (user_id, token_hash, expires_at, user_agent, ip_address)
     VALUES ($1, $2, now() + make_interval(hours => $3), $4, $5)`,
    [userId, hashToken(token), SESSION_HOURS, (req.get('user-agent') || '').slice(0, 300), req.ip || null]
  );
  await pool.query('UPDATE users SET last_login_at = now() WHERE id = $1', [userId]);
  return token;
}

// POST /auth/login  { "email": "student1@test.christuniversity.in" }
router.post('/login', async (req, res) => {
  if (!testLoginEnabled()) {
    throw new AppError(404, 'NOT_FOUND', 'Test login is disabled');
  }
  const email = v.email(req.body && req.body.email);
  const { rows } = await pool.query(
    'SELECT id, status FROM users WHERE lower(email) = $1',
    [email]
  );
  if (!rows.length) throw new AppError(401, 'UNAUTHENTICATED', 'No account with that email');
  if (rows[0].status !== 'ACTIVE') throw new AppError(403, 'ACCOUNT_DISABLED', 'This account is disabled');

  const token = await startSession(rows[0].id, req);
  const user = await userForToken(token);
  res.json({ token, expiresInHours: SESSION_HOURS, user });
});

// Email + OTP login (the real login method for students)
const otp = require('./otp');
router.use('/', otp.router);
router.post('/otp/verify', async (req, res) => {
  res.json(await otp.verify(req, startSession, userForToken));
});

// POST /auth/logout
router.post('/logout', requireAuth, async (req, res) => {
  await pool.query('UPDATE sessions SET revoked_at = now() WHERE token_hash = $1', [req.sessionTokenHash]);
  res.json({ ok: true });
});

// GET /auth/me
router.get('/me', requireAuth, async (req, res) => {
  if (!req.user) throw unauthenticated();
  res.json({ user: req.user });
});

module.exports = router;
