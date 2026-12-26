# Deployment checklist

Nothing below has been performed by the build process. Tick items off as you do them.

- [ ] Push the project to GitHub on a feature branch; open a pull request.
- [ ] Render: create the Blueprint from `render.yaml`; confirm the service reaches "Live" and `/api/health` returns `{"status":"ok"}`.
- [ ] Render: set `CORS_ORIGINS`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`; run `npm run seed` once; sign in as admin and change nothing you did not intend to.
- [ ] Vercel: set `VITE_API_URL`; deploy; open the site and complete a Pay at Park booking and a demo UPI booking.
- [ ] Replace `YOUR-VERCEL-DOMAIN` in `robots.txt` and `sitemap.xml`.
- [ ] Add real photography (see README) and replace placeholder content in `src/content.js`.
- [ ] Database: run `db-inspect.sh` and `db-backup.sh` against Neon, then migrate to an empty Render database only when you have authorised it. Keep Neon until verified.
- [ ] Test install on a real Android phone (Chrome) and a real iPhone (Safari: Share, then Add to Home Screen).
- [ ] Rotate any credential that was ever pasted into chat or committed by mistake.

## Finance & commercial operations dashboard (migrations 003 and 004)

See docs/FINANCE_DASHBOARD.md for formulas, categories and API routes.

The admin finance workspace is available at `/admin/finance` after deployment. It is restricted to authenticated users with the existing `admin` role.

Before using it in production:

1. Deploy the updated backend and frontend.
2. Run the backend migration command against the existing PostgreSQL database: `npm run migrate` (or the configured Render pre-deploy migration command).
3. Sign in with an administrator account and open `/admin/finance`.
4. Record only verified, actual income and expenses. Existing demo/simulated booking payment statuses are deliberately excluded from revenue.
5. Record completed maintenance costs through `/admin/finance/maintenance`; a completed maintenance entry with a non-zero cost creates one matching expense-ledger record in the same database transaction. Scheduled and in-progress work is not treated as an incurred expense.
6. Record operational incidents through `/admin/finance/incidents`. Estimated exposure is displayed separately and is not automatically deducted from profit. Actual loss is also tracked separately to prevent double-counting; post a corresponding expense transaction when it is confirmed and incurred.
7. Correct a mistaken posted ledger item using its **Void** action. Voiding preserves the original record and writes an audit event.

The current reports are management summaries, not statutory accounting statements. The project does not yet maintain fixed-asset, liability, equity, tax, depreciation or interest ledgers, so it must not be used to produce a certified balance sheet or tax filing. Empty financial records intentionally display zero/empty states rather than fabricated historic data.
