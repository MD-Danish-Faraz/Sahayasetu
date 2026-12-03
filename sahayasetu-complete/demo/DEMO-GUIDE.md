# SahayaSetu — demo guide (about 7 minutes)

## Before you present
1. Install **Node.js (LTS)** from nodejs.org (once).
2. Unzip this folder. **Windows:** double-click `start-demo.bat`. **Mac/Linux:** run `sh start-demo.sh`.
3. Wait for "SahayaSetu is running" — your browser opens at **http://localhost:4000**. (First start takes about a minute.)
4. Demo logins — Student: `demo.student@sahayasetu.demo` / `Demo@1234` · Admin: `admin@sahayasetu.demo` / `Admin@123`.

## The story (follow this order)
1. **Home page** — "Two sections: Scholarships and Government schemes." Point to the category tiles and the **Karnataka** block (Gruha Lakshmi, Gruha Jyothi, Shakti, Yuva Nidhi).
2. **Quick check** (no login) — answer the four questions, show the rough match count.
3. **Government Schemes** (menu) — filter: *Category → Farmers*, then *For → Women*, then *Run by → Karnataka*. Mention "Open to men" (few schemes are men-only).
4. **Open Gruha Lakshmi** — show the **"Official-source verified"** badge, the **Source & verification** box, "Not eligible if…" conditions, and documents in **bold**. Open a scheme *without* the badge and show the honest "rules not stored yet" note.
5. **Log in as the demo student** → Dashboard (profile, saved schemes, tracked application with reference ID).
6. **Check what I'm eligible for** — walk through the 5 steps, then show **Your matches** grouped by category and the pass / fail / "needs checking" explanation on a scheme page. Try changing "income-tax payer" to Yes → Gruha Lakshmi flips to "does not match".
7. **Documents** — mark a document, upload a small PDF. Show that a fake `.exe` renamed to `.pdf` is **blocked**.
8. **Track an application** (menu, no login) — enter the reference ID + email.
9. **Log out → log in as Admin** → *Applicants*: open the student, **Verify** or **Not verified** a document (with a reason). Then log back in as the student and show the **notification bell**.
10. **Admin → Insights**: analytics, data-freshness list, CSV bulk import, audit log, two-factor setup.
11. Close with the footer: **Privacy, Terms, Disclaimer**, "Download my data", "Delete my account".

## What to say honestly
- 13 of the 31 government schemes are **verified against official sources** (they carry the green badge); the rest show name, department and official link and say their full rules aren't stored yet. The 68 scholarships are compiled from public sources and are marked "confirm on the official site".
- It is an independent guide, **not a government website**.

## If something goes wrong
- *Page is blank / "Could not reach the API"*: make sure the black start window is still open and says "running".
- *Port already in use*: close other programs using port 4000, or restart your computer.
- *Start fresh*: stop the server, delete `sahayasetu-backend/data.sqlite` and `sahayasetu-backend/.env`, run the start file again.
