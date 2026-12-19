# Status
**Done and tested locally:** pay-at-park booking system (demo payments removed), accounts, cancellation requests, admin dashboard from real records, attraction/zone CRUD, 7 attraction categories with search/filter/sort/detail, 5-tab mobile app shell (iOS/Android variants), PWA, Neon→Render migration tooling (verified Postgres→Postgres locally), `render.yaml`, SEO files, tests.
**Deployed:** Vercel + Neon from `main` (seed fix for PostgreSQL pushed). The premium branch must be merged to `main` to go live.
**Pending (needs the owner's accounts):** create the Render service/database, run the migration against the real Neon data, switch the proxy, confirm photos load on the live site, test on real phones.
**Not implemented / limits:** online payment (intentionally none), email/SMS sending, screenshots in README, Lighthouse measurements, independent security audit, per-attraction licence details beyond the credits page. Render free Postgres expires after 30 days.
