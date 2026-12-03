# From your computer to the internet — a beginner's guide

You do **not** need to know programming for any of this. Take it one step at a time.

## 0. What is what (read once)
```
 Visitor's browser
      │  opens
      ▼
 THE WEBSITE   (folder: sahayasetu-site)          ← hosted free on Netlify
 index.html = every page you see; config.js = the ADDRESS of the backend
      │  asks questions over the internet (fetch)
      ▼
 THE BACKEND   (folder: sahayasetu-backend)       ← hosted free on Render
 Node.js "Express" program: logins, schemes, eligibility, documents, admin
      │  reads / writes
      ▼
 THE DATABASE  (Neon, free Postgres)  +  FILE STORAGE (uploaded documents)
```
* The website never talks to the database directly — only the backend does.
* The **one line that connects the two** is in `sahayasetu-site/config.js` (`SAHAYASETU_PRODUCTION_API`).
* The backend only answers the website's address you give it: `CLIENT_ORIGIN` (Render setting).

### Where to look in the code
| I want to see… | Open this file |
|---|---|
| Every screen, button, form on the website | `sahayasetu-site/index.html` |
| The backend address the website uses | `sahayasetu-site/config.js` |
| The backend's start point | `sahayasetu-backend/src/app.js` and `server.js` |
| What each web address does (URLs) | `sahayasetu-backend/src/routes/*.js` |
| The logic behind each URL | `sahayasetu-backend/src/controllers/*.js` |
| The eligibility rules engine (the heart) | `sahayasetu-backend/src/utils/eligibilityEngine.js` |
| All scholarships and schemes (the data) | `sahayasetu-backend/src/data/*.json` |
| Database tables | `sahayasetu-backend/src/db/schema.sqlite.sql` |
| Settings you can change | `sahayasetu-backend/.env.example` |

## 1. Put the code on GitHub (no command line)
1. Create a free account at **github.com** (Sign up).
2. Install **GitHub Desktop** from desktop.github.com and sign in with that account.
3. **Unzip** the package into a normal folder, for example `Documents\sahayasetu` (do not work from inside the zip).
4. In GitHub Desktop: **File → Add local repository…** → choose that folder. It will say it is not a repository: click **"create a repository"**, keep the name `sahayasetu`, click **Create repository**.
5. You will see a long list of changed files on the left. Type a summary like `First version` and press **Commit to main**.
6. Click **Publish repository**. Tick **"Keep this code private"** (you can make it public later), then **Publish**.
7. Open github.com → your repository. **Check:** you should see `sahayasetu-backend` and `sahayasetu-site` — and you should **not** see a file called `.env` or a folder `node_modules`. (They are blocked on purpose; `.env` holds secrets.)

## 2. Database (free) — Neon
1. neon.tech → sign up → **Create project** (name `sahayasetu`).
2. Copy the **connection string** (starts with `postgresql://`). Keep it secret.

## 3. Load the schemes into the database (once, from your computer)
1. Install **Node.js (LTS)** from nodejs.org.
2. Open the folder `sahayasetu-backend` and create a new text file named exactly `.env` (on Windows: save as "All files", name `.env`) containing:
```
DB_CLIENT=postgres
DATABASE_URL=PASTE-YOUR-NEON-STRING-HERE
JWT_SECRET=type-40-random-letters-and-numbers
ADMIN_SEED_EMAIL=your-real-email@example.com
ADMIN_SEED_PASSWORD=choose-a-strong-password
```
3. Open a terminal in that folder (Windows: click the folder's address bar, type `cmd`, Enter) and run, one at a time:
   `npm install`  then  `npm run seed`
   You should see "Database now has 99." (Never run `demo-data` on the real database.)

## 4. Backend online (free) — Render
1. render.com → sign in with GitHub → **New + → Web Service** → pick your `sahayasetu` repository.
2. **Root Directory:** `sahayasetu-backend` · **Build Command:** `npm install` · **Start Command:** `npm start` · **Instance type:** Free.
3. Under **Environment**, add: `DB_CLIENT=postgres`, `DATABASE_URL` (Neon string), `JWT_SECRET` (same as before), `NODE_ENV=production`, `DISABLE_SCHEDULER=true`, `CLIENT_ORIGIN=http://localhost:4000` (temporary), `STORAGE_DRIVER=local` (fine for a demo; see warning below).
4. Create the service. When it says **Live**, open `https://YOUR-NAME.onrender.com/api/health` — you should see `{"ok":true,"dbClient":"postgres"}`.

## 5. Website online (free) — Netlify
1. On github.com open `sahayasetu-site/config.js` → pencil icon (Edit) → put your Render address in the quotes:
   `window.SAHAYASETU_PRODUCTION_API = "https://YOUR-NAME.onrender.com/api";` → **Commit changes**.
2. netlify.com → sign in with GitHub → **Add new site → Import an existing project** → choose the repository.
3. **Base directory:** `sahayasetu-site` · **Build command:** leave empty · **Publish directory:** `.` (if Netlify says it can't find it, type `sahayasetu-site`) → **Deploy**.
4. Copy your Netlify address (like `https://something.netlify.app`).
5. Back on Render → Environment → change `CLIENT_ORIGIN` to that Netlify address (no slash at the end) → save. Render restarts by itself.

## 6. Test
Open the Netlify address → register → eligibility form → matches. Log in with your admin email/password → Applicants. Turn on two-factor in Account settings.

## Updating later
Edit a file → in GitHub Desktop write a summary → **Commit** → **Push origin**. Netlify and Render redeploy automatically.

## Honest warnings
* Free Render **sleeps** when unused — the first visit after a quiet period takes ~30–60 seconds.
* With `STORAGE_DRIVER=local` on Render, **uploaded documents disappear on restart**. For real students use S3 / Cloudflare R2 (see backend README).
* Emails (verification, password reset, weekly digest) only work after you add `SMTP_*` settings; until then they appear in Render's logs.
* Only 13 of 31 government schemes are verified against official sources — see the badges on the site.
