// Date-only application deadlines are inclusive in India, regardless of server time zone.
function indiaDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now);
  const get = type => parts.find(p => p.type === type).value;
  return get('year') + '-' + get('month') + '-' + get('day');
}
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function daysUntil(value, now = new Date()) {
  if (!validDate(value)) return null;
  return (Date.parse(value + 'T00:00:00Z') - Date.parse(indiaDate(now) + 'T00:00:00Z')) / 86400000;
}
// This describes the stored deadline, not a provider's real-time portal status.
function availability(scheme, now = new Date()) {
  const d = daysUntil(scheme.deadline, now);
  return d === null ? 'unknown' : d < 0 ? 'closed' : 'open';
}
module.exports = { indiaDate, validDate, daysUntil, availability };
