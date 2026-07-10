const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const SQL = `
create extension if not exists pgcrypto;

create table if not exists apps (
  id uuid primary key default gen_random_uuid(),
  app_key text unique not null,
  name text not null,
  allowed_origins text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists app_data (
  app_id uuid primary key references apps(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
`;

async function migrate() {
  await pool.query(SQL);
  console.log('Migration complete.');
  await pool.end();
}

migrate().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
