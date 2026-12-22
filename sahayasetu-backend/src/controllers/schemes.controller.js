const db = require('../db'), { v4: uuid } = require('uuid'), { audit } = require('../utils/audit'), { parseCsv, rowToScheme } = require('../utils/csv');
const { enrichSchemes, displayAvailability, displayDeadline } = require('../services/live-scholarships');

// GET /api/schemes?type=&theme=&scope=&audience=&gender=women|men&state=&category=&course=&field=&level=&exam=&maxIncome=&status=&popular=&q=&sort=
async function listSchemes(req, res) {
  const { type, state, category, course, field, level, maxIncome, status, popular, q, sort, exam, theme, scope, audience, gender } = req.query;
  let list = await db.listSchemes({ activeOnly: !(req.user && req.user.role === 'admin' && req.query.includeUnpublished === 'true') });
  if (q) { const n = String(q).toLowerCase(); list = list.filter(s => (s.name + ' ' + s.provider + ' ' + (s.description || '')).toLowerCase().includes(n)); }
  if (type && type !== 'all') list = list.filter(s => s.type === type);
  if (theme) list = list.filter(s => s.theme === theme);
  if (scope) list = list.filter(s => s.level === scope);
  if (audience) list = list.filter(s => (s.audiences || []).includes(audience));
  if (gender === 'women') list = list.filter(s => Array.isArray(s.genders) && s.genders.includes('Female'));
  if (gender === 'men') list = list.filter(s => !Array.isArray(s.genders) || s.genders.includes('Male'));
  if (state) list = list.filter(s => !s.states || s.states.includes(state));
  if (category) list = list.filter(s => !s.categories || s.categories.includes(category));
  if (course) list = list.filter(s => !s.courses || s.courses.includes(course));
  if (field) list = list.filter(s => !s.fieldOfStudy || s.fieldOfStudy === field || s.fieldOfStudy === 'Any Field');
  if (level) list = list.filter(s => !s.educationLevels || s.educationLevels.includes(level));
  if (exam) list = list.filter(s => (s.examTags || []).includes(exam));
  if (maxIncome) list = list.filter(s => s.maxIncome == null || s.maxIncome >= Number(maxIncome));
  if (popular === 'true') list = list.filter(s => s.popular);
  list = await enrichSchemes(list);
  if (status && status !== 'all') list = list.filter(s => displayAvailability(s) === status);
  if (sort === 'deadline') list.sort((a, b) => new Date(displayDeadline(a) || '2999-01-01') - new Date(displayDeadline(b) || '2999-01-01'));
  else if (sort === 'amount') list.sort((a, b) => (b.amountValue || 0) - (a.amountValue || 0));
  else if (sort === 'popular') list.sort((a, b) => (b.popular ? 1 : 0) - (a.popular ? 1 : 0));
  else list.sort((a, b) => a.name.localeCompare(b.name));
  res.json({ count: list.length, schemes: list.map(s => ({ ...s, availability: displayAvailability(s) })) });
}
async function getScheme(req, res) { const s = await db.getSchemeById(req.params.id); if (!s) return res.status(404).json({ error: 'Scheme not found.' }); const [enriched] = await enrichSchemes([s]); res.json({ scheme: { ...enriched, availability: displayAvailability(enriched) } }); }
async function createScheme(req, res) {
  const b = req.body || {}; if (!b.name || !b.provider || !b.type) return res.status(400).json({ error: 'name, provider and type are required.' });
  const s = await db.createScheme({ ...b, id: uuid() }); await audit(req, 'scheme.create', 'scheme', s.id, { name: s.name }); res.status(201).json({ scheme: s });
}
async function updateScheme(req, res) {
  const e = await db.getSchemeById(req.params.id); if (!e) return res.status(404).json({ error: 'Scheme not found.' });
  const s = await db.updateScheme(req.params.id, { ...e, ...req.body }); await audit(req, 'scheme.update', 'scheme', s.id, { name: s.name }); res.json({ scheme: s });
}
async function setPublished(req, res) {
  if (!(await db.getSchemeById(req.params.id))) return res.status(404).json({ error: 'Scheme not found.' });
  const s = await db.setSchemeActive(req.params.id, req.body.active !== false); await audit(req, s.active ? 'scheme.publish' : 'scheme.unpublish', 'scheme', s.id, { name: s.name }); res.json({ scheme: s });
}
async function deleteScheme(req, res) { const e = await db.getSchemeById(req.params.id); await db.deleteScheme(req.params.id); await audit(req, 'scheme.delete', 'scheme', req.params.id, { name: e && e.name }); res.status(204).end(); }
async function similarSchemes(req, res) {
  const t = await db.getSchemeById(req.params.id); if (!t) return res.status(404).json({ error: 'Scheme not found.' });
  const ov = (a, b) => (a && b ? a.filter(x => b.includes(x)).length : 0);
  const scored = (await db.listSchemes({ activeOnly: true })).filter(s => s.id !== t.id).map(s => {
    let sc = 0; if (s.type === t.type) sc += 1; if (s.theme && s.theme === t.theme) sc += 2; if (s.fieldOfStudy && s.fieldOfStudy === t.fieldOfStudy) sc += 2;
    sc += ov(s.categories, t.categories) * 2 + ov(s.educationLevels, t.educationLevels) + ov(s.states, t.states) * 2 + ov(s.examTags, t.examTags) * 2 + ov(s.audiences, t.audiences);
    if (s.provider === t.provider) sc += 1; if (s.popular) sc += 0.5; return { s, sc };
  }).filter(x => x.sc > 1).sort((a, b) => b.sc - a.sc).slice(0, 4);
  res.json({ schemes: await enrichSchemes(scored.map(x => x.s)) });
}
async function staleSchemes(req, res) {
  const days = Math.max(1, Number(req.query.days) || 90), l = await db.listStaleSchemes(days);
  res.json({ days, count: l.length, schemes: l.map(s => ({ id: s.id, name: s.name, provider: s.provider, lastVerified: s.lastVerified, verified: s.verified })) });
}
async function importCsv(req, res) {
  const { csv, dryRun } = req.body || {};
  if (!csv || typeof csv !== 'string') return res.status(400).json({ error: 'Send the CSV text in a "csv" field.' });
  const rows = parseCsv(csv); if (!rows.length) return res.status(400).json({ error: 'The CSV has no data rows.' });
  if (rows.length > 500) return res.status(400).json({ error: 'Import at most 500 rows at a time.' });
  const valid = [], errors = [];
  rows.forEach((r, i) => { const o = rowToScheme(r); if (o.error) errors.push({ row: i + 2, name: r.name || '(blank)', error: o.error }); else valid.push(o.scheme); });
  if (dryRun) return res.json({ dryRun: true, valid: valid.length, errors });
  const result = valid.length ? await db.bulkUpsertSchemes(valid) : { created: 0, updated: 0 };
  await audit(req, 'scheme.import', 'scheme', null, { ...result, skipped: errors.length }); res.json({ ...result, skipped: errors.length, errors });
}
async function sourceUpdates(req, res) {
  if (req.user.institution) return res.status(403).json({ error: 'Only a global administrator can review source updates.' });
  res.json({ updates: await db.listScholarshipUpdates() });
}
async function decideSourceUpdate(req, res) {
  if (req.user.institution) return res.status(403).json({ error: 'Only a global administrator can review source updates.' });
  const { decision } = req.body || {};
  if (!['approve','reject'].includes(decision) || !/^[a-f0-9]{64}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid update decision.' });
  const status = await db.decideScholarshipUpdate(req.params.id, decision, req.user);
  if (status === 'missing') return res.status(404).json({ error: 'Update not found.' });
  if (status === 'conflict') return res.status(409).json({ status, error: 'The scheme changed since this proposal was created. Wait for a fresh source check.' });
  res.json({ status });
}
module.exports = { sourceUpdates, decideSourceUpdate, listSchemes, getScheme, createScheme, updateScheme, setPublished, deleteScheme, similarSchemes, staleSchemes, importCsv };
