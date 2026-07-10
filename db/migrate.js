const crypto = require('crypto');
const { pool } = require('./index');

const SQL = `
create extension if not exists pgcrypto;

create table if not exists apps (
  id uuid primary key default gen_random_uuid(),
  app_key text unique not null,
  name text not null,
  allowed_origins text[] not null default '{}',
  created_at timestamptz not null default now()
);

alter table apps add column if not exists write_key text unique;

create table if not exists app_data (
  app_id uuid primary key references apps(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
`;

function generateWriteKey() {
  return `wr_${crypto.randomBytes(6).toString('hex')}`;
}

async function backfillWriteKeys() {
  const { rows } = await pool.query('select id from apps where write_key is null');
  for (const row of rows) {
    await pool.query('update apps set write_key = $1 where id = $2', [generateWriteKey(), row.id]);
  }
  if (rows.length > 0) {
    console.log(`Backfilled write_key for ${rows.length} existing app(s).`);
  }
}

async function migrate() {
  await pool.query(SQL);
  await backfillWriteKeys();
  console.log('Migration complete.');
  await pool.end();
}

migrate().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
