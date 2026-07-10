const express = require('express');
const { pool } = require('../db');
const { requestOrigin, isOriginAllowed } = require('../lib/origin');

const router = express.Router();

async function resolveApp(req, res, next) {
  const appKey = req.get('x-app-key');
  if (!appKey) return res.status(401).json({ error: 'Missing X-App-Key header.' });

  const { rows } = await pool.query('select * from apps where app_key = $1', [appKey]);
  const app = rows[0];
  if (!app) return res.status(403).json({ error: 'Unknown app key.' });

  const origin = requestOrigin(req);
  if (!isOriginAllowed(origin, app.allowed_origins)) {
    return res.status(403).json({ error: 'Origin not allowed for this app key.' });
  }

  req.app_ = app;
  next();
}

router.get('/data', resolveApp, async (req, res) => {
  const { rows } = await pool.query('select data from app_data where app_id = $1', [req.app_.id]);
  res.json(rows[0] ? rows[0].data : {});
});

function requireWriteKey(req, res, next) {
  const writeKey = req.get('x-write-key');
  if (!writeKey || writeKey !== req.app_.write_key) {
    return res.status(403).json({ error: 'Missing or invalid X-Write-Key header.' });
  }
  next();
}

router.put('/data', resolveApp, requireWriteKey, express.json({ limit: '2mb' }), async (req, res) => {
  const data = req.body;
  if (data === undefined || typeof data !== 'object' || data === null) {
    return res.status(400).json({ error: 'Request body must be a JSON object or array.' });
  }

  await pool.query(
    `insert into app_data (app_id, data, updated_at)
     values ($1, $2, now())
     on conflict (app_id) do update set data = excluded.data, updated_at = now()`,
    [req.app_.id, JSON.stringify(data)]
  );
  res.json({ ok: true });
});

module.exports = router;
