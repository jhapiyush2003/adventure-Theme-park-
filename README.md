# Adventure World — One Destination. Endless Adventures.

A complete **full-stack demo theme-park platform** (fictional park, Delhi NCR): public website, booking engine, **simulated payment gateway**, QR tickets, customer accounts and a protected staff portal.

> **DEMO ONLY.** No real money, cards, UPI or bank details are ever used. Every payment is a simulation, every ticket is a demo ticket, and every "revenue" figure in the admin portal is labelled **SIMULATED TRANSACTION VALUE — NOT ACTUAL REVENUE**.

Total budget: **₹0**. Everything runs on free / open-source tools and free tiers (see [docs/DEPLOY.md](docs/DEPLOY.md)).

## What is inside

| Part | Technology | Where |
|---|---|---|
| Website (27 pages) + staff portal | Plain HTML / CSS / JavaScript, no build step | `public/` |
| API | Python 3.12+, FastAPI | `backend/app/`, `api/index.py` |
| Database | SQLAlchemy 2. **PostgreSQL (Neon free)** in production, **SQLite** locally | `backend/app/models.py` |
| Hosting | **Vercel** (site + API in one project) | `vercel.json` |
| Tests | pytest (API), Playwright (browser) | `tests/` |

## Run it on your computer (5 minutes)

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate      Mac/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt

cp .env.example .env        # Windows: copy .env.example .env   — then edit .env (see below)
```
Set these in your terminal (or load `.env` with your tool of choice). Choose **your own** admin password:

```bash
# Mac/Linux                                   # Windows PowerShell
export ADMIN_USERNAME=owner                   # $env:ADMIN_USERNAME="owner"
export ADMIN_PASSWORD='choose-a-strong-1'     # $env:ADMIN_PASSWORD="choose-a-strong-1"
export SECRET_KEY=$(python -c "import secrets;print(secrets.token_hex(32))")
uvicorn backend.app.main:app --reload
```
Open http://127.0.0.1:8000 (site), http://127.0.0.1:8000/admin.html (staff portal), http://127.0.0.1:8000/api/docs (API docs).
Locally the data lives in `data/dev.db` (SQLite). Optional sample data for the charts: `python scripts/seed_demo_bookings.py`.

## The booking journey

1. **Book** — pick date, ticket/package, visitors, extras, coupon. The browser shows a price, but the **server recomputes everything** (`backend/app/pricing.py`); a tampered total is ignored.
2. **Checkout** — booking ID, customer details, full breakdown (subtotal, discounts, GST, final amount), choose a demo method.
3. **Demo gateway** — banner *DEMO MODE — NO REAL MONEY WILL BE CHARGED.*, methods (UPI, Debit Card, Credit Card, Net Banking, Wallet — all "Demo"), a processing animation, and the button **PAY NOW — DEMO PAYMENT**. You pick the test outcome the way a developer picks a test card: `DEMO SUCCESS`, `DEMO FAILED` or `DEMO CANCELLED`.
4. **Result** — decided and stored by the **server**: transaction ID like `DEMO-TXN-AW-2026-000001`, status `DEMO_SUCCESS` / `DEMO_FAILED` / `DEMO_CANCELLED`. Success → booking `DEMO_PAID`, QR ticket and receipt. Failed → unpaid, retry. Cancelled → back to checkout.
5. **Ticket** — QR contains **only a random ticket ID**; print or download a PDF. Customers can view history (logged in), check status (booking ID + mobile) and cancel eligible bookings (demo refund record).
6. **Staff** — scan/enter the ticket ID; the server validates and blocks duplicate check-ins.

What the payment simulation will **never** do: contact a bank/UPI/card network, accept or store card numbers, CVVs or real UPI IDs (the demo UPI field accepts only IDs ending `@awdemo`), or let browser JavaScript/storage change a payment status.

## Security summary

Passwords hashed with scrypt (salted) · signed, `HttpOnly`, `SameSite=Lax`, `Secure`-in-production session cookies · separate customer and admin sessions · role-based admin access (staff / manager / super admin) · server-side validation of every number, date, coupon and extra (unknown fields are rejected) · DB-backed rate limits on login, booking, payment and check-in · Origin check against cross-site POSTs · no secrets in the repo (`.env` ignored; admin password comes from environment variables, there is **no default password**) · activity log never stores passwords · CSV export neutralises spreadsheet formulas.
Known limits are listed in [docs/CHECKLIST.md](docs/CHECKLIST.md).

## Documentation

- [docs/DEPLOY.md](docs/DEPLOY.md) — beginner steps: GitHub → Neon → Vercel → first admin → smoke test
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — how frontend, backend, database and payment simulation fit together; tables; API list
- [docs/TESTING.md](docs/TESTING.md) — what is tested and how to run it
- [docs/CHECKLIST.md](docs/CHECKLIST.md) — completed / pending / blocked

## Photos and licences

Pages fall back gracefully if a photo is missing. Put your own licensed photos in `public/assets/photos/` (see the README there). Unsplash photos listed in the database are loaded from Unsplash only as a fallback. Fonts (Barlow Condensed, Manrope: SIL OFL), Font Awesome Free (CC BY 4.0 icons / OFL fonts), Chart.js (MIT), QRCode.js (MIT) and jsPDF (MIT) are bundled in `public/vendor/`.
