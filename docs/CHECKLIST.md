# Status checklist

## Completed (built and covered by tests that were actually run)
- [x] 27 pages: Home, About, Amusement, Water, Extreme Adventure, Horror & Mystery, All Attractions, Attraction Details, Ticket Pricing, Packages & Combos, Offers, Dining, Facilities, Visitor Guidelines, Safety, Park Timings, Location & Directions, Contact, FAQ, Booking, Checkout, Payment Result, Booking Confirmation, Customer Booking History, Privacy, Terms, Cancellation (+ demo payment gateway, status check, login, register)
- [x] 32 attractions with age / height / duration / safety / status / pricing
- [x] Server-side price calculation, validation, capacity, coupons, duplicate prevention
- [x] Simulated gateway (5 demo methods, 3 outcomes, server-recorded), demo transaction history, QR tickets, check-in, cancellation with demo refund
- [x] Customer accounts, admin portal with roles, analytics, management modules, CSV exports, activity log
- [x] 22-table schema; PostgreSQL (Neon) + SQLite local
- [x] GitHub-ready repo files, Vercel config, env docs, beginner deploy guide, smoke-test script

## Pending (needs you — cannot be done from the build environment)
- [ ] Upload to GitHub and deploy to Vercel with Neon (accounts are yours)
- [ ] Run the PostgreSQL path once on Neon (code is written for it; only SQLite was exercised here)
- [ ] Run `scripts/smoke_test.py` on the live URL and the manual checklist in TESTING.md
- [ ] Add your own licensed photos to `public/assets/photos/`
- [ ] Real-device checks (Android, Safari, Firefox, screen reader, paper print)

## Blocked / out of scope by design
- Real payments, real UPI/cards, real refunds: **intentionally not built** (₹0 budget, no payment gateway).
- Email/SMS confirmations: need a paid or verified provider; not included.
- Custom domain: costs money; not included.

## Known limitations (honest list)
- Sessions are signed tokens; "log out" clears the cookie but a copied token stays valid until it expires (12 h customer, 8 h admin). A revocation list would fix this.
- Rate limiting counts per IP header; behind a CDN a shared IP can be limited together.
- Capacity is checked at booking and at payment time; under a rare simultaneous burst on PostgreSQL two bookings could slightly exceed capacity (a stricter lock would fix this).
- Dashboard aggregates in Python over all bookings: fine for a demo, would need SQL aggregation at large scale.
- Neon free compute suspends after idle: first request can be slow.
- Free-tier terms change; re-check before relying on them.
- Camera QR scanning uses the browser's `BarcodeDetector`, which is not available in every browser; typing/scanner input always works.
