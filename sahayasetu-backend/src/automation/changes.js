// Only these fields can be proposed/applied. Eligibility rules and verification
// flags require an administrator's separate assessment.
const { createHash } = require('node:crypto');
const { validDate } = require('../utils/availability');
const FIELDS = Object.freeze({
  deadline: 'deadline', amountLabel: 'amount_label', amountValue: 'amount_value',
  benefits: 'benefits', applicationProcess: 'application_process'
});
const norm = value => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
function httpsUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) throw new Error('Invalid HTTPS URL');
  const u = new URL(value);
  if (u.protocol !== 'https:' || u.username || u.password || u.hash || u.port) throw new Error('Only ordinary HTTPS URLs are allowed');
  return u.href;
}
function validatePatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Invalid change');
  const keys = Object.keys(patch);
  if (!keys.length || keys.some(k => !Object.hasOwn(FIELDS, k))) throw new Error('Unsupported change field');
  if ('deadline' in patch && !validDate(patch.deadline)) throw new Error('Deadline must be a real YYYY-MM-DD date');
  if (('amountLabel' in patch) !== ('amountValue' in patch)) throw new Error('Amount text and value must be supplied together');
  if ('amountValue' in patch && (!Number.isSafeInteger(patch.amountValue) || patch.amountValue < 0 || patch.amountValue > 2147483647)) throw new Error('Invalid amount');
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'amountValue' || key === 'deadline') continue;
    if (typeof value !== 'string' || !value.trim() || value.length > 2000) throw new Error('Invalid ' + key);
  }
  return patch;
}
function makeProposal(scheme, patch, sourceUrl, evidence = '') {
  validatePatch(patch);
  sourceUrl = httpsUrl(sourceUrl);
  if (typeof evidence !== 'string' || evidence.length > 1000) throw new Error('Invalid evidence');
  const before = {}, after = {};
  for (const k of Object.keys(patch).sort()) {
    before[k] = scheme[k] ?? null; after[k] = patch[k];
  }
  // Retain the full amount pair even if only one part differs.
  if (!Object.keys(after).some(k => after[k] !== before[k])) return null;
  const id = createHash('sha256').update(JSON.stringify([scheme.id, scheme.officialUrl, sourceUrl, before, after])).digest('hex');
  return { id, schemeId: scheme.id, expectedUrl: scheme.officialUrl, sourceUrl, evidence, before, after };
}
function matchesBefore(scheme, proposal) {
  if (!proposal.before || typeof proposal.before !== 'object' ||
      JSON.stringify(Object.keys(proposal.before).sort()) !== JSON.stringify(Object.keys(proposal.after).sort())) return false;
  return !!scheme && scheme.type === 'scholarship' && scheme.active === true &&
    scheme.officialUrl === proposal.expectedUrl &&
    Object.entries(proposal.before).every(([k, value]) => (scheme[k] ?? null) === value);
}
function parsePublishedDate(value) {
  if (validDate(value)) return value;
  const m = /^(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})$/i.exec(String(value).trim());
  if (!m) return null;
  const month = 'january february march april may june july august september october november december'.split(' ').indexOf(m[2].toLowerCase()) + 1;
  const date = m[3] + '-' + String(month).padStart(2, '0') + '-' + m[1].padStart(2, '0');
  return validDate(date) ? date : null;
}
module.exports = { FIELDS, norm, httpsUrl, validatePatch, makeProposal, matchesBefore, parsePublishedDate };
