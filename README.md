# Ka Qaybgal

[**Open the live demo**](https://ka-qaybgal-hafsa.hafsa-2265.chatgpt.site) · Somali / English · Fictional demonstration data

**Kulamo. Fursado. Bulsho.** — Events, opportunities, community.

A Somali-first campus event platform by **Hafsa Saleban**. Students discover events, reserve a place, and receive a QR ticket. Organizers manage capacity, waitlists, attendance, and CSV exports in one workspace.

## Features

- Somali and English interfaces with saved language preference.
- Event search, category filters, and date filters.
- SQLite registration with transaction-protected capacity limits.
- First-in, first-out waitlists; cancellations and capacity increases promote waiting attendees.
- Unique QR tickets, private share links, saved tickets, cancellation, and print/PDF.
- Organizer dashboard: create events, change capacity, search attendees, export CSV, check in.
- Optional camera scanning where BarcodeDetector is supported; manual code entry everywhere.
- Duplicate registration and repeated check-in prevention.
- Responsive layouts, keyboard navigation, dialog focus handling, reduced-motion support.

## Run locally

Requires **Node.js 24.9+** and npm.

```sh
npm ci
cp .env.example .env
npm run dev
```

On Windows PowerShell, `Copy-Item .env.example .env` also works. Open **http://127.0.0.1:5174**. The development API runs on port 3002.

The demo contains six fictional events and sample attendees. Use a fictional name and an `@example.com` email. Organizer code: **`kaqaybgal-demo`**.

To run the production build locally:

```sh
npm run build
npm start
```

Express serves the complete app at **http://127.0.0.1:3002**. Set `PUBLIC_URL` in `.env` to that address so QR tickets point to the correct server. `npm run preview` serves only the frontend; use `npm start` for the full app.

## Try the complete journey

1. Register for an available event and open its QR ticket.
2. Register for **Kulanka xirfadlayaasha / Meet the professionals**, which begins full, to see a waitlist position.
3. Open Organizer and enter the demo code.
4. Select the full event and increase capacity by one. Refresh the waiting ticket to see it confirmed.
5. Select the ticket's event, paste its code, and check in. A second check-in is rejected.
6. Download the selected event's attendee list as CSV.

Camera access is optional and requires localhost or HTTPS. No camera data is uploaded; supported browsers detect QR codes locally.

## Stack and structure

React, TypeScript, Vite, Express, Node built-in SQLite, QRCode, Lucide, Helmet, and express-rate-limit. No external database or paid API is required.

```text
src/                 React views, bilingual copy, API client, styling
server/store.ts      SQLite schema, validation, transactions, waitlists
server/app.ts        HTTP routes, organizer authorization, QR and CSV
server/index.ts      Environment configuration and server startup
server/store.test.ts Business rules and HTTP integration tests
scripts/dev.mjs      Development process launcher
data/                Runtime database; excluded from version control
```

Registration uses a random bearer token. Public tickets omit email; organizer routes require the configured secret. SQL uses bound parameters. Capacity decisions, cancellation, and waitlist promotion run inside SQLite transactions.

## Validation

```sh
npm run check
npm test
npm run build
```

Tests cover capacity, FIFO promotion, duplicate email normalization, token renewal, capacity changes, invalid ticket states, input validation, HTTP registration, authorization, and QR generation. The GitHub Actions workflow runs checks on push and pull requests.

## Deployment

### Hosted edition: Cloudflare Workers and D1

The hosted edition preserves the React interface and runs the API in `worker/` against a persistent D1 database. It requires no Railway plan or local disk. Schema-only migrations are ordered in `drizzle/`; demonstration data is seeded separately through the authenticated demo-only seed route.

```sh
npm run build:site
npm run test:worker
```

The build embeds the frontend assets in one Worker module at `dist/server/index.js`. The Sites manifest binds D1 as `DB`. Hosted mutations use atomic SQL statements and D1 batches; seat selection and insertion happen in one statement, while cancellation and FIFO promotion share a batch. The hosted API limits mutations to 60 requests per IP per hour. Sample names and `@example.com` addresses are required in demo mode.

`worker/store.test.mjs` tests the production Worker bundle using real SQLite with a D1-compatible test adapter, including migrations, seeding, capacity, promotion, authorization, QR generation, and check-in. Hosted smoke checks also verify the real D1 service after deployment.

### Self-hosted Node edition

Use a **Node service with a persistent disk**, or the included Dockerfile. The backend cannot run on GitHub Pages.

| Variable | Purpose |
| --- | --- |
| `PUBLIC_URL` | Public HTTPS origin used in QR links, without a trailing path |
| `HOST` | `0.0.0.0` for containers and hosting platforms |
| `PORT` | HTTP port; default 3002 |
| `DATABASE_PATH` | SQLite file on persistent storage |
| `DEMO_MODE` | `true` for fictional demo; `false` for an empty live database |
| `ADMIN_TOKEN` | Organizer secret; at least 32 characters in live mode |

Build: `npm ci && npm run build`. Start: `npm start`. Health endpoint: `/api/health`. For Docker, set `PUBLIC_URL` and mount writable persistent storage at `/app/data`.

Use a separate fresh database when switching to live mode; disabling demo mode does not remove sample records. Back up SQLite consistently, including its WAL state. Use one app instance per database. Configure proxy trust and distributed rate limiting before scaling behind multiple proxies or instances.

## API overview

| Method | Path | Access |
| --- | --- | --- |
| GET | `/api/events` | Public |
| POST | `/api/events/:id/registrations` | Public; `{name,email}` |
| GET | `/api/tickets/:token` | Private ticket link |
| POST | `/api/tickets/:token/cancel` | Private ticket link |
| GET | `/api/tickets/:token/qr.svg` | Private ticket link |
| GET | `/api/admin/session` | Organizer |
| POST | `/api/admin/events` | Organizer |
| PATCH | `/api/admin/events/:id/capacity` | Organizer; `{capacity}` |
| GET | `/api/admin/events/:id/attendees` | Organizer |
| POST | `/api/admin/check-in` | Organizer; `{code,eventId}` |
| GET | `/api/admin/events/:id/export.csv` | Organizer |

Organizer authorization: `Authorization: Bearer <ADMIN_TOKEN>`.

## Scope

A working portfolio MVP with a shared organizer code, not individual staff accounts. Demo organizer access is intentionally public; use fictional information. Live deployments need private credentials and HTTPS. Ticket links authorize viewing and cancellation, so keep them private.

No payments, email delivery, password recovery, or automatic promotion notifications are implemented. Attendees see promotion on refresh. Saved ticket links stay in the current browser; keep a private copy to use another device. Check-in is allowed ahead of events for demonstrations. Event times display in the viewer's timezone.

Created by [Hafsa Saleban](https://github.com/hafsaZtudIO).
