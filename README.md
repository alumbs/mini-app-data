# mini-app-data

A shared JSON-blob data backend for small internal single-page apps (the kind that used to just use `localStorage`). Each app gets a public app key and a list of allowed origins; the server checks the request's `Origin`/`Referer` header before allowing reads or writes, similar to how Firebase's public web API keys work.

## How it works

- Each registered app has one JSON blob (`app_data.data`), whatever shape that app wants internally (e.g. `{ orders: [...], settings: {...} }`).
- Each app has two keys:
  - `app_key` — public, read-only. Safe to embed in a page or share a link with — anyone with it can `GET` the app's data, nothing more.
  - `write_key` — also technically visible in front-end code, but required on every `PUT`. The intent isn't to stop a determined attacker (it's still a client-side secret) — it's to stop a regular person with a shared read-only link from accidentally or casually mutating/deleting your data. Think of it as a "you need to opt in to editing" gate, not a cryptographic guarantee.
- Public API (used by the mini-apps themselves):
  - `GET /api/data` — header `X-App-Key: pub_xxx` → returns the app's JSON blob (`{}` if none yet). Origin must be in `allowed_origins`, or 403.
  - `PUT /api/data` — headers `X-App-Key: pub_xxx` and `X-Write-Key: wr_xxx` → replaces the blob wholesale. Origin check as above, plus `X-Write-Key` must match the app's current `write_key` or it 403s.
- Admin API + page (`/admin`) — used to register new apps, view/regenerate their keys:
  - All `/admin/api/*` routes require header `X-Admin-Token: <ADMIN_TOKEN env var>`
  - The admin page at `/admin` is a small HTML/JS UI over the same API — paste the admin token once, it's kept in the browser's own localStorage.
  - Each app card shows its `app_key` and `write_key`, with a "Regenerate Write Key" button — regenerating immediately invalidates the old write key (any front-end using the old one loses write access until updated with the new one).

## Running it

`docker-compose.yml` bundles everything needed — Postgres, the API server, and the admin frontend — as one deployable unit. Postgres data persists in a named Docker volume (`db_data`) across restarts/redeploys.

```
cp .env.example .env   # fill in POSTGRES_PASSWORD and ADMIN_TOKEN
docker compose up -d --build
```

The `app` container runs `db/migrate.js` (creates tables if they don't exist) on every boot, then starts the server. It waits for Postgres's healthcheck before starting.

## Environment variables

See `.env.example`:
- `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` — used to provision the bundled Postgres container; `docker-compose.yml` passes these to the app as discrete `PGHOST`/`PGPORT`/`PGUSER`/`PGPASSWORD`/`PGDATABASE` env vars (not a hand-built connection-string URL, since special characters like `#` or `@` in the password would break URL parsing)
- `ADMIN_TOKEN` — secret required for all `/admin/api/*` routes and the admin page
- `DATABASE_URL` / `PORT` — only needed if running `server.js` directly without Docker Compose (e.g. pointing at an external Postgres); `PGHOST` etc. take priority over `DATABASE_URL` if both are set

Passwords can safely contain any character — generate one with e.g. `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`.

## Deploying (Coolify)

1. Point a Coolify app at this repo with **Docker Compose** as the build pack (not plain Dockerfile) so it picks up `docker-compose.yml` and runs both the `db` and `app` services together.
2. Set `POSTGRES_PASSWORD` and `ADMIN_TOKEN` as env vars in Coolify (long random secrets) — `POSTGRES_USER`/`POSTGRES_DB` can keep their defaults or be overridden too.
3. Make sure Coolify is configured to persist the `db_data` volume across deploys (this is Coolify's default behavior for named volumes).
4. The `app` service only `expose`s port 3000 to the internal Docker network (not published to the host), so it won't collide with anything else already using that port on the server. Coolify auto-detects the exposed port and routes your assigned domain to it via its own proxy.
5. Deploy. Visit `https://<your-domain>/admin`, paste in `ADMIN_TOKEN`, and register your first app to get its `app_key`.

## Using it from a mini-app

Replace `localStorage.getItem`/`setItem` calls with:

```js
const APP_KEY = 'pub_xxx';   // from the admin page — safe to hardcode, read-only
const API_BASE = 'https://<your-domain>';

async function loadData() {
  const res = await fetch(`${API_BASE}/api/data`, { headers: { 'X-App-Key': APP_KEY } });
  if (!res.ok) throw new Error('Failed to load data');
  return res.json();
}

// writeKey should come from wherever your app stores it (e.g. a prompt +
// localStorage, so anyone with just the page link can't write without it).
async function saveData(data, writeKey) {
  const res = await fetch(`${API_BASE}/api/data`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-App-Key': APP_KEY, 'X-Write-Key': writeKey },
    body: JSON.stringify(data)
  });
  if (!res.ok) throw new Error('Failed to save data');
}
```

The app's registered "allowed origins" must include the exact scheme+host the mini-app is served from (e.g. `https://alumbsinternalapps.example.com`), or requests will be rejected with 403.
