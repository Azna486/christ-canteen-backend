// Simple in-memory rate limiter (no extra packages).
// Stops one person hammering login, checkout or payment endpoints.
// Note: limits reset when the server restarts, and each server instance
// counts separately. Good enough for one server; use Redis if you scale out.
const { AppError } = require('./errors');

function rateLimit({ windowMs, max, key, message }) {
  const hits = new Map(); // key -> { count, resetAt }

  // Forget old entries now and then so memory doesn't grow.
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }, Math.max(windowMs, 60000)).unref();

  return (req, res, next) => {
    const k = key(req);
    const now = Date.now();
    let h = hits.get(k);
    if (!h || h.resetAt <= now) {
      h = { count: 0, resetAt: now + windowMs };
      hits.set(k, h);
    }
    h.count += 1;
    if (h.count > max) {
      res.set('Retry-After', String(Math.ceil((h.resetAt - now) / 1000)));
      throw new AppError(429, 'TOO_MANY_REQUESTS', message || 'Too many attempts. Please wait a minute and try again.');
    }
    next();
  };
}

const byIp = (req) => req.ip || 'unknown';
const byUser = (req) => (req.user ? `u:${req.user.id}` : `ip:${byIp(req)}`);

module.exports = { rateLimit, byIp, byUser };
