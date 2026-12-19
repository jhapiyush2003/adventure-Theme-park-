# Adventure World — One Destination. Endless Adventures.

A full-stack **portfolio project**: a premium, cinematic theme-park website and booking platform for a **fictional** Delhi NCR park. One codebase delivers three experiences: a desktop site, an Android app-like mobile web app, and an iOS app-like mobile web app (installable PWA).

> **Honest scope.** The park is fictional. Photographs are licensed stock images used as *reference imagery* and are not the park's real facilities. **There is no online payment**: bookings reserve a date and are **paid at the park**. No card, UPI or bank details are ever requested or stored. No safety certifications or business registrations are claimed.

## Features
- **Public site** – cinematic home, four ticketed zones plus Family Entertainment and Food & Dining, 32 attractions in 7 categories (Roller Coasters, Water Rides, Family Rides, Extreme Adventure, Indoor Attractions, Horror Experiences, Children's Attractions) with search, filters (category/zone/thrill), sorting, detail pages with gallery, specs (height, age, duration, location, accessibility, guidelines) and related rides.
- **Bookings** – date, ticket or package, visitors, extras, coupon. Price is **recomputed on the server**. Result: booking ID + QR ticket (`AWT-…`, QR holds only the ticket code), print/PDF.
- **Accounts** – register, login, profile (rename, change password), booking history, cancellation requests, logout.
- **Cancellation** – customers *request* cancellation until the cut-off; staff approve or reject; approved cancellations free the capacity.
- **Admin portal** (`/admin.html`) – dashboard from real records (total / confirmed / pending / cancelled / upcoming, "recorded booking value – payable at the park, not collected online"), booking management (confirm, cancel, check-in by QR/ticket ID), attraction and zone CRUD, ticket prices, packages, capacity, hours, coupons, customers, daily/monthly/ticket analytics, CSV export, activity log. Role-based (staff < manager < super admin), enforced server-side.
- **Mobile app experience** (≤820 px) – app header, fixed 5-tab bottom bar (Home, Explore, Attractions, My Bookings, Profile), bottom sheets, safe-area insets, iOS (blur bar) and Android (pill indicator) variants, landscape support.
- **PWA** – manifest, icons (incl. maskable + Apple touch icon), service worker caching only the app shell (never `/api/` or admin), offline fallback page, in-app install guide for iOS and Android.

## Stack
| Part | Technology |
|---|---|
| Frontend | Vanilla HTML/CSS/JS single-page app (hash router), no build step — `public/` |
| API | Python 3.12+, FastAPI — `backend/app/` (Vercel entry `api/index.py`) |
| Database | SQLAlchemy 2; PostgreSQL in production, SQLite locally |
| Hosting | Vercel (site, and API function by default) · Render (optional API + Postgres, `render.yaml`) |
| Tests | pytest (API, 56) · Playwright (browser/mobile/PWA, 25) |

## Run locally
```bash
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
export ADMIN_USERNAME=owner ADMIN_PASSWORD='choose-a-strong-1'
export SECRET_KEY=$(python -c "import secrets;print(secrets.token_hex(32))")
uvicorn backend.app.main:app --reload
```
Site http://127.0.0.1:8000 · admin http://127.0.0.1:8000/admin.html · API docs http://127.0.0.1:8000/api/docs. Data lives in `data/dev.db` (SQLite) unless `DATABASE_URL` is set. There is no default admin password.

## Environment variables
`SECRET_KEY` (required in production) · `DATABASE_URL` (PostgreSQL URL; pasted snippets like `DATABASE_URL="…"` are cleaned) · `ADMIN_USERNAME`, `ADMIN_PASSWORD` (first admin, only used while no admin exists) · `ALLOWED_ORIGINS` (Render API: site origins allowed to POST) · `SERVE_STATIC=0` (Render API: don't serve `public/`) · `APP_ENV=production` · `SESSION_HOURS`. See `.env.example`. Never commit secrets.

## Deployment & migration
See [docs/DEPLOY.md](docs/DEPLOY.md): Vercel + Neon (current), Vercel + Render (`render.yaml`), and the **Neon → Render PostgreSQL migration** with `scripts/db_tools.py` (backup → dry-run → migrate → verify, source never modified) plus rollback.
**Render free-tier limits (verify before relying on them):** the free Postgres is deleted after 30 days and the free web service sleeps after 15 minutes idle. For a lasting portfolio, keep Neon (set `DATABASE_URL` on Render to it) or use a paid Render database.

## API (prefix `/api`)
Public: `GET /health, /catalog, /availability`, `POST /quote, /contact, /bookings`, `GET /bookings/lookup`, `GET /bookings/{ref}`, `POST /bookings/{ref}/cancel` (request).
Customer: `POST /auth/register|login|logout|password`, `GET|PATCH /auth/me`, `GET /me/bookings`.
Admin (`/api/admin/…`, cookie session + role): `login, logout, me, dashboard, bookings (+/{ref}/confirm|cancel), cancellations (+/{id}/decide), checkin, attractions (CRUD), zones (PUT/DELETE), tickets/pricing, packages, extras, coupons, capacity, hours, settings, customers, messages, accounts, logs, reports/{kind}.csv`. Interactive docs at `/api/docs`.

## Security summary
scrypt password hashing · signed `HttpOnly` `SameSite=Lax` (`Secure` in production) cookies · separate customer/admin sessions · server-side role checks and ownership checks on bookings · server-side validation, unknown fields rejected · DB-backed rate limits (login, booking, check-in) · Origin check against cross-site POSTs · no secrets in the repo · CSV export neutralises formulas · security headers in `vercel.json`. Not independently audited.

## Tests
`pytest tests/test_api.py` and `pytest tests/e2e` (Playwright; covers 14 viewports from 320 to 1920 px with no horizontal scroll, iOS/Android shells, PWA files, offline, booking/cancel/admin flows). API tests also run on PostgreSQL via `TEST_DATABASE_URL`. See [docs/TESTING.md](docs/TESTING.md).

## Documentation
[DEPLOY](docs/DEPLOY.md) · [ARCHITECTURE](docs/ARCHITECTURE.md) · [TESTING](docs/TESTING.md) · [CHECKLIST](docs/CHECKLIST.md)

## Photos & licences
Photos come from Unsplash/Pexels under their licences and are credited in the in-app **Photo credits** page; a branded line-art fallback shows if an image fails. Fonts (Barlow Condensed, Manrope: OFL), Font Awesome Free, Chart.js, QRCode.js, jsPDF (MIT) are bundled in `public/vendor/`. Screenshots are not included yet.
