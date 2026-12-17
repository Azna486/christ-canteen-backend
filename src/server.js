require('dotenv').config();
const express = require('express');
const { pool } = require('./db');
const { errorHandler } = require('./lib/errors');

const app = express();
app.disable('x-powered-by');
// Keep the raw body too: payment webhooks are verified against the exact bytes sent.
app.use(express.json({ limit: '100kb', verify: (req, res, buf) => { req.rawBody = buf; } }));

const api = express.Router();

// Health check: confirms the server and database both work
api.get('/health', async (req, res) => {
  const { rows } = await pool.query('SELECT count(*)::int AS canteens FROM canteens');
  res.json({ status: 'ok', canteens: rows[0].canteens });
});

// Modules
api.use('/auth', require('./modules/auth/routes'));
api.use('/', require('./modules/menu/routes'));
api.use('/', require('./modules/menu/admin'));
api.use('/orders', require('./modules/orders/routes'));
api.use('/', require('./modules/payments/routes'));
api.use('/', require('./modules/lifecycle/routes'));
api.use('/', require('./modules/tokens/routes'));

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
}

module.exports = app;
