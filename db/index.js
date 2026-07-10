const { Pool } = require('pg');

// Prefer discrete fields over DATABASE_URL: a hand-built connection-string URL
// breaks if the password contains characters like # @ % that need URL-encoding.
// Passing fields directly to `pg` avoids that class of bug entirely.
const pool = process.env.PGHOST
  ? new Pool({
      host: process.env.PGHOST,
      port: Number(process.env.PGPORT) || 5432,
      user: process.env.PGUSER,
      password: process.env.PGPASSWORD,
      database: process.env.PGDATABASE
    })
  : new Pool({ connectionString: process.env.DATABASE_URL });

module.exports = { pool };
