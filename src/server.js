require('dotenv').config();
const express = require('express');
const { pool } = require('./db');

const app = express();
app.use(express.json());

// Health check: confirms the server and database both work
app.get('/api/v1/health', async (req, res) => {
  const { rows } = await pool.query('SELECT count(*)::int AS canteens FROM canteens');
  res.json({ status: 'ok', canteens: rows[0].canteens });
});

// Each module's routes get added here later, e.g.
// app.use('/api/v1/auth', require('./modules/auth/routes'));

// Unknown routes
app.use((req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found', fields: {} } });
});

// Standard error format (from the API contract)
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({
    error: {
      code: err.code && err.status ? err.code : 'INTERNAL_ERROR',
      message: err.publicMessage || 'Something went wrong',
      fields: err.fields || {}
    }
  });
});

const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`Backend running on http://localhost:${port}`));
