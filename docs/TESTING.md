# Testing

## Automated
```bash
pip install -r requirements-dev.txt
pytest tests/test_api.py -q                 # API tests, temporary SQLite database

pip install playwright && playwright install chromium
pytest tests/e2e -q                         # browser tests (12) against a real local server
```
**API tests** cover: known price (₹5,306 for 2 adults + 1 child, WELCOME10), weekend surcharge, group discount, fixed-price package, ignored browser total, unknown-field rejection, invalid/negative/float quantities, invalid dates, invalid products and extras, invalid / below-minimum / expired coupons, full journey, failed → retry, cancelled payment, all methods, card data refused, real-looking UPI refused, payment ownership, double-payment blocked, duplicate booking prevention, capacity and closed days, cancellation + demo refund, same-day cancellation refused, register / login / history / logout, wrong password, login rate limit, cookie flags, cross-site POST refused, every admin route requires login, customer cookie ≠ admin, role-based access, QR check-in (valid, invalid, duplicate, wrong day, cancelled), dashboard label, transaction search/filter/detail/export, admin edits changing server prices, lock-out protection, logs without secrets, contact form, SQL-injection-shaped input.

**Browser tests** cover: full journey with PDF download, failed → retry → cancelled → success, double click = one booking, form errors, admin login + every admin section + invalid QR, check-in and duplicate check-in through the UI, account history, **no horizontal scroll at 320 / 390 / 768 / 1024 px** on 14 pages, all 26 routes render, every internal link resolves. Photo requests are blocked in these tests to prove pages work without them.

## Manual checklist after deploying (live)
- [ ] `python scripts/smoke_test.py https://YOUR-SITE` passes
- [ ] Book → pay with each outcome → ticket → print and PDF
- [ ] Phone (Android Chrome) and tablet: booking, payment, ticket
- [ ] Admin: log in, dashboard charts, transactions filter/export, check-in a ticket twice
- [ ] Open `/admin.html` and `/api/admin/dashboard` while logged out → blocked
- [ ] Neon free limits: dashboard shows usage; first request after idle is slower (expected)
- [ ] Screen reader and Safari/Firefox spot-check (not covered by the automated tests)
