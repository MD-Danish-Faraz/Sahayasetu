// Scholarship application status from the public, developer-authorized
// ScholarKhoj API. This is an independent source, not full eligibility
// verification. No student data or database credentials are sent to the API.
const { fetchText } = require('../automation/sources');
const { httpsUrl, norm } = require('../automation/changes');
const { validDate, daysUntil, availability } = require('../utils/availability');
const mappings = require('../data/live-scholarship-mappings.json');
const API = 'https://scholarkhoj.com/api/v1/scholarships';
const TTL = 60 * 60 * 1000;
const RETRY = 10 * 60 * 1000;
const MAX_SOURCE_AGE_DAYS = 14;

async function fetchFeed({ fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const records = [], seen = new Set(), cursors = new Set();
  const started = Date.now();
  let cursor = null;
  for (let i = 0; i < 10; i++) {
    const url = new URL(API);
    url.searchParams.set('status', 'all');
    url.searchParams.set('limit', '50');
    if (cursor) url.searchParams.set('cursor', cursor);
    const remaining = timeoutMs - (Date.now() - started);
    if (remaining <= 0) throw new Error('Scholarship feed timed out');
    const page = JSON.parse(await fetchText(url.href, { fetchImpl, timeoutMs: remaining }));
    if (!Array.isArray(page.data) || page.data.length > 50 || !Object.hasOwn(page, 'next_cursor'))
      throw new Error('Unexpected scholarship feed response');
    for (const item of page.data) {
      if (!item || typeof item.id !== 'string' || !item.id || seen.has(item.id) || typeof item.title !== 'string')
        throw new Error('Invalid scholarship feed record');
      seen.add(item.id); records.push(item);
    }
    if (page.next_cursor === null) return records;
    if (typeof page.next_cursor !== 'string' || !page.next_cursor || page.next_cursor.length > 500 || cursors.has(page.next_cursor))
      throw new Error('Invalid scholarship feed cursor');
    cursor = page.next_cursor; cursors.add(cursor);
  }
  throw new Error('Scholarship feed pagination limit reached');
}

function normalizeUrl(value) {
  try { return httpsUrl(value); } catch (_) { return null; }
}
function verifiedDate(value) {
  if (typeof value !== 'string') return null;
  if (validDate(value)) return value;
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value) || !Number.isFinite(Date.parse(value))) return null;
  return validDate(value.slice(0,10)) ? value.slice(0,10) : null;
}
function sourceRecord(item, now) {
  if (!item || item.type !== 'scholarship' || !['upcoming','open','closing-soon','closed','archived'].includes(item.status)) return null;
  const checked = verifiedDate(item.last_verified);
  const age = daysUntil(checked, now);
  if (age === null || age > 0 || age < -MAX_SOURCE_AGE_DAYS) return null;
  if (item.deadline !== null && !validDate(item.deadline)) return null;
  const officialUrl = normalizeUrl(item.official_url);
  if (!officialUrl) return null;
  const days = daysUntil(item.deadline, now);
  // Do not show an old "open" status beyond a published closing date.
  const status = item.status === 'archived' ? 'closed' :
    item.status === 'upcoming' ? 'upcoming' :
    item.status === 'closed' || (days !== null && days < 0) ? 'closed' : 'open';
  return { source: 'ScholarKhoj', status, deadline: item.deadline, checked, officialUrl };
}
function attachSourceData(schemes, records, now = new Date(), configured = mappings) {
  const byId = new Map(records.map(x => [x.id, x]));
  const mappedIds = new Set(configured.map(x=>x.externalId));
  const uniqueName = name => records.filter(x => norm(x.title) === norm(name));
  return schemes.map(s => {
    if (s.type !== 'scholarship' || !s.active) return s;
    const mapping = configured.find(m => m.schemeId === s.id);
    let match = null;
    if (mapping) {
      const item = byId.get(mapping.externalId);
      const url = normalizeUrl(item?.official_url);
      if (item && norm(s.name) === norm(mapping.localName) && s.officialUrl === mapping.expectedUrl &&
          norm(item.title) === norm(mapping.expectedName) && url && mapping.officialHosts.includes(new URL(url).hostname)) match = item;
    } else {
      // No fuzzy name matching or portal-only matching. Both exact title and
      // exact normalized official URL must match uniquely on both lists.
      const candidates = uniqueName(s.name);
      const localUrl = normalizeUrl(s.officialUrl);
      if (candidates.length === 1 && !mappedIds.has(candidates[0].id) && localUrl &&
          normalizeUrl(candidates[0].official_url) === localUrl &&
          schemes.filter(x => x.type === 'scholarship' && norm(x.name) === norm(s.name) && normalizeUrl(x.officialUrl) === localUrl).length === 1)
        match = candidates[0];
    }
    const data = sourceRecord(match, now);
    return data ? { ...s, liveScholarship: data } : s;
  });
}
function displayAvailability(s, now = new Date()) {
  if (s.liveScholarship) return s.liveScholarship.status;
  const age = daysUntil(s.lastVerified, now);
  if (s.type === 'scholarship' && (!s.verified || age === null || age > 0 || age < -90)) return 'unknown';
  return availability(s, now);
}
function displayDeadline(s) { return s.liveScholarship ? s.liveScholarship.deadline : s.deadline; }

// Refresh once per hour when the website is being used; requests share the
// same fetch. An outage never overwrites a record or presents stale API data.
function createFeedCache(load = fetchFeed, clock = Date.now) {
  let records = [], next = 0, pending;
  return async function getFeed() {
    if (pending) return pending;
    if (clock() < next) return records;
    pending = (async () => {
      try { records = await load(); next = clock() + TTL; }
      catch (_) { records = []; next = clock() + RETRY; }
      return records;
    })();
    try { return await pending; }
    finally { pending = undefined; }
  };
}
const getFeed = createFeedCache();
async function enrichSchemes(schemes) {
  if (!schemes.some(s => s.type === 'scholarship' && s.active)) return schemes;
  return attachSourceData(schemes, await getFeed());
}
module.exports = { fetchFeed, attachSourceData, createFeedCache, enrichSchemes, displayAvailability, displayDeadline };
