const crypto = require('crypto');
const express = require('express');
const { pool } = require('../db');

const router = express.Router();

router.use(express.json({ limit: '2mb' }));

router.use((req, res, next) => {
  const token = req.get('x-admin-token');
  if (!token || token !== process.env.ADMIN_TOKEN) {
    return res.status(401).json({ error: 'Missing or invalid X-Admin-Token header.' });
  }
  next();
});

function generateAppKey(name) {
  const slug = (name || 'app')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30) || 'app';
  return `pub_${slug}_${crypto.randomBytes(4).toString('hex')}`;
}

function generateWriteKey() {
  return `wr_${crypto.randomBytes(6).toString('hex')}`;
}

router.get('/apps', async (req, res) => {
  const { rows } = await pool.query(
    `select a.id, a.app_key, a.write_key, a.name, a.allowed_origins, a.created_at,
            (ad.updated_at is not null) as has_data, ad.updated_at
     from apps a
     left join app_data ad on ad.app_id = a.id
     order by a.created_at desc`
  );
  res.json(rows);
});

router.post('/apps', async (req, res) => {
  const { name, allowed_origins } = req.body || {};
  if (!name || typeof name !== 'string') {
    return res.status(400).json({ error: 'name is required.' });
  }
  if (!Array.isArray(allowed_origins) || allowed_origins.some(o => typeof o !== 'string')) {
    return res.status(400).json({ error: 'allowed_origins must be an array of strings.' });
  }

  const appKey = generateAppKey(name);
  const writeKey = generateWriteKey();
  const { rows } = await pool.query(
    `insert into apps (app_key, write_key, name, allowed_origins) values ($1, $2, $3, $4) returning *`,
    [appKey, writeKey, name, allowed_origins]
  );
  res.status(201).json(rows[0]);
});

router.post('/apps/:id/regenerate-write-key', async (req, res) => {
  const writeKey = generateWriteKey();
  const { rows } = await pool.query(
    'update apps set write_key = $1 where id = $2 returning *',
    [writeKey, req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'App not found.' });
  res.json(rows[0]);
});

router.patch('/apps/:id', async (req, res) => {
  const { name, allowed_origins } = req.body || {};
  const fields = [];
  const values = [];
  let i = 1;

  if (name !== undefined) { fields.push(`name = $${i++}`); values.push(name); }
  if (allowed_origins !== undefined) {
    if (!Array.isArray(allowed_origins) || allowed_origins.some(o => typeof o !== 'string')) {
      return res.status(400).json({ error: 'allowed_origins must be an array of strings.' });
    }
    fields.push(`allowed_origins = $${i++}`);
    values.push(allowed_origins);
  }
  if (fields.length === 0) return res.status(400).json({ error: 'Nothing to update.' });

  values.push(req.params.id);
  const { rows } = await pool.query(
    `update apps set ${fields.join(', ')} where id = $${i} returning *`,
    values
  );
  if (!rows[0]) return res.status(404).json({ error: 'App not found.' });
  res.json(rows[0]);
});

router.delete('/apps/:id', async (req, res) => {
  const { rowCount } = await pool.query('delete from apps where id = $1', [req.params.id]);
  if (!rowCount) return res.status(404).json({ error: 'App not found.' });
  res.json({ ok: true });
});

router.get('/apps/:id/data', async (req, res) => {
  const { rows } = await pool.query('select data from app_data where app_id = $1', [req.params.id]);
  res.json(rows[0] ? rows[0].data : {});
});

router.put('/apps/:id/data', async (req, res) => {
  const data = req.body;
  if (data === undefined || typeof data !== 'object' || data === null) {
    return res.status(400).json({ error: 'Request body must be a JSON object or array.' });
  }
  const appCheck = await pool.query('select id from apps where id = $1', [req.params.id]);
  if (!appCheck.rows[0]) return res.status(404).json({ error: 'App not found.' });

  await pool.query(
    `insert into app_data (app_id, data, updated_at)
     values ($1, $2, now())
     on conflict (app_id) do update set data = excluded.data, updated_at = now()`,
    [req.params.id, JSON.stringify(data)]
  );
  res.json({ ok: true });
});

module.exports = router;
