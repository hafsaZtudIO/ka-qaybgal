# Ka Qaybgal

[**Open Ka Qaybgal**](https://ka-qaybgal-hafsa.hafsa-2265.chatgpt.site)

A Somali-first event discovery and registration platform by **Hafsa Saleban**.

## Real events, clear registration

The public website lists online technology events checked against their organizers’ official pages. Listings link directly to official registration; Ka Qaybgal does not issue tickets or claim seat counts for third-party events.

The current Microsoft Reactor listings were checked on **20 December 2026**:

- [Durable Execution for Any Agent on Microsoft Foundry](https://developer.microsoft.com/en-us/reactor/events/27780/) — 6 January 2027, 19:00–20:00 UTC.
- [GitHub Copilot App Hands-On: Skills, Custom Agents, MCP, and Plugins](https://developer.microsoft.com/en-us/reactor/events/27813/) — 20 January 2027, 17:00–18:30 UTC.

Descriptions are short independent summaries. Schedules and registration availability may change; the organizer’s page is authoritative. Listings expire automatically after their scheduled end and are maintained in `src/onlineEvents.ts`; no automatic web scraping or scheduled refresh is configured.

## Access

Anyone can browse without signing in. External registrations happen on the organizer’s website, which controls its own requirements.

The hosted organizer workspace uses **Sign in with ChatGPT**, restricted server-side to Hafsa’s configured owner account. It uses the trusted identity headers supplied by Sites. There is no public organizer code or demo account. Owner identity is configured with the runtime secret `OWNER_EMAIL`.

For events Hafsa actually creates and manages, attendees register without an account and receive a QR ticket. Internal registrations use persistent D1 storage, capacity limits, FIFO waitlists, cancellation, duplicate checks, organizer check-in, and CSV export. No fictional events or attendees are seeded.

## Stack

React, TypeScript, Vite, Cloudflare Workers, D1, QRCode, and Lucide. A self-hosted Express/Node SQLite backend is also included.

```text
src/onlineEvents.ts     Verified external event listings and official links
src/                   Somali/English interface and browser ticket storage
worker/index.mjs       Hosted routes and owner authorization
worker/store.mjs       Atomic D1 registration and waitlist operations
drizzle/               Ordered schema-only migrations
server/                Self-hosted Node/Express edition
```

## Check and build

Requires Node.js 24.9+.

```sh
npm ci
npm run check
npm test
npm run build:site
npm run test:worker
```

The hosted build embeds frontend assets in `dist/server/index.js`. `.openai/hosting.json` binds the persistent D1 database as `DB`. Sites applies the schema migrations during deployment. GitHub Actions runs the checks for both editions.

Tests cover registration capacity under parallel requests, FIFO promotion, duplicate prevention, ticket renewal, repeated check-in, owner authorization, cross-site write rejection, QR generation, and preservation of genuine events during sample cleanup. Test fixtures exist only in isolated in-memory test databases.

## Runtime configuration

| Variable | Hosted purpose |
| --- | --- |
| `OWNER_EMAIL` | Private owner account allowed to manage events through ChatGPT sign-in |
| `PUBLIC_URL` | Site origin encoded in QR tickets |
| `MAINTENANCE_TOKEN` | Temporary one-time sample-removal authorization; unset after cleanup |

The sample-removal handler only targets the six known sample event IDs from the original development version. It is unavailable when `MAINTENANCE_TOKEN` is unset. It does not remove genuine events. Demo seeding has been removed.

## Self-hosted Node edition

Copy `.env.example` to `.env`, set a private random `ADMIN_TOKEN` of at least 32 characters, then run `npm run dev`. The frontend runs on port 5174 and the API on 3002. The self-hosted edition uses the private organizer code instead of Sites identity. It starts with an empty database.

For production, run `npm run build` and `npm start`, configure `PUBLIC_URL`, and store `DATABASE_PATH` on persistent storage. The included Dockerfile supports Node hosting. The API cannot run on GitHub Pages.

## Current scope

Native tickets are displayed in the browser and can be printed; email delivery and payments are not implemented. Keep ticket links private because they grant ticket access. Waitlist promotion is visible when a ticket is refreshed. Events display times in the viewer’s timezone. Listings from external organizers do not enter the local attendee database.

Created by [Hafsa Saleban](https://github.com/hafsaZtudIO).
