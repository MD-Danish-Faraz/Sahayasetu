const { norm, httpsUrl, validatePatch, makeProposal, parsePublishedDate } = require('./changes');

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
  if (!['json','page'].includes(source.kind)) throw new Error('Unknown source kind');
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
async function checkSource(source, schemes, options) {
  if (!approvedSource(source)) return { proposals: [], discoveries: [], errors: [], skipped: true };
  const text = await fetchText(source.url, options);
  return source.kind === 'json' ? proposalsFromJson(source, JSON.parse(text), schemes) : proposalFromPage(source, text, schemes);
}
module.exports = { fetchText, approvedSource, proposalsFromJson, proposalFromPage, checkSource };
