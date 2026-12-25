# Start here (Windows)

You need **Node.js 20 or newer** (nodejs.org) and a **PostgreSQL database**: either
install PostgreSQL (postgresql.org) or create a free one at neon.tech.

## 1. Backend (first Command Prompt, in the project folder)
    cd backend
    copy .env.example .env
    notepad .env

Set these, then save:

    DATABASE_URL=postgres://USER:PASSWORD@HOST:5432/DBNAME
    DATABASE_SSL=true          (true for Neon or other hosted, false for a local install)
    JWT_SECRET=any-long-random-text-of-32-or-more-characters
    ADMIN_EMAIL=you@example.com
    ADMIN_PASSWORD=at-least-12-characters

Then:

    npm ci
    npm run setup
    npm run dev

## 2. Website (second Command Prompt)
    cd frontend
    copy .env.example .env
    npm ci
    npm run dev

Open http://localhost:5173

## 3. The four dashboards
| Who | How to get the account | Page |
|---|---|---|
| Admin | Sign in with ADMIN_EMAIL and ADMIN_PASSWORD | /admin |
| Staff | Admin > Team > Add a team member (Staff) | /staff |
| Maintenance | Admin > Team > Add a team member (Maintenance) | /maintenance |
| Visitor | "Create an account" on the site | /dashboard |

| Action | Visitor | Staff | Maintenance | Admin |
|---|---|---|---|---|
| Own bookings | yes | yes | yes | yes |
| Gate check-in | | yes | | yes |
| Open or close a ride | | yes | yes* | yes |
| Report a fault | | yes | yes | yes |
| Assign or resolve a job | | | yes | yes |
| Manage bookings, prices, team | | | | yes |

\* Maintenance accounts can do this through the API; the buttons are on the staff desk.

## 4. Updating a site that is already live
1. Back up the database first (`scripts/db-backup.sh`).
2. Push this code to GitHub.
3. Redeploy the backend. The new database migration runs by itself on start.
4. Redeploy the website.

## 5. Photos
The photo slots in `frontend/public/images/` are already filled. To change one, replace
both `name.webp` and `name-800.webp` with your new picture. The supplied pictures appear
to be computer generated; do not present them as real photos of the park.
