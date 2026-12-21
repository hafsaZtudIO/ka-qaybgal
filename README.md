# Ka Qaybgal

[**Open the portfolio demo**](https://hafsaztudio.github.io/ka-qaybgal/)

A Somali-first campus event **demo** by **Hafsa Saleban**. Published on GitHub Pages with no hosting-account or ChatGPT sign-in required.

## Try the demo

- Browse six fictional events in Somali or English.
- Register with a fictional name and an **@example.com** address.
- Open a QR ticket, copy its link, print it, or cancel it.
- Join the full event’s waitlist and try automatic FIFO promotion.
- Open Organizer with the public demo code **`kaqaybgal-demo`**.
- Create sample events, change capacity, search attendees, export CSV, and check in tickets.

All events, venues, and initial attendees are fictional. The demo banner remains visible. Do not enter real personal information; organizer access is intentionally shared for testing.

## Public browser demo

The GitHub Pages edition is an interactive, single-browser simulation. All sample events, registrations, and check-in changes are stored in each visitor’s localStorage. Different visitors do not share data. QR codes, event creation, capacity changes, waitlists, and CSV exports work within that browser. A copied ticket link cannot transfer its local record to another browser or device. No email is sent and no real admission is granted.

The Node/SQLite and Cloudflare/D1 backends remain in this repository for demonstrating the shared-server implementation. GitHub Pages does not run those servers or a database.

Build the browser edition with `npm run build:demo`. For a project subpath, set `VITE_BASE_PATH=/ka-qaybgal/` before building. The Pages workflow handles that automatically.

## Run locally

Requires Node.js 24.9+.

```sh
npm ci
cp .env.example .env
npm run dev
```

On Windows, `Copy-Item .env.example .env` also works. Open http://127.0.0.1:5174. The API runs on port 3002. Demo mode starts automatically, using a separate `data/ka-qaybgal-demo.sqlite` file.

To run one production server locally:

```sh
npm run build
npm start
```

Open http://127.0.0.1:3002 and set `PUBLIC_URL` to that address for correct QR links.

## Check and build

```sh
npm run check
npm test
npm run build:cloudflare
npm run test:worker
```

The tests cover capacity under parallel registration, waitlist promotion, duplicate registration, repeated check-in, QR generation, authorization, and sample initialization under simultaneous first visits. Tests use isolated in-memory databases.

## Direct Cloudflare hosting

The deployment outputs static assets to `dist/client` and a small API Worker to `dist/server/index.js`. `wrangler.jsonc` binds a dedicated D1 database named `ka-qaybgal-demo` as `DB`, with `DEMO_MODE=true`. The frontend uses Cloudflare’s static asset service. No OpenAI hosting API or authentication service is used.

Use Cloudflare’s Workers Free plan; request, CPU, database, and storage quotas apply.

1. Sign in with `npx wrangler@4.176.0 login`.
2. Create a dedicated database: `npx wrangler@4.176.0 d1 create ka-qaybgal-demo`.
3. Replace the database ID placeholder in `wrangler.jsonc` with the returned ID.
4. Apply the schema: `npx wrangler@4.176.0 d1 migrations apply ka-qaybgal-demo --remote`.
5. Build: `npm run build:cloudflare`.
6. Deploy: `npx wrangler@4.176.0 deploy --no-bundle`.

On its first event-list request, the demo initializes six sample events and 130 fictional attendees atomically. Deterministic event IDs and unique event/email pairs prevent duplicate samples if first visits happen together. One event starts full. Initial dates are relative to setup time.

## Structure

```text
src/                 React interface and shared sample data
worker/              Hosted API, D1 storage, sample initialization
server/              Self-hosted Express and SQLite backend
drizzle/             Ordered schema-only D1 migrations
wrangler.jsonc       Direct Cloudflare deployment configuration
```

Native registration and QR check-in work in the demo. Email delivery and payments are not implemented. In the browser demo, tickets and copied links work only in the browser where they were created. Waitlist promotions appear on refresh. Camera scanning is optional where supported, with manual code entry as a fallback.

## Live mode

Use a separate empty database and set `DEMO_MODE=false` to disable demo seeding and fictional-email restrictions. Set a private random `ADMIN_TOKEN` of at least 32 characters. The public demo code is accepted only in demo mode. Existing sample records are not erased when changing modes, so never reuse the demo database for real attendees.

Created by [Hafsa Saleban](https://github.com/hafsaZtudIO).
