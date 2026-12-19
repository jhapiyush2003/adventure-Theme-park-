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
