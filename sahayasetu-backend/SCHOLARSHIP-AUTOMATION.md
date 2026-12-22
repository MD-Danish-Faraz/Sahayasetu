# Scholarship automation setup

## What happens automatically

- The API and website calculate **deadline not passed / deadline passed / date unknown** using the India calendar. A provider may change a deadline or close earlier, so a stored date is not proof that a portal is open. No deadline means unknown, not open.
- GitHub Actions runs `Scholarship updates` about every six hours on the main branch (and on manual dispatch). It reads only published scholarship records from the existing public Render API, reports expired/unverified/unconfigured records and checks configured, permitted provider sources.
- Approved structured sources can supply new deadlines, benefit amounts, benefits or application-process text. By default, differences are queued for global admin review in **Admin → Insights & tools → Source updates**. Unknown cards/new feed IDs are listed in the report as discovery candidates, not automatically published.
- The queue preserves existing scheme IDs, eligibility rules, student applications and saved schemes. Approvals check that the relevant old fields and official URL still match, write only the proposed fields and log the original/proposed values, source and decision. Repeated proposals are not duplicated.
- A source check is not a full scholarship verification. The `verified` and `lastVerified` flags are not changed during a source sync. Review eligibility, income limits, documents, etc. independently using the admin editor.

## First run (no database or API secrets necessary)

1. Review the PR and deploy the merged backend/frontend through your existing Render and Netlify projects. The backend creates the new `scholarship_updates` table non-destructively on startup; you do not need to reseed the database.
2. Open your repository → Actions → Scholarship updates → Run workflow (main).
3. Open the run summary and its **scholarship-update-report** artifact, then read `scholarship-updates.json`. This report contains published schemes needing review, proposed changes, discoveries, errors and enabled source counts. Source access errors never infer a closed scholarship or clear stored data.

The initial enabled source is the independent ScholarKhoj public API (https://scholarkhoj.com/developers/). It documents free, unauthenticated use by apps, with a limit of 60 requests/minute and a requirement to show official links and ask users to verify details. The adapter reads at most 10 pages per run, no personal data. It tracks six explicitly mapped scholarships: AICTE Pragati, Saksham, Swanath, PM-USP CSSS, Ishan Uday and Reliance UG. ScholarKhoj records are not official provider verification: fresh, consistent, explicit dates only become review proposals, never auto-applied. Provider-reported status, including cases with no confirmed date, appears in the report's observations; it does not replace the existing date-based status. Unmapped records are discovery candidates only, not necessarily new scholarships. If the API changes, its ID/title changes, or the live site record no longer matches the mapping, the report flags the issue instead of guessing.

## Extend source collection

Edit `src/automation/approved-sources.json`. Use only a documented API/feed intended for apps or public page for which you have confirmed that automated access is permitted (terms and robots rules). Use a specific scholarship URL, not merely a generic portal homepage. Do not enter passwords, API secrets or student information into this file. Review config edits before merging.

### Structured feed (preferred)
The supported feed format is JSON with an `items` array; each item has a stable string `id`, full `name` and optional fields `deadline` (YYYY-MM-DD), `amountLabel` and `amountValue` together (integer rupees), `benefits`, `applicationProcess`, and `officialUrl` for discovery candidates. If a provider uses a different schema, add and test a provider-specific adapter rather than inventing records. The sample URLs and IDs below are illustrative, not live scholarship sources:

```json
{
  "sources": [
    {
      "id": "example-foundation",
      "kind": "json",
      "enabled": true,
      "permissionNote": "Provider-approved API; record documentation/permission here.",
      "url": "https://foundation.example/scholarship-feed.json",
      "autoApplyDeadline": false,
      "mappings": [
        {
          "externalId": "provider-scholarship-id",
          "expectedName": "Exact name in the provider feed",
          "schemeId": "existing-db-scheme-id",
          "expectedUrl": "https://foundation.example/scholarship"
        }
      ]
    }
  ]
}
```
Map each item to its exact existing SahayaSetu ID (visible from the scheme detail route or the update report). `expectedUrl` must exactly match the current database value; update it through the admin panel first if the original URL is generic/wrong. A feed item's exact name must match the explicit expected name. Unmapped items become discoveries in the report, with possible exact-name duplicates flagged. Missing or ambiguous fields are never erased or guessed.

### Provider announcement page (review only)
A permitted scholarship-specific static page can be checked for a single explicit date:
```json
{
  "sources": [
    {
      "id": "example-announcement",
      "kind": "page",
      "enabled": true,
      "permissionNote": "Document the provider's permission and allowed path.",
      "url": "https://foundation.example/announcement",
      "schemeId": "existing-db-scheme-id",
      "expectedUrl": "https://foundation.example/scholarship",
      "identityText": "Exact scholarship name on the page",
      "cycleText": "Academic year 2026-27",
      "deadlinePattern": "Application deadline: ([0-9]{1,2} [A-Za-z]+ [0-9]{4})"
    }
  ]
}
```
The pattern must match exactly once, with the full date in capture group 1 (ISO or e.g. 31 January 2027). The scholarship and cycle markers must exist in the fetched document. Pages requiring login, JavaScript rendering, CAPTCHAs, redirects, or ambiguous multiple matches are not supported; review them manually. Do not bypass access restrictions. Update cycle text/patterns when the provider changes its format. This adapter never auto-applies changes.

## Enable in-site review (one-time secure database setup)

After the deployed backend has initialized the table, create a dedicated restricted PostgreSQL role in Neon for the updater. Do NOT reuse the database owner's connection string or a student/admin account. You can use the following SQL as a starting point with your own securely generated password (never commit the password or share it in chat; replace the placeholder privately):

```sql
CREATE ROLE sahayasetu_sync LOGIN PASSWORD 'REPLACE_WITH_YOUR_OWN_STRONG_PASSWORD';
GRANT USAGE ON SCHEMA public TO sahayasetu_sync;
GRANT INSERT, SELECT ON TABLE public.scholarship_updates TO sahayasetu_sync;
```
Ensure this role is not a member of another elevated role and has no grants on student/profile/document/application tables. In Neon, copy its connection string, using TLS with `sslmode=verify-full`, and save it as a **repository secret** named `SCHOLARSHIP_SYNC_DATABASE_URL` under GitHub Settings → Secrets and variables → Actions. The scheduled job will now create durable pending proposals in Neon. Without the secret it remains report-only. The backend's existing connection handles admin decisions.

### Optional automatic application of trusted, exact deadlines
Only enable this after running in review mode and checking the provider's feed. Set `autoApplyDeadline: true` on that trusted JSON source and create the Actions repository **variable** `AUTO_APPLY_TRUSTED_DEADLINES=true`. The restricted role then needs these extra grants:

```sql
GRANT SELECT ON TABLE public.schemes TO sahayasetu_sync;
GRANT UPDATE (deadline, updated_at) ON TABLE public.schemes TO sahayasetu_sync;
GRANT UPDATE (status, decided_at, decided_by) ON TABLE public.scholarship_updates TO sahayasetu_sync;
GRANT INSERT ON TABLE public.audit_log TO sahayasetu_sync;
```
Only newly recorded, date-only proposals from explicitly opted-in JSON sources are auto-applied. Changes involving amounts or other information, and page-based changes, remain pending. If privileges or source parsing fail, the report flags the error. Never grant this role general update or delete permissions. To disable auto-application, set the variable to false and revoke the three extra write grants. To disable all provider checks, set their `enabled` field to false.

## Local development/testing

From `sahayasetu-backend`:
```bash
node --test test/scholarship-updates.test.js
npm ci --omit=optional
node --test test/scholarship-updates-db.test.js
node src/automation/sync.js
```
The DB integration test defaults to an isolated SQLite database in memory. The pull-request workflow also runs integration tests against a disposable PostgreSQL database; never point the tests at production. For a local report run without credentials, the script reads the public API and enabled sources and writes `automation-report/scholarship-updates.json`. Keep database credentials in repository secrets or local environment variables only. No student information is sent to scholarship sources.

## Limitations

- **Application selection/rejection** is private to scholarship providers; this integration cannot read individual application status without an authorized provider API.
- New discoveries, eligibility rules, documents, scheme-wide verification and unstructured ambiguous changes remain subject to review.
- A schedule may be delayed and a source may return a temporary error or change its format. Review the report and keep provider adapters up to date.
