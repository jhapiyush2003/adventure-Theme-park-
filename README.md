# Adventure World

A theme park website and booking platform: attraction discovery, ticket booking, customer accounts, an admin dashboard, an app-style mobile interface and an installable PWA, all from one codebase.

> **Payments are demonstrations only.** There is no payment gateway anywhere in this project. UPI, Credit Card and Debit Card are simulated and clearly labelled *DEMO MODE — NO REAL MONEY WILL BE CHARGED.* Only **Pay at Park** is a real workflow, and it collects nothing online. See [Demo payment explanation](#demo-payment-explanation).

## Contents
1. [Features](#features) · 2. [Stack](#technology-stack) · 3. [Architecture](#architecture) · 4. [Local development](#installation-and-local-development) · 5. [Environment variables](#environment-variables) · 6. [Database](#database-setup-and-migration) · 7. [API](#api-documentation) · 8. [Demo payments](#demo-payment-explanation) · 9. [Testing](#testing) · 10. [Deployment](#deployment) · 11. [Images](#adding-photography) · 12. [ZIP contents](#zip-contents)

## Features
- **Desktop site:** cinematic home page, five park zones, featured attractions, dining, events, visitor information and contact.
- **Attractions:** list and detail pages, search, category, thrill level and rider-height filters, duration, height limits, age guidance, accessibility notes, visitor guidelines, related attractions. All data comes from PostgreSQL.
- **Booking:** choose date, ticket types and quantities; server-side pricing; customer details; review; payment mode; unique reference (`AW-XXXXXXXX`); confirmation. Ticket types: adult, child, family, group (minimum 10), weekday, weekend, special. Daily availability limits are enforced under concurrency.
- **Four payment modes:** UPI, Credit Card, Debit Card (all simulated) and Pay at Park.
- **Accounts:** register, sign in, sign out, bcrypt-hashed passwords, profile, booking history, booking details, cancellation requests, password change (signs out other devices).
- **Admin dashboard:** statistics from real records, booking search/filter/status management (including cancellation approval), attraction and category CRUD, ticket price/package/availability management, customer list with booking history and account disabling.
- **Mobile:** a separate app-style interface below 768 px with a fixed five-tab bar (Home, Explore, Attractions, My Bookings, Profile), safe-area support, bottom sheets, sticky booking bar and splash screen.
- **PWA:** manifest, icons (including maskable and Apple touch), service worker, offline page, standalone display, install prompt on Android Chrome and install instructions on iOS Safari.

## Technology stack
| Layer | Technology |
|---|---|
| Frontend | React 18, React Router 7, Vite 8, plain CSS design system |
| Backend | Node 20+, Express 4, `pg`, Zod validation, bcryptjs, JWT, helmet, express-rate-limit |
| Database | PostgreSQL 14+ (SQL migrations in `backend/migrations`) |
| Hosting target | Vercel (frontend), Render Web Service (backend), Render PostgreSQL (database) |

## Architecture
```
Browser (desktop UI / mobile app shell / PWA)
   │  HTTPS, JSON, Authorization: Bearer <JWT>
   ▼
Express API (/api)  ── validation (Zod) ── authz middleware ── routes
   │  parameterised SQL only
   ▼
PostgreSQL: users, categories, attractions, ticket_types, bookings, booking_items
```
- `frontend/` and `backend/` are independent apps. The frontend calls the API at `VITE_API_URL` (empty in local dev; Vite proxies `/api` to port 4000).
- The mobile and desktop interfaces share pages and data code. `useIsMobile()` (max-width 768 px) switches the layout shell and a few screens.
- Prices are **never** taken from the client. The server recomputes totals from `ticket_types` and snapshots unit prices into `booking_items`, so later price edits do not alter existing bookings.
- Tokens are sent in the `Authorization` header, not cookies. The browser never attaches that header on its own, so classic CSRF does not apply. The trade-off is that the token lives in `localStorage`, so the XSS defences below matter.

## Installation and local development
Requirements: Node 20+, PostgreSQL 14+ (local or hosted).

```bash
# 1. Database
createdb adventure_world

# 2. Backend
cd backend
cp .env.example .env          # edit DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm ci
npm run setup                 # applies migrations, seeds the catalogue, creates the admin
npm run dev                   # http://localhost:4000

# 3. Frontend (new terminal)
cd frontend
cp .env.example .env          # leave VITE_API_URL empty locally
npm ci
npm run dev                   # http://localhost:5173
```
Generate a secret: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

## Environment variables
**Backend** (`backend/.env.example`)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (required) |
| `DATABASE_SSL` | `true` when connecting from outside Render |
| `JWT_SECRET` | 32+ random characters. **The server refuses to start in production without it.** |
| `JWT_EXPIRES_IN` | Token lifetime, default `7d` |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins (exact match) |
| `PARK_TIMEZONE` | Default `Asia/Kolkata`; decides "today" and weekday/weekend |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Used by `npm run seed` to create the first admin (password 12+ chars) |
| `PORT`, `NODE_ENV` | Standard |

**Frontend** (`frontend/.env.example`): `VITE_API_URL`, the backend origin without a trailing slash.

Never commit `.env` files. `.gitignore` excludes them; only `.env.example` files are included.

## Database setup and migration
- `npm run migrate` applies `backend/migrations/*.sql` in order and records them in `schema_migrations`. The server also runs pending migrations on boot.
- `npm run seed` upserts the catalogue (5 categories, 11 attractions, 7 ticket types) and optionally the admin. It **never creates bookings, customers or payments**, and re-running it does not overwrite admin edits.
- **Neon to Render migration** (scripts in `scripts/`, tested here against local PostgreSQL only):
  1. `DATABASE_URL=<neon> ./scripts/db-inspect.sh` — tables, row counts, foreign keys.
  2. `SOURCE_DATABASE_URL=<neon> ./scripts/db-backup.sh` — verified backup.
  3. Create an **empty** Render PostgreSQL database.
  4. `SOURCE_DATABASE_URL=<neon> TARGET_DATABASE_URL=<render-external-url> CONFIRM_MIGRATE=yes ./scripts/db-migrate-to-render.sh` — copies everything, compares row counts for every table, and resets ID sequences.
  5. Point the backend's `DATABASE_URL` at Render, test, and keep Neon untouched as the rollback until you are satisfied.

  The script only reads the source, refuses to run without `CONFIRM_MIGRATE=yes`, and refuses a non-empty target.
- **If your existing Neon schema differs from `001_init.sql`**, this project's tables will not match it. Run `db-inspect.sh` first and write a mapping migration before moving data. This codebase was built fresh and was not derived from your original repository.

## API documentation
Base path `/api`. Errors: `{ "error": { "code", "message", "details?" } }`. Money is whole rupees. Dates are `YYYY-MM-DD`.

| Method & path | Auth | Description |
|---|---|---|
| `GET /health` | – | Liveness |
| `GET /demo-notice` | – | Demo banner and receipt label text |
| `POST /auth/register` `{name,email,password,phone?}` | – | Create account, returns `{token,user}` |
| `POST /auth/login` `{email,password}` | – | Returns `{token,user}` |
| `GET /auth/me` · `PATCH /auth/me` | user | Profile |
| `POST /auth/change-password` | user | Rotates token; other sessions end |
| `GET /categories` | – | Categories with counts |
| `GET /attractions?search&category&thrill&max_height&featured&sort` | – | Active attractions |
| `GET /attractions/:slug` | – | Detail plus related |
| `GET /ticket-types?date=` | – | Prices; with `date`, validity and remaining availability |
| `POST /bookings` `{visit_date,items:[{ticket_type_id,quantity}],customer:{name,email,phone}}` | user | Create `PENDING` booking, price computed server-side |
| `GET /bookings` · `GET /bookings/:reference` | user | Own bookings only |
| `POST /bookings/:reference/payment` `{mode, demo_outcome?}` | user | `mode`: `UPI`/`CREDIT_CARD`/`DEBIT_CARD`/`PAY_AT_PARK`; `demo_outcome`: `SUCCESS`/`FAILURE` (required for simulated modes, forbidden for Pay at Park). Unknown fields, including card data, are rejected |
| `POST /bookings/:reference/cancel-request` `{reason?}` | user | Pending cancels immediately; confirmed becomes `CANCELLATION_REQUESTED` |
| `GET /admin/stats` | admin | Dashboard figures |
| `GET /admin/bookings?search&status&payment_status&payment_mode&from&to&page` · `GET /admin/bookings/:reference` · `PATCH /admin/bookings/:reference/status` | admin | Manage bookings |
| `GET/POST /admin/attractions` · `PUT/DELETE /admin/attractions/:id` | admin | Attraction CRUD |
| `POST /admin/categories` · `PUT/DELETE /admin/categories/:id` | admin | Category CRUD |
| `GET /admin/finance/summary · /transactions · /export.csv · /maintenance · /incidents · /audit-log`, `POST` transactions/maintenance/incidents, `PATCH` void/complete | admin | Finance dashboard, see docs/FINANCE_DASHBOARD.md |
| `GET/POST /admin/ticket-types` · `PUT/DELETE /admin/ticket-types/:id` | admin | Prices, packages, availability |
| `GET /admin/customers` · `GET/PATCH /admin/customers/:id` | admin | Customers; `PATCH {is_active}` |

## Food and dining
Order-ahead pickup from three restaurants: `/dining` (menu, cart, checkout), `/account/food` (my orders), `/staff/food` and `/admin/food-orders` (kitchen board), `/admin/food` (sold out and price). API under `/api/food`. Migration `005_food_ordering.sql` adds the tables and a **sample** menu: edit dishes and prices in your database or Admin > Food menu. Totals are always computed on the server from database prices. No online payment is simulated for food: customers pay at the counter on collection.

## Finance dashboard
Admin-only business intelligence at `/admin/overview`, `/admin/revenue`, `/admin/expenses`, `/admin/maintenance`, `/admin/profit-loss`, `/admin/reports`. Migrations `003` and `004` add its tables additively; run `npm run migrate` on deploy (existing data is untouched). Revenue comes only from posted ledger entries, never from simulated booking payments. Details: `docs/FINANCE_DASHBOARD.md`.

## Demo payment explanation
- **UPI, Credit Card, Debit Card:** the visitor sees a realistic form and a processing animation, and chooses whether to simulate success or failure. Card number, expiry, CVV, name and UPI ID are validated **in the browser only** and cleared on submit. The API receives just `mode` and `demo_outcome`, and the schema rejects anything else.
- **Statuses:** `PENDING`, `SIMULATED_SUCCESS`, `SIMULATED_FAILED`, `PAY_AT_PARK`. A database `CHECK` constraint makes `PAID` impossible, and the tables have no card or UPI columns.
- A simulated success **confirms the booking** but is described as a demo, not a payment. A simulated failure leaves the booking `PENDING` and retryable.
- No transaction IDs are generated. Demo receipts say **DEMO RECEIPT — NOT A VALID PAYMENT RECEIPT.**
- **Pay at Park:** confirms the booking, sets `PAY_AT_PARK`, and states that payment is due at the park.
- The admin dashboard shows "real online payments collected" as ₹0 and lists simulated figures separately under a demo label.

## Testing
```bash
# Backend: 60 integration tests (incl. finance and food) against a real PostgreSQL database (it DROPS and recreates the public schema, so use a throwaway DB)
createdb adventure_test
TEST_DATABASE_URL=postgres://localhost/adventure_test DATABASE_URL=postgres://localhost/adventure_test npm --prefix backend test

# Browser end-to-end (62 checks: all payment modes, accounts, admin, mobile, PWA, 11 viewport widths)
# needs Playwright for Python and a seeded DB with an admin:
pip install playwright && playwright install chromium
npm --prefix frontend run build && (cd frontend && npx vite preview --port 5173 &)   # API running on :4000 against the E2E database
E2E_DB=postgres://localhost/adventure_e2e frontend/e2e/reset.sh      # clean state; never run on real data
E2E_ADMIN_EMAIL=you@example.com E2E_ADMIN_PASSWORD='the-admin-password-you-seeded' python3 frontend/e2e/e2e.py ./screenshots
```
The backend tests cover authentication, authorisation (customer vs admin vs anonymous), ownership isolation, server-side pricing, validation, weekday/weekend rules, concurrency-safe availability, all payment modes and their failure paths, refusal of card data, cancellation flow, admin operations and security headers.

## Deployment
**Backend (Render):** use `render.yaml` (Dashboard → New → Blueprint), or create a Web Service with root directory `backend`, build `npm ci`, start `npm start`, health check `/api/health`. Set `CORS_ORIGINS` to your Vercel URL and set `ADMIN_EMAIL`/`ADMIN_PASSWORD`, then run `npm run seed` once in the Render shell.

**Frontend (Vercel):** import the repo with root directory `frontend`, framework Vite, and set `VITE_API_URL` to the Render service URL. `vercel.json` provides SPA rewrites, caching and security headers. Before launch, replace `YOUR-VERCEL-DOMAIN` in `frontend/public/robots.txt` and `sitemap.xml`.

## Adding photography
Photography is bundled in `frontend/public/images/` (see `CREDITS.md` there). Every image slot loads `/images/<key>.webp` and falls back to a designed illustration when the file is missing. Phones use the portrait `<key>-800.webp` when present. To replace the images, add WebP files to `frontend/public/images/` using these keys (optionally with a smaller `<key>-800.webp`): `hero`, `hero-2`, `about-1`, `aerial-1`, `night-1`, `water-world-1..3`, `adventure-1..2`, `extreme-1..2`, `family-1..2`, `horror-1..2`, `dining-1`, `events-1`. Use photos you own or have licensed. Park copy (hours, dining, events, contact) lives in `frontend/src/content.js` and is placeholder text to replace.

## Security summary
bcrypt password hashing (cost 12); JWT with per-user `token_version` (password change or account disable revokes sessions at once); server-side authorisation on every admin route; Zod strict schemas; parameterised SQL everywhere; rate limits (login 20 per 15 min, registration 20 per hour, general 600 per 15 min); CORS allow-list; helmet headers and a deny-all CSP on the API; React escapes output (no `dangerouslySetInnerHTML`); identical error for unknown email and wrong password; other customers' bookings return 404.

## ZIP contents
`Adventure-World-Final-Project.zip` contains `backend/` (source, migrations, tests, `.env.example`), `frontend/` (source, PWA assets, e2e tests, `.env.example`, `vercel.json`), `scripts/` (database inspect, backup, migrate), `render.yaml`, `docs/`, and this README. It excludes `node_modules`, `dist`, `.env` files, backups and any credentials or customer data.
