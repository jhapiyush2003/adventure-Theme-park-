# Architecture

```
Browser (SPA, PWA) ── /api/* ──> FastAPI (Vercel function  OR  Render web service) ──> PostgreSQL (Neon / Render) · SQLite locally
```
- **Frontend** `public/`: `core.js` (router, API client, photo helper), `content.js`, `pages.js`, `booking.js`, `discover.js` (home, explore, attractions, detail, profile), `app.js` (platform detection, tab bar, bottom sheets, install prompt, service worker). CSS layers: `site.css` → `premium.css` (desktop) → `app.css` (≤820 px).
- **Backend** `backend/app/`: `routes_public.py`, `routes_booking.py`, `routes_admin.py`, `pricing.py` (single source of price/capacity truth), `serializers.py`, `security.py`, `migrate.py` (idempotent, never drops data), `seed.py` (catalogue; flushes zones before attractions for Postgres FK order).
- **Same-origin API**: on Render mode Vercel rewrites `/api/*` to Render so cookies stay first-party.
- **Booking status**: `PENDING | CONFIRMED | CANCEL_REQUESTED | CANCELLED | CHECKED_IN`; `payment_status` is always `PAY_AT_PARK`. With `auto_confirm` (default) bookings are created `CONFIRMED` with a ticket; otherwise staff confirm. A cancellation request keeps the seats held until staff approve.
- **No payment code exists**: no gateway, transactions table, receipts or paid state. The dashboard value is the sum of live booking totals, labelled as payable at the park.
- **Tables**: admins, customers, zones, attraction_categories, attractions, ticket_pricing, packages, extras, coupons, capacity, hours, settings, bookings, booking_items, tickets, cancellation_requests, contact_messages, activity_log, rate_limits (+ legacy tables preserved on migration).
- **PWA**: `sw.js` caches the app shell only (same-origin GET; never `/api/` or admin).
