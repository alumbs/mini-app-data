# mini-app-data

A shared JSON-blob data backend for small internal single-page apps (the kind that used to just use `localStorage`). Each app gets a public app key and a list of allowed origins; the server checks the request's `Origin`/`Referer` header before allowing reads or writes, similar to how Firebase's public web API keys work.

## How it works

- Each registered app has one JSON blob (`app_data.data`), whatever shape that app wants internally (e.g. `{ orders: [...], settings: {...} }`).
- Public API (used by the mini-apps themselves):
  - `GET /api/data` — header `X-App-Key: pub_xxx` → returns the app's JSON blob (`{}` if none yet)
  - `PUT /api/data` — same header, JSON body → replaces the blob wholesale
  - Both require the request's origin to be in that app's `allowed_origins` list, or they 403.
- Admin API + page (`/admin`) — used to register new apps and generate their keys:
  - All `/admin/api/*` routes require header `X-Admin-Token: <ADMIN_TOKEN env var>`
  - The admin page at `/admin` is a small HTML/JS UI over the same API — paste the admin token once, it's kept in the browser's own localStorage.

## Environment variables

See `.env.example`:
- `DATABASE_URL` — Postgres connection string
- `ADMIN_TOKEN` — secret required for all `/admin/api/*` routes and the admin page
- `PORT` — defaults to 3000

## Deploying (Coolify)

1. Point a Coolify app at this repo, Dockerfile build.
2. Attach/point it at a Postgres database, set `DATABASE_URL` accordingly.
3. Set `ADMIN_TOKEN` to a long random secret.
4. Deploy. On boot, the container runs `db/migrate.js` (creates tables if they don't exist) then starts the server.
5. Visit `https://<your-domain>/admin`, paste in `ADMIN_TOKEN`, and register your first app to get its `app_key`.

## Using it from a mini-app

Replace `localStorage.getItem`/`setItem` calls with:

```js
const APP_KEY = 'pub_xxx'; // from the admin page
const API_BASE = 'https://<your-domain>';

async function loadData() {
  const res = await fetch(`${API_BASE}/api/data`, { headers: { 'X-App-Key': APP_KEY } });
  if (!res.ok) throw new Error('Failed to load data');
  return res.json();
}

async function saveData(data) {
  const res = await fetch(`${API_BASE}/api/data`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-App-Key': APP_KEY },
    body: JSON.stringify(data)
  });
  if (!res.ok) throw new Error('Failed to save data');
}
```

The app's registered "allowed origins" must include the exact scheme+host the mini-app is served from (e.g. `https://alumbsinternalapps.example.com`), or requests will be rejected with 403.
