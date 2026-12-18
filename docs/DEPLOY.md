# Deploy guide (beginner friendly, ₹0)

You need three free accounts: **GitHub**, **Neon** (database) and **Vercel** (hosting). No card is needed to create these as far as the providers' pages said when this was written — **limits and sign-up rules change, so confirm on each site before you start.**

## 0. What the free tiers allow (checked 17 Dec 2026 — re-check)

| Service | Free tier facts that matter | Effect on this project |
|---|---|---|
| **Neon** (Postgres) | 1 GB storage per project, 100 compute-hours/month, compute **suspends after 5 minutes idle** (first request after that takes a moment), 5 GB data transfer/month | Plenty for a portfolio. First visit after idle is slower. |
| **Vercel** (Hobby) | Runs the static site and the FastAPI function; no permanent disk; usage limits apply | That is why data lives in Neon, never in files. Check Vercel's current terms about personal / non-commercial use for the Hobby plan — a portfolio demo is the intended use. |
| **GitHub** | Free public/private repos | Source code. |
| **Render** | Free *Postgres* **expires after 30 days** | **Not used for the database.** |

Nothing here needs a paid upgrade. If a limit is hit, the site keeps working but may slow down or show a "database unavailable" message until the limit resets.

## 1. Put the code on GitHub

1. Create an empty repo (yours is `jhapiyush2003/adventure-Theme-park-`).
2. Upload this whole folder's contents (drag & drop on github.com works: **Add file → Upload files**), or with git:
   ```bash
   git init && git add . && git commit -m "Adventure World full-stack demo"
   git branch -M main && git remote add origin https://github.com/jhapiyush2003/adventure-Theme-park-.git
   git push -u origin main
   ```
3. Check that `.env` is **not** in the upload (`.gitignore` blocks it). Never upload passwords.

## 2. Create the Neon database

1. neon.com → sign up → **Create project** (any name, pick a region near you).
2. On the project dashboard click **Connect**, tick **Connection pooling**, and copy the connection string. It looks like `postgresql://user:password@ep-xxxx-pooler.region.aws.neon.tech/neondb?sslmode=require`.
3. Keep it private. This is your `DATABASE_URL`.

## 3. Deploy on Vercel

1. vercel.com → sign up with GitHub → **Add New → Project** → import your repo.
2. Framework preset: **Other**. Leave build/output settings empty (the `public/` folder is served automatically, `api/index.py` becomes the API).
3. Add **Environment Variables** (Production):

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | the Neon string from step 2 |
   | `SECRET_KEY` | run `python -c "import secrets; print(secrets.token_hex(32))"` and paste the result |
   | `ADMIN_USERNAME` | a username you choose |
   | `ADMIN_PASSWORD` | a strong password you choose (8+ characters, letter + number) |

4. Click **Deploy**. On the first request the app creates its tables and loads the sample catalogue automatically, and creates the first admin from the two admin variables.
5. After the first login you can **remove `ADMIN_PASSWORD`** from Vercel's variables (it is only used while there are no admins).

## 4. Check the live site

```bash
pip install httpx
SMOKE_ADMIN_USER=yourname SMOKE_ADMIN_PASS='yourpassword' python scripts/smoke_test.py https://YOUR-PROJECT.vercel.app
```
Then click through manually: book → pay (try all three outcomes) → ticket → admin login → QR check-in. See [TESTING.md](TESTING.md) for the full list.

## 5. Troubleshooting

| Symptom | Likely cause |
|---|---|
| `/api/health` returns 500 mentioning `SECRET_KEY` or `DATABASE_URL` | Environment variable missing — add it in Vercel and **redeploy** |
| "The database is unavailable right now" | Neon is waking up (retry in a few seconds), wrong string, or free limit reached |
| Admin login fails | Variables were added after the first admin existed → use `python scripts/create_admin.py NAME` with `DATABASE_URL` set locally |
| Photos missing | Fine — line art shows. Add your own files to `public/assets/photos/` |
| API routes 404 on Vercel | Make sure `vercel.json` is in the repo root, then redeploy |

## 6. Optional: use your Neon database locally

```bash
export DATABASE_URL='postgresql://…'   # the same string
python scripts/init_db.py
```
(Do not seed demo bookings into a database you want to keep clean.)

## What is NOT done for you

A domain name, email sending, and real payments are intentionally out of scope (no purchases). The default `*.vercel.app` address is free.
