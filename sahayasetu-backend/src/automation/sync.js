// Runs independently of Render. Report-only by default; a dedicated database
// credential enables safe proposal creation. No student data is requested.
const fs = require('node:fs/promises');
const path = require('node:path');
const { checkSource, fetchText } = require('./sources');
const { availability, daysUntil, indiaDate } = require('../utils/availability');

async function run() {
  const cfg = JSON.parse(await fs.readFile(path.join(__dirname, 'approved-sources.json'), 'utf8'));
  if (!Array.isArray(cfg.sources) || cfg.sources.length > 100) throw new Error('Invalid sources manifest');
  const apiUrl = 'https://sahayasetu-bc7q.onrender.com/api/schemes?type=scholarship';
  // Render free instances may need time to wake from sleep.
  let api;
  try { api = JSON.parse(await fetchText(apiUrl, { timeoutMs: 90000 })); }
  catch (_) { api = JSON.parse(await fetchText(apiUrl, { timeoutMs: 90000 })); }
  if (!Array.isArray(api.schemes)) throw new Error('Scholarship API did not return a schemes list');
  const schemes = api.schemes.filter(s => s.type === 'scholarship' && s.active === true);
  const report = { checkedAt: new Date().toISOString(), dateInIndia: indiaDate(), schemes: schemes.length,
    availability: {}, needingReview: [], sourceResults: [], proposals: [], discoveries: [], observations: [], errors: [], enabledSources: 0 };
  const enabled = cfg.sources.filter(s => s.enabled === true);
  report.enabledSources = enabled.length;
  const monitoredIds = new Set(enabled.flatMap(s => s.kind !== 'page' ? (s.mappings || []).map(m => m.schemeId) : [s.schemeId]));
  for (const s of schemes) {
    const status = availability(s);
    report.availability[status] = (report.availability[status] || 0) + 1;
    const age = daysUntil(s.lastVerified);
    if (!s.verified || age === null || age < -90 || status !== 'open' || !monitoredIds.has(s.id)) {
      report.needingReview.push({ id: s.id, name: s.name, deadline: s.deadline, status,
        officialUrl: s.officialUrl, verified: !!s.verified, lastVerified: s.lastVerified, sourceConfigured: monitoredIds.has(s.id) });
    }
  }
  let db = null;
  report.database = 'report-only (no sync secret configured)';
  if (enabled.length && process.env.SCHOLARSHIP_SYNC_DATABASE_URL) {
    process.env.DATABASE_URL = process.env.SCHOLARSHIP_SYNC_DATABASE_URL;
    process.env.PGSSL_VERIFY = 'true';
    delete process.env.PGSSL;
    db = require('../db/postgresRepo');
  }
  try {
    if (db) {
      try {
        if (!await db.checkScholarshipSyncAccess()) throw new Error('Missing grants');
        report.database = 'connected; SELECT and INSERT permissions confirmed';
      } catch (_) {
        report.database = 'connection or permission check failed';
        report.errors.push({ error: 'Sync database preflight failed; check the secret and restricted role grants.' });
        await db.close();
        db = null;
      }
    }
    for (const source of enabled) {
      try {
        const result = await checkSource(source, schemes);
        report.sourceResults.push({ id: source.id, url: source.url, proposals: result.proposals.length, discoveries: result.discoveries.length, errors: result.errors.length });
        report.discoveries.push(...result.discoveries);
        report.observations.push(...(result.observations || []));
        report.errors.push(...result.errors.map(error => ({ source: source.id, ...error })));
        for (const p of result.proposals) {
          let outcome = 'report-only';
          try {
            if (db) {
              const inserted = await db.storeScholarshipUpdate(p);
              outcome = inserted ? 'pending-review' : 'already-recorded';
              // Explicit opt-in on a trusted JSON source and at workflow level;
              // only a new, single deadline proposal can be automatically accepted.
              if (inserted && p.autoApply && process.env.AUTO_APPLY_TRUSTED_DEADLINES === 'true') {
                outcome = await db.decideScholarshipUpdate(p.id, 'approve', { name: 'Scholarship source automation' });
              }
            }
          } catch (_) { report.errors.push({ source: source.id, schemeId: p.schemeId, error: 'Database proposal or decision failed. Check connection, schema and role grants.' }); outcome = 'database-error'; }
          const { autoApply, ...publicProposal } = p;
          report.proposals.push({ ...publicProposal, outcome });
        }
      } catch (e) {
        report.errors.push({ source: source.id, error: e.message });
      }
    }
  } finally { if (db) await db.close(); }
  await fs.mkdir('automation-report', { recursive: true });
  await fs.writeFile('automation-report/scholarship-updates.json', JSON.stringify(report, null, 2));
  console.log('Checked ' + report.schemes + ' published scholarships; ' + report.enabledSources + ' approved sources; ' + report.proposals.length + ' proposals; ' + report.discoveries.length + ' discoveries; ' + report.errors.length + ' errors.');
  console.log('Database: ' + report.database);
  if (!report.enabledSources) console.log('No provider sources enabled. The report lists records needing manual verification; no external data collected.');
  if (report.errors.length) process.exitCode = 1;
}
if (require.main === module) run().catch(() => { console.error('Scholarship update failed. Check public API and configuration. No guessed data was applied.'); process.exitCode = 1; });
module.exports = { run };
