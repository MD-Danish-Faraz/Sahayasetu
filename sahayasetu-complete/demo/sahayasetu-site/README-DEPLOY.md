# Deploying SahayaSetu

This folder (`sahayasetu-site/`) is the frontend only — a static site with no
build step. It talks to the SahayaSetu backend (separate project) over
HTTPS, so it needs that backend deployed and reachable first.

## 1. Deploy the backend first

Follow the backend's own README.md. Quick version:
1. Push the `sahayasetu-backend` folder to its own GitHub repo (or deploy
   directly from your machine).
2. Deploy it on **Render** or **Railway** (both have free tiers):
   - Build command: `npm install`
   - Start command: `npm start`
   - Environment variables: copy everything from `.env.example`, and set
     `DB_CLIENT=postgres` with a `DATABASE_URL` from a free Postgres
     provider ([Neon](https://neon.tech) or [Supabase](https://supabase.com)
     both work well and take under 2 minutes to set up).
   - Run `npm run migrate` and `npm run seed` once, either via the host's
     shell/console feature or as a one-off "Job" — check your host's docs
     for how to run a one-time command against your deployed service.
3. Note the resulting API URL, e.g. `https://sahayasetu-api.onrender.com`.
4. Set `CLIENT_ORIGIN` on the backend to your Netlify site's URL (step 3
   below) so CORS allows the frontend to call it. You'll come back and set
   this after step 3, since Netlify assigns the URL on first deploy.

## 2. Point the frontend at your backend

Edit `config.js` in this folder:
```js
window.SCHOLARMATCH_API_BASE = "https://sahayasetu-api.onrender.com/api";
```
(Use your actual backend URL from step 1, with `/api` on the end.)

## 3. Deploy this folder to Netlify

**Option A — drag and drop (fastest):**
Go to [app.netlify.com/drop](https://app.netlify.com/drop) and drag this
`sahayasetu-site` folder onto the page. Netlify gives you a live URL
immediately.

**Option B — connect a Git repo:**
Push this folder to a GitHub repo, then in Netlify: "Add new site" →
"Import an existing project" → pick the repo. Build command: leave blank
(or `echo "no build"`). Publish directory: `.` (already set in
`netlify.toml`).

Netlify will give you a URL like `https://sahayasetu.netlify.app`. Go
back to your backend host's environment variables and set:
```
CLIENT_ORIGIN=https://sahayasetu.netlify.app
```
then redeploy/restart the backend so the new CORS setting takes effect.

## 4. Test it

Open your Netlify URL and:
1. Register a student account, complete the wizard, check your matches.
2. Log out, log in as the seeded admin (`admin@sahayasetu.demo` /
   `Admin@123` — **change this password on your deployed backend**), and
   confirm you can see and manage schemes and applicants.
3. Upload a real document on a scheme's details page and confirm it
   appears for the admin to verify.

## Custom domain (optional)

Both Netlify and Render/Railway support attaching your own domain for
free (Netlify: Site settings → Domain management; Render/Railway: similar
"Custom Domain" section). Point your frontend domain at Netlify and,
optionally, an `api.yourdomain.com` subdomain at your backend — then
update `config.js` and `CLIENT_ORIGIN` to match.

## Ongoing costs

Everything above (Netlify, Render/Railway free tier, Neon/Supabase free
tier) can run at zero cost for a project at this scale. Free backend
tiers typically "sleep" after inactivity and take a few seconds to wake
up on the next request — normal for a free-tier deployment, and worth
upgrading to a paid tier if that latency matters for your users.


---

# v2: extra setup (all optional, all free)

**CAPTCHA** — get free reCAPTCHA v2 keys at google.com/recaptcha/admin (add your Netlify domain). Put the *site key* in `config.js` (`SCHOLARMATCH_RECAPTCHA_SITE_KEY`) and the *secret* in the backend's `RECAPTCHA_SECRET`.

**Emails (verification, password reset, weekly digest)** — in the backend's environment set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`. Easiest free options: a Gmail account with an *App Password*, or Brevo's free SMTP. Then set `REQUIRE_EMAIL_VERIFICATION=true`.

**Google-findable scheme pages (SEO)** — a single-page app with `#/` URLs can't be indexed per scheme, so this project pre-generates one real HTML page per scheme (`/s/<id>.html`) plus `sitemap.xml` and `robots.txt`:
1. In Netlify → Site settings → Environment variables add `API_BASE` (your backend URL ending in `/api`) and `SITE_URL` (your Netlify URL).
2. That's it — `netlify.toml` already runs the generator on every deploy. Trigger a redeploy whenever you add/edit schemes.
3. Submit `https://YOUR-SITE/sitemap.xml` in Google Search Console.
(You can also run it by hand: `node scripts/generate-seo-pages.js <API_BASE> <SITE_URL>`.)

**Languages** — English, Hindi and Kannada switch from the header for navigation, the home-page hero and section titles. To translate more of the interface, add entries to the `I18N` object near the top of `index.html` (the key is the English text). Have a native speaker review the Hindi/Kannada wording before launch.

**Admin tools** — log in as admin → *Insights* for analytics, data-freshness, CSV import, student stories, audit log, and adding college coordinators.


---

# Before you launch — checklist

1. **Name & domain:** check that "SahayaSetu" is free to use (search the trademark registry at ipindia.gov.in, and check the domain name you want). Change the name in `index.html` if it clashes.
2. **Admin account:** set your own `ADMIN_SEED_EMAIL` / `ADMIN_SEED_PASSWORD` *before* the first `npm run seed`; turn on two-factor login for it.
3. **Contact details:** the Privacy, Terms and Contact pages use mddanishfaraz10@gmail.com — change `CONTACT_EMAIL` in `index.html` if you want another address, and add a postal address there if you have a registered one.
4. **Real emails:** set the `SMTP_*` variables on the backend, then `REQUIRE_EMAIL_VERIFICATION=true`.
5. **File storage:** use S3 / Cloudflare R2 (not local disk) before real students upload documents.
6. **CAPTCHA:** add reCAPTCHA keys (see above).
7. **Re-verify data:** open each scheme in Admin and re-check it on the official site, especially those without the "Official-source verified" badge; then tick them as verified.
8. **Legal review:** have someone qualified read the Privacy policy and Terms before launch.
9. **Backups:** schedule regular database backups (Neon has point-in-time restore).
10. **Test:** register, run the eligibility check, upload a document, verify it as admin, delete the test account.
