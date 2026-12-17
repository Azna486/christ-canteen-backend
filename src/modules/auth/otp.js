// Task 2: Email + OTP login (Research answer #1: verified CHRIST email + OTP
// when university SSO isn't available). Register number alone is never accepted.
const crypto = require('crypto');
const express = require('express');
const { pool, withTransaction } = require('../../db');
const { AppError, badRequest } = require('../../lib/errors');
const { sendMail } = require('../../lib/mailer');
const v = require('../../lib/validate');

const router = express.Router();
const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const COOLDOWN_SECONDS = 30;
const MAX_PER_10_MIN = 3;

// Only university emails (subdomains too, e.g. name@mca.christuniversity.in).
function allowedDomains() {
  return (process.env.ALLOWED_EMAIL_DOMAINS || 'christuniversity.in')
    .split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
}
function isUniversityEmail(email) {
  const domain = email.split('@')[1] || '';
  return allowedDomains().some((d) => domain === d || domain.endsWith('.' + d));
}

function secret() {
  if (process.env.OTP_SECRET) return process.env.OTP_SECRET;
  if (process.env.NODE_ENV === 'production') throw new Error('OTP_SECRET is not set');
  return 'dev-otp-secret';
}
// Only a keyed hash of the code is stored, never the code itself.
const hashCode = (email, code) => crypto.createHmac('sha256', secret()).update(`${email}:${code}`).digest('hex');

// "azna.reefa" -> "Azna Reefa" (students can be renamed by an admin later)
function nameFromEmail(email) {
  return email.split('@')[0].split(/[._-]+/).filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ').slice(0, 80) || 'Student';
}

// POST /auth/otp/request  { "email": "name@christuniversity.in" }
router.post('/otp/request', async (req, res) => {
  const email = v.email(req.body && req.body.email);
  if (!isUniversityEmail(email)) {
    // Canteen staff added by an admin may use a non-university email.
    const staff = await pool.query(
      `SELECT 1 FROM users u JOIN canteen_user_roles cur ON cur.user_id = u.id JOIN roles r ON r.id = cur.role_id
        WHERE lower(u.email) = $1 AND u.status = 'ACTIVE' AND r.code <> 'STUDENT' LIMIT 1`, [email]);
    if (!staff.rows.length) {
      throw badRequest(`Use your CHRIST University email (…@${allowedDomains()[0]})`, { email: 'domain' });
    }
  }

  const recent = await pool.query(
    `SELECT count(*)::int AS n,
            max(created_at) > now() - make_interval(secs => $2) AS too_soon
       FROM email_otps WHERE lower(email) = $1 AND created_at > now() - interval '10 minutes'`,
    [email, COOLDOWN_SECONDS]
  );
  if (recent.rows[0].too_soon) {
    throw new AppError(429, 'TOO_MANY_REQUESTS', `Please wait ${COOLDOWN_SECONDS} seconds before asking for another code`);
  }
  if (recent.rows[0].n >= MAX_PER_10_MIN) {
    throw new AppError(429, 'TOO_MANY_REQUESTS', 'Too many codes requested. Try again in 10 minutes.');
  }

  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await withTransaction(async (client) => {
    // Only the newest code works.
    await client.query('UPDATE email_otps SET consumed_at = now() WHERE lower(email) = $1 AND consumed_at IS NULL', [email]);
    await client.query(
      `INSERT INTO email_otps (email, code_hash, expires_at, requested_ip)
       VALUES ($1, $2, now() + make_interval(mins => $3), $4)`,
      [email, hashCode(email, code), CODE_MINUTES, req.ip || null]
    );
  });

  await sendMail({
    to: email,
    subject: `${code} is your CHRIST Canteen login code`,
    text: `Your login code is ${code}\n\nIt works for ${CODE_MINUTES} minutes. If you didn't ask for it, ignore this email.\n\nCHRIST Canteen`
  });

  // Same answer whether or not the email already has an account.
  res.json({ ok: true, expiresInMinutes: CODE_MINUTES, message: `We've sent a 6-digit code to ${email}` });
});

// POST /auth/otp/verify  { "email": "...", "code": "123456" }
// Returns a session like /auth/login. New students get an account on first login.
async function verify(req, startSession, userForToken) {
  const email = v.email(req.body && req.body.email);
  const code = String((req.body && req.body.code) || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) throw badRequest('Enter the 6-digit code from the email', { code: 'invalid' });

  // Check the code; record a wrong attempt even though we then reject the request.
  const outcome = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, code_hash, attempts FROM email_otps
        WHERE lower(email) = $1 AND consumed_at IS NULL AND expires_at > now()
        ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [email]
    );
    if (!rows.length) return { ok: false, reason: 'EXPIRED' };
    const otp = rows[0];
    const a = Buffer.from(otp.code_hash, 'hex');
    const b = Buffer.from(hashCode(email, code), 'hex');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      await client.query('UPDATE email_otps SET consumed_at = now() WHERE id = $1', [otp.id]);
      return { ok: true };
    }
    const attempts = otp.attempts + 1;
    await client.query(
      `UPDATE email_otps SET attempts = $2::smallint, consumed_at = CASE WHEN $3::boolean THEN now() END WHERE id = $1`,
      [otp.id, attempts, attempts >= MAX_ATTEMPTS]);
    return { ok: false, reason: attempts >= MAX_ATTEMPTS ? 'LOCKED' : 'WRONG', left: MAX_ATTEMPTS - attempts };
  });

  if (!outcome.ok) {
    if (outcome.reason === 'EXPIRED') throw new AppError(400, 'OTP_INVALID', 'This code has expired or was already used. Ask for a new one.');
    if (outcome.reason === 'LOCKED') throw new AppError(429, 'OTP_TOO_MANY_ATTEMPTS', 'Too many wrong tries. Ask for a new code.');
    throw new AppError(400, 'OTP_INVALID', `That code isn't right. ${outcome.left} ${outcome.left === 1 ? 'try' : 'tries'} left.`, { code: 'wrong' });
  }

  // Find or create the account.
  const userId = await withTransaction(async (client) => {
    const u = await client.query('SELECT id, status FROM users WHERE lower(email) = $1', [email]);
    if (u.rows.length) {
      if (u.rows[0].status !== 'ACTIVE') throw new AppError(403, 'ACCOUNT_DISABLED', 'This account is disabled. Contact the canteen.');
      return u.rows[0].id;
    }
    const created = await client.query(
      `INSERT INTO users (email, full_name, auth_provider) VALUES ($1, $2, 'EMAIL_OTP') RETURNING id`,
      [email, nameFromEmail(email)]);
    await client.query(
      `INSERT INTO canteen_user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE code = 'STUDENT'`,
      [created.rows[0].id]);
    return created.rows[0].id;
  });

  const token = await startSession(userId, req);
  return { token, user: await userForToken(token) };
}

module.exports = { router, verify, isUniversityEmail };
