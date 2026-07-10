const path = require('path');
const express = require('express');
const { pool } = require('./db');
const { requestOrigin } = require('./lib/origin');

const app = express();
const PORT = process.env.PORT || 3000;

if (!process.env.PGHOST && !process.env.DATABASE_URL) {
  console.error('Either PGHOST (+ PGUSER/PGPASSWORD/PGDATABASE) or DATABASE_URL env var is required.');
  process.exit(1);
}
if (!process.env.ADMIN_TOKEN) {
  console.error('ADMIN_TOKEN env var is required.');
  process.exit(1);
}

// Reflect the request's Origin for API routes so browsers accept the response.
// The actual security check (is this origin allowed for this app key?) happens
// per-request inside routes/api.js — this only unblocks the browser's CORS gate.
app.use('/api', (req, res, next) => {
  const origin = requestOrigin(req);
  if (origin) {
    res.header('Access-Control-Allow-Origin', origin);
    res.header('Vary', 'Origin');
  }
  res.header('Access-Control-Allow-Headers', 'Content-Type, X-App-Key, X-Write-Key');
  res.header('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.get('/', (req, res) => res.redirect('/admin'));

app.use('/api', require('./routes/api'));
app.use('/admin/api', require('./routes/admin'));
app.use('/admin', express.static(path.join(__dirname, 'public/admin')));

app.get('/healthz', async (req, res) => {
  try {
    await pool.query('select 1');
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) });
  }
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error.' });
});

app.listen(PORT, () => {
  console.log(`mini-app-data listening on port ${PORT}`);
});
