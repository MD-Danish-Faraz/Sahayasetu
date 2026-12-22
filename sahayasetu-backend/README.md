# SahayaSetu backend

REST API for SahayaSetu: **scholarships** and **government schemes** (central + Karnataka), the eligibility engine,
accounts, document upload & verification, application tracking and admin tools. Node.js + Express.

## Run it (2 minutes, nothing else to install)
```bash
npm install
cp .env.example .env      # then edit .env — at least JWT_SECRET and your own ADMIN_SEED_* values
npm run migrate           # creates the tables
npm run seed              # creates the admin account + loads 99 schemes
npm run dev               # http://localhost:4000/api/health
```

## Database
SQLite by default (zero setup). For production set `DB_CLIENT=postgres` and `DATABASE_URL=postgresql://…`
(Neon / Supabase free tiers work), then run `npm run migrate && npm run seed`. Both databases implement the same
functions (`src/db/sqliteRepo.js`, `src/db/postgresRepo.js`). *The Postgres path has not been run against a live
Postgres server — test it on your own database before relying on it.*

## The scheme data
| File | What it holds |
|---|---|
| `src/data/schemes.seed.json` | 68 education scholarships (central / state / private). Compiled from public sources — **not yet individually re-verified**; each says "confirm on the official link". |
| `src/data/govt.batch1.json` | 6 government schemes **verified against official sources**: PM-KISAN, Gruha Lakshmi, Gruha Jyothi, Shakti, Yuva Nidhi, VB-G RAM G. |
| `src/data/govt.batch2.json` | 25 government schemes. **5 verified** (PM-JAY ×2, PMJJBY, PMSBY, APY); the other 20 carry name, department and official link only and are flagged `criteriaIncomplete` — the eligibility check says plainly that their rules aren't stored. |

Every record has `sourceNote`, `lastVerified` and `verified`. Set `verified: true` only after checking the official source.
Add schemes in the Admin panel, by CSV import (Admin → Insights), or by adding `src/data/govt.batchN.json` and running `SEED_FORCE=true npm run seed`.
Re-running `npm run seed` never overwrites admin edits unless `SEED_FORCE=true`.

## Eligibility engine
`src/utils/eligibilityEngine.js` (identical copy runs in the website). Each scheme stores structured rules — state, area, gender,
category, occupation, ration card, land owned, age, income, education, special conditions and **exclusions** — and each result is explained rule by rule as pass / fail / needs verification.

## Security & privacy features
Hashed passwords · JWT login · optional reCAPTCHA · email verification and emailed password-reset links · admin two-factor (TOTP) ·
upload scanning (file-type + executable checks, optional ClamAV) · institution-scoped admin accounts · audit log ·
`GET /api/auth/me/export` (download my data) and `DELETE /api/auth/me` (erase account + uploaded files).

## Production notes
* `STORAGE_DRIVER=s3` (AWS S3 / Cloudflare R2) — **never** local disk on Render/Railway (the disk is wiped on restart).
* Set your own `ADMIN_SEED_EMAIL` / `ADMIN_SEED_PASSWORD` **before** the first seed; then switch on 2FA for that account.
* Set `CLIENT_ORIGIN` to your website's address. Set `SMTP_*` for real emails, then `REQUIRE_EMAIL_VERIFICATION=true`.
* On hosts that sleep, set `DISABLE_SCHEDULER=true` and call `POST /api/admin/run-digest` from a free external cron.

## API (all under /api)
`auth/*` (register, login, forgot/reset-password, me, me/export, 2fa/*) · `profile` · `schemes` (filters: type, theme, scope, audience, gender=women|men, state,
category, exam, status, popular, q, sort; plus `/:id`, `/:id/similar`, admin `/admin/import`, `/admin/stale`) · `eligibility/check` · `saved` · `applications` ·
`track?referenceId=&email=` (public) · `documents` (status, upload, admin verify/reject) · `notifications` · `testimonials` · `feedback` · `admin/*`.

## Scholarship automation
See [SCHOLARSHIP-AUTOMATION.md](SCHOLARSHIP-AUTOMATION.md) for scheduled source checks, the admin review queue, and optional trusted deadline updates.
