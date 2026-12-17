require('dotenv').config();
const express = require('express');
const { pool } = require('./db');
const { errorHandler } = require('./lib/errors');
const { rateLimit, byIp } = require('./lib/rateLimit');
const { checkConfig } = require('./lib/config');

const { prod } = checkConfig();

const app = express();
app.disable('x-powered-by');

// Behind a hosting proxy (Render, Railway, Nginx…) set TRUST_PROXY=1 so
// rate limits see the student's real IP address, not the proxy's.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

// Menu photos (public). Mounted before the no-store header so phones can cache them.
const images = require('./modules/menu/images');
app.use('/uploads', (req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); }, images.serve);

// Security headers on every response.
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store'
  });
  if (prod) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});

// Keep the raw body too: payment webhooks are verified against the exact bytes sent.
app.use(express.json({ limit: '100kb', verify: (req, res, buf) => { req.rawBody = buf; } }));

const api = express.Router();

// Rate limits: per logged-in session where possible, otherwise per IP address.
const bySession = (req) => req.get('authorization') || byIp(req);
// Login is limited per email + IP: many students share one campus Wi-Fi IP address.
const byLogin = (req) => `${byIp(req)}|${String((req.body && req.body.email) || '').toLowerCase().slice(0, 254)}`;
api.post('/auth/login', rateLimit({ windowMs: 60000, max: 10, key: byLogin, message: 'Too many login attempts. Wait a minute and try again.' }));
api.post('/auth/otp/request', rateLimit({ windowMs: 600000, max: 10, key: byLogin, message: 'Too many code requests. Try again in a few minutes.' }));
api.post('/auth/otp/verify', rateLimit({ windowMs: 60000, max: 20, key: byLogin, message: 'Too many tries. Wait a minute.' }));
api.post('/orders', rateLimit({ windowMs: 60000, max: 15, key: bySession, message: 'Too many orders in a short time. Please wait a minute.' }));
api.post(/^\/orders\/[^/]+\/payment/, rateLimit({ windowMs: 60000, max: 20, key: bySession }));
api.post(/^\/admin\/canteens\/\d+\/tokens\//, rateLimit({ windowMs: 60000, max: 120, key: bySession }));
api.post('/payments/webhook', rateLimit({ windowMs: 60000, max: 300, key: byIp }));

// Health check: confirms the server and database both work
api.get('/health', async (req, res) => {
  const { rows } = await pool.query('SELECT count(*)::int AS canteens FROM canteens WHERE is_active');
  res.json({ status: 'ok', canteens: rows[0].canteens });
});

// Modules
api.use('/auth', require('./modules/auth/routes'));
api.use('/', require('./modules/menu/routes'));
api.use('/', require('./modules/menu/admin'));
api.use('/', images.router);
api.use('/orders', require('./modules/orders/routes'));
api.use('/', require('./modules/payments/routes'));
api.use('/', require('./modules/lifecycle/routes'));
api.use('/', require('./modules/tokens/routes'));
api.use('/notifications', require('./modules/notifications/routes'));
api.use('/', require('./modules/admin/team'));
api.use('/', require('./modules/admin/reports'));

app.use('/api/v1', api);

// Unknown routes
app.use((req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found', fields: {} } });
});

// Standard error format (from the API contract)
app.use(errorHandler);

if (require.main === module) {
  const port = process.env.PORT || 4000;
  app.listen(port, () => console.log(`Backend running on http://localhost:${port}`));

  // Every 30 seconds: expire unpaid orders whose 5-minute window ended and release their stock.
  const { expireStaleOrders } = require('./modules/orders/service');
  setInterval(() => {
    expireStaleOrders()
      .then((n) => { if (n) console.log(`Expired ${n} unpaid order(s)`); })
      .catch((e) => console.error('Expiry job failed:', e.message));
  }, 30000);

  // Every minute: closing-time reminder, and orders left at the end of the day (see orders/cancel.js).
  const { closingJob } = require('./modules/orders/cancel');
  setInterval(() => {
    closingJob()
      .then((r) => { if (r.uncollected || r.cancelled || r.reminded) console.log('End-of-day job:', r); })
      .catch((e) => console.error('End-of-day job failed:', e.message));
  }, 60000);

  // Every hour: remove login sessions that ended more than a day ago.
  setInterval(() => {
    pool.query(`DELETE FROM sessions WHERE expires_at < now() - interval '1 day' OR revoked_at < now() - interval '1 day'`)
      .catch((e) => console.error('Session cleanup failed:', e.message));
  }, 3600000);
}

module.exports = app;
