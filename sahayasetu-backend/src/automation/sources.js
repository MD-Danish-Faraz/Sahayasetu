const { norm, httpsUrl, validatePatch, makeProposal, parsePublishedDate } = require('./changes');
const { validDate, daysUntil } = require('../utils/availability');

// Sources are opt-in: only configure a provider endpoint/page after checking its
// automation terms and any robots restrictions. Never follow HTTP redirects.
async function fetchText(url, { fetchImpl = fetch, maxBytes = 2_000_000, timeoutMs = 20000 } = {}) {
  const response = await fetchImpl(httpsUrl(url), {
    redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'SahayaSetuScholarshipMonitor/1.0', Accept: 'application/json, text/html, text/plain' }
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  if (Number(response.headers.get('content-length')) > maxBytes) throw new Error('Response too large');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let bytes = 0, out = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error('Response too large');
      out += decoder.decode(value, { stream: true });
    }
    return out + decoder.decode();
  } finally { await reader.cancel().catch(() => {}); }
}
function schemeFor(mapping, schemes) {
  const s = schemes.find(s => s.id === mapping.schemeId);
  if (!s || s.type !== 'scholarship' || !s.active || s.officialUrl !== mapping.expectedUrl) throw new Error('Scheme ID or official URL does not match: ' + mapping.schemeId);
  return s;
}
function approvedSource(source) {
  if (!source || source.enabled !== true) return false;
  if (!source.id || typeof source.permissionNote !== 'string' || !source.permissionNote.trim()) throw new Error('Enabled source requires documented permission');
  httpsUrl(source.url);
  if (!['json','page','scholarkhoj'].includes(source.kind)) throw new Error('Unknown source kind');
  return true;
}
// JSON is a provider-approved, normalized feed: {items:[{id,name,deadline,...}]}.
// Never fuzzy-match a name or generic portal URL to a scheme.
function proposalsFromJson(source, data, schemes) {
  if (!Array.isArray(data.items) || data.items.length > 1000) throw new Error('Expected an items array with at most 1000 entries');
  if (!Array.isArray(source.mappings)) throw new Error('JSON source needs explicit mappings');
  const items = new Map();
  for (const item of data.items) {
    if (!item || typeof item.id !== 'string' || !item.id || typeof item.name !== 'string' || !item.name.trim() || items.has(item.id)) throw new Error('Invalid or duplicate feed ID');
    items.set(item.id, item);
  }
  const proposals = [], errors = [], mapped = new Set(), targets = new Set();
  for (const mapping of source.mappings) {
    if (mapped.has(mapping.externalId) || targets.has(mapping.schemeId)) throw new Error('Duplicate source mapping');
    mapped.add(mapping.externalId); targets.add(mapping.schemeId);
    try {
      const item = items.get(mapping.externalId), s = schemeFor(mapping, schemes);
      if (!item || !mapping.expectedName || norm(item.name) !== norm(mapping.expectedName)) throw new Error('Exact feed name/ID not found');
      const patch = {};
      // Missing values do not erase previously stored information.
      for (const k of ['deadline','amountLabel','amountValue','benefits','applicationProcess']) {
        if (item[k] !== undefined && item[k] !== null && item[k] !== '') patch[k] = item[k];
      }
      if (!Object.keys(patch).length) throw new Error('No supported fields');
      validatePatch(patch);
      const evidence = 'Provider feed record: ' + item.id.slice(0, 150) + ' (' + item.name.slice(0, 240) + ')';
      const proposal = makeProposal(s, patch, source.url, evidence);
      if (proposal) proposals.push({ ...proposal, autoApply: source.autoApplyDeadline === true && Object.keys(patch).length === 1 && 'deadline' in patch });
    } catch (e) { errors.push({ schemeId: mapping.schemeId, error: e.message }); }
  }
  // Unmapped records are review/discovery candidates, never silently published.
  const discoveries = [...items.values()].filter(x => !mapped.has(x.id)).map(x => {
    // Flag possible duplicates by exact normalized name; administrators decide.
    let officialUrl = null;
    try { officialUrl = httpsUrl(x.officialUrl); } catch (_) {}
    return { externalId: x.id.slice(0, 150), name: x.name.slice(0, 240), deadline: parsePublishedDate(x.deadline), officialUrl,
      possibleExistingIds: schemes.filter(s => norm(s.name) === norm(x.name)).map(s => s.id), sourceUrl: source.url };
  });
  return { proposals, discoveries, errors };
}
function proposalFromPage(source, body, schemes) {
  const s = schemeFor(source, schemes);
  // Source-specific identity and application-cycle markers are mandatory, and
  // the configured deadline pattern must return exactly one matching value.
  // Page-derived data always requires a human decision.
  if (!source.identityText || !source.cycleText || !body.includes(source.identityText) || !body.includes(source.cycleText)) throw new Error('Scholarship or current cycle marker missing');
  if (typeof source.deadlinePattern !== 'string' || source.deadlinePattern.length > 400) throw new Error('Invalid deadline pattern');
  const matches = [...body.matchAll(new RegExp(source.deadlinePattern, 'gi'))];
  if (matches.length !== 1 || !matches[0][1]) throw new Error('Deadline missing or ambiguous');
  const deadline = parsePublishedDate(matches[0][1]);
  if (!deadline) throw new Error('No unambiguous full date');
  const p = makeProposal(s, { deadline }, source.url, matches[0][0].slice(0, 1000));
  return { proposals: p ? [{ ...p, autoApply: false }] : [], discoveries: [], errors: [] };
}
// ScholarKhoj is a third-party, publicly documented read-only API, not an
// official provider. Its records are suggestions only. Never auto-approve them.
const SCHOLARKHOJ_URL = 'https://scholarkhoj.com/api/v1/scholarships';
async function fetchScholarKhoj(source, options) {
  if (httpsUrl(source.url) !== SCHOLARKHOJ_URL) throw new Error('Unexpected ScholarKhoj endpoint');
  const records = [], cursors = new Set();
  let cursor = null;
  for (let i = 0; i < 10; i++) {
    const url = new URL(SCHOLARKHOJ_URL);
    url.searchParams.set('status', 'all');
    url.searchParams.set('limit', '50');
    if (cursor) url.searchParams.set('cursor', cursor);
    const page = JSON.parse(await fetchText(url.href, options));
    if (!Array.isArray(page.data) || page.data.length > 50 ||
        typeof page.data_updated_at !== 'string' || !Number.isFinite(Date.parse(page.data_updated_at)) ||
        !Object.hasOwn(page, 'next_cursor')) throw new Error('Unexpected ScholarKhoj response');
    records.push(...page.data);
    if (page.next_cursor === null) return records;
    if (typeof page.next_cursor !== 'string' || !page.next_cursor || page.next_cursor.length > 500 ||
        cursors.has(page.next_cursor)) throw new Error('Invalid ScholarKhoj pagination');
    cursor = page.next_cursor;
    cursors.add(cursor);
  }
  throw new Error('ScholarKhoj pagination limit exceeded; no partial feed applied');
}
function proposalsFromScholarKhoj(source, records, schemes, now = new Date()) {
  if (!Array.isArray(records) || records.length > 500 || !Array.isArray(source.mappings))
    throw new Error('Malformed ScholarKhoj feed or mapping');
  const items = new Map(), mapped = new Set(), targets = new Set();
  for (const x of records) {
    if (!x || typeof x.id !== 'string' || !x.id || typeof x.title !== 'string' || !x.title.trim() || items.has(x.id))
      throw new Error('Invalid or duplicate ScholarKhoj ID');
    items.set(x.id, x);
  }
  const proposals = [], errors = [], observations = [], discoveries = [];
  for (const m of source.mappings) {
    if (mapped.has(m.externalId) || targets.has(m.schemeId)) throw new Error('Duplicate ScholarKhoj mapping');
    mapped.add(m.externalId); targets.add(m.schemeId);
    try {
      const x = items.get(m.externalId), s = schemeFor(m, schemes);
      if (!x || x.type !== 'scholarship' || !m.expectedName || norm(x.title) !== norm(m.expectedName))
        throw new Error('Exact ScholarKhoj identity not found');
      const officialUrl = httpsUrl(x.official_url);
      if (!Array.isArray(m.officialHosts) || !m.officialHosts.includes(new URL(officialUrl).hostname))
        throw new Error('ScholarKhoj official link does not match approved provider host');
      const status = x.status;
      if (!['upcoming','open','closing-soon','closed','archived'].includes(status))
        throw new Error('Invalid ScholarKhoj application status');
      const verified = typeof x.last_verified === 'string' ? x.last_verified.slice(0, 10) : null;
      const age = daysUntil(verified, now);
      const fresh = age !== null && age <= 0 && age >= -90;
      const deadline = x.deadline === null ? null : x.deadline;
      if (deadline !== null && !validDate(deadline)) throw new Error('Invalid ScholarKhoj deadline');
      const observation = { source: source.id, schemeId: s.id, status, deadline, officialUrl,
        lastVerifiedBySource: verified, fresh, actionable: false };
      observations.push(observation);
      if (!fresh || deadline === null || status === 'upcoming' || status === 'archived') continue;
      // A closed portal can stop accepting submissions before its published
      // deadline. Do not create a date-only change that suggests it is open.
      const remaining = daysUntil(deadline, now);
      if ((status === 'closed' && remaining >= 0) ||
          ((status === 'open' || status === 'closing-soon') && remaining < 0)) continue;
      observation.actionable = true;
      const evidence = 'ScholarKhoj API (' + x.id.slice(0, 180) + '), source checked ' + verified +
        ', status ' + status + '. Verify the date on the official provider page before approval. ' +
        'https://scholarkhoj.com/scholarships/' + encodeURIComponent(x.id);
      const p = makeProposal(s, { deadline }, officialUrl, evidence.slice(0, 1000));
      if (p) proposals.push({ ...p, autoApply: false });
    } catch (e) { errors.push({ schemeId: m.schemeId, error: e.message }); }
  }
  for (const x of records) {
    if (mapped.has(x.id)) continue;
    let officialUrl = null;
    try { officialUrl = httpsUrl(x.official_url); } catch (_) {}
    discoveries.push({ externalId: x.id.slice(0, 150), name: x.title.slice(0, 240),
      deadline: validDate(x.deadline) ? x.deadline : null, officialUrl,
      possibleExistingIds: schemes.filter(s => norm(s.name) === norm(x.title)).map(s => s.id), sourceUrl: SCHOLARKHOJ_URL });
  }
  return { proposals, errors, discoveries, observations };
}
async function checkSource(source, schemes, options) {
  if (!approvedSource(source)) return { proposals: [], discoveries: [], errors: [], skipped: true };
  if (source.kind === 'scholarkhoj') return proposalsFromScholarKhoj(source, await fetchScholarKhoj(source, options), schemes);
  const text = await fetchText(source.url, options);
  return source.kind === 'json' ? proposalsFromJson(source, JSON.parse(text), schemes) : proposalFromPage(source, text, schemes);
}
module.exports = { fetchText, approvedSource, proposalsFromJson, proposalFromPage, checkSource, fetchScholarKhoj, proposalsFromScholarKhoj };
