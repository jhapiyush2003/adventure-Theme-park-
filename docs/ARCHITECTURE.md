# Architecture

```
Browser (public/*.html + js)  ──fetch /api/*──▶  Vercel Function: FastAPI (api/index.py → backend/app)
                                                      │  SQLAlchemy
                                                      ▼
                                          Neon PostgreSQL (prod)  /  SQLite file (local only)
```

One Vercel project serves both the static site and the API on the **same origin**, so session cookies are simple and safe (`HttpOnly`, `SameSite=Lax`, `Secure` in production) and CORS is not needed.

## Rules the code follows
- **The server is the only source of truth** for prices, availability, payment status, tickets and check-ins. The browser only displays.
- **No permanent files**: serverless functions have no persistent disk, so all data is in the database. SQLite is for local development only; production refuses to start without `DATABASE_URL`.
- **No shared memory**: rate limits are stored in the database (`rate_limits`).
- **Secrets only from environment variables.** No default admin.

## Payment simulation
`POST /api/bookings/{ref}/pay` with `{method, scenario}` where method ∈ `UPI_DEMO, DEBIT_CARD_DEMO, CREDIT_CARD_DEMO, NET_BANKING_DEMO, WALLET_DEMO` and scenario ∈ `SUCCESS, FAILED, CANCELLED` (the test outcome selector, like a gateway's test cards).
The server: checks access (booking ID + mobile, or logged-in owner), locks the booking row, refuses double payment / cancelled / expired bookings, writes a `demo_transactions` row (`DEMO-TXN-AW-<year>-<6-digit id>`, `is_demo=true`), and only on `DEMO_SUCCESS` sets `payment_status=DEMO_PAID`, `status=CONFIRMED` and issues the ticket. Card numbers, CVVs and real UPI IDs have no field in the API (unknown fields are rejected with 422).

## Tables (22)
Required 19: `users`, `admins`, `customers`, `attraction_categories`, `attractions`, `ticket_categories`, `ticket_pricing`, `packages`, `coupons`, `bookings`, `booking_items`, `tickets`, `demo_transactions`, `check_ins`, `cancellation_records`, `operating_hours`, `park_capacity`, `admin_activity_logs`, `app_settings`.
Extra 3: `extra_items` (food, rentals, activities), `rate_limits`, `contact_messages`.
Constraints: unique booking ref, unique ticket code, **unique `check_ins.ticket_id`** (two scanners cannot both succeed), unique idempotency key, positive-price and guest-count checks. Money is whole rupees (integers).

## Statuses
Booking: `PENDING_PAYMENT → CONFIRMED → CHECKED_IN`, or `CANCELLED`; unpaid holds older than 48 h are reported as `EXPIRED` and stop counting against capacity.
Payment: `UNPAID`, `DEMO_PAID`, `DEMO_REFUNDED`. Transaction: `DEMO_SUCCESS`, `DEMO_FAILED`, `DEMO_CANCELLED`, `DEMO_REFUNDED`. Ticket: `VALID`, `USED`, `VOID`.

## API (full interactive docs at `/api/docs`)
Public: `GET /api/health, /api/catalog, /api/availability`, `POST /api/quote, /api/contact`.
Accounts: `POST /api/auth/register, /login, /logout`, `GET /api/auth/me`.
Bookings: `POST /api/bookings`, `GET /api/bookings/lookup`, `GET /api/me/bookings`, `POST /api/bookings/{ref}/pay | /cancel`, `GET /api/transactions/{id}`.
Admin (cookie + role): `POST /api/admin/login | logout`, `GET /api/admin/me | dashboard | bookings | customers | tickets | transactions | catalog | messages | logs | accounts`, `POST /api/admin/checkin`, `PATCH /api/admin/attractions/{slug} | tickets/pricing/{key} | packages/{key} | extras/{slug} | accounts/{id}`, `PUT /api/admin/coupons | capacity | hours | settings`, CSV: `GET /api/admin/export/transactions.csv`, `/api/admin/reports/{bookings|visitors|simulated-value}.csv`.
Roles: staff (view, check-in) < manager (catalogue, cancel, export) < superadmin (accounts, settings, logs).

## Front end
Hash-routed single page (`public/index.html`, `js/core.js` router + API client, `pages.js`, `booking.js`, `content.js`) and `public/admin.html` + `js/admin.js`. No build step; libraries are vendored in `public/vendor/`.
