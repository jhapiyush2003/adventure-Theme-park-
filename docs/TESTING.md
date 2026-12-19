# Testing
```bash
pip install -r requirements-dev.txt && playwright install chromium
pytest tests/test_api.py -q                 # 56 API tests (SQLite)
TEST_DATABASE_URL='postgresql+psycopg://…' pytest tests/test_api.py -q   # same on PostgreSQL (use a throw-away DB)
pytest tests/e2e -q                         # browser tests, ~2 min
```
Covered: pricing/validation, pay-at-park bookings, no payment endpoints, ownership, cancellation request → approve/reject, capacity release, dashboard from records, attraction/zone CRUD, discovery fields; browser: booking and QR ticket, double-click, bad input, search/filter/sort/detail, admin flow, accounts, iOS/Android tab-bar shells, PWA files, service worker and offline, no horizontal scroll at 320–1920 px, all pages/links.
Last run (19 Dec 2026, local): API + e2e 81 passed, 1 skipped; API suite also passed on local PostgreSQL 16; Neon-style legacy data migration verified between two local Postgres databases.
**Not tested:** real iOS/Android devices, Safari/Firefox, Lighthouse scores, real photo loading (stock-photo host unreachable from the build sandbox), live Render.
