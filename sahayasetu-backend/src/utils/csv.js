function parseCsv(text) {
  const rows = []; let row = [], field = '', inQ = false; text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) { if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') inQ = false; else field += c; }
    else if (c === '"') inQ = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); field = ''; if (row.some(x => x.trim() !== '')) rows.push(row); row = []; }
    else field += c;
  }
  row.push(field); if (row.some(x => x.trim() !== '')) rows.push(row);
  if (!rows.length) return [];
  const header = rows[0].map(h => h.trim());
  return rows.slice(1).map(r => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()])));
}
const list = v => (v && v.trim() ? v.split(';').map(x => x.trim()).filter(Boolean) : null);
const num = v => (v !== undefined && v !== '' && !isNaN(Number(v)) ? Number(v) : null);
const bool = v => /^(true|yes|1|y)$/i.test(String(v || '').trim());
function rowToScheme(r) {
  const errors = [];
  if (!r.name) errors.push('name is required');
  if (!r.provider) errors.push('provider is required');
  if (!['scholarship', 'government'].includes((r.type || '').toLowerCase())) errors.push('type must be "scholarship" or "government"');
  if (!r.officialUrl || !/^https?:\/\//i.test(r.officialUrl)) errors.push('officialUrl must start with http(s)://');
  if (r.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(r.deadline)) errors.push('deadline must be YYYY-MM-DD');
  if (errors.length) return { error: errors.join('; ') };
  return { scheme: {
    id: r.id || undefined, name: r.name, provider: r.provider, type: r.type.toLowerCase(), subtype: r.subtype || null,
    fieldOfStudy: r.fieldOfStudy || null, description: r.description || r.name, benefits: r.benefits || '',
    amountLabel: r.amountLabel || 'See official website', amountValue: num(r.amountValue) || 0, deadline: r.deadline || null, officialUrl: r.officialUrl,
    states: list(r.states), courses: list(r.courses), educationLevels: list(r.educationLevels), categories: list(r.categories), genders: list(r.genders), examTags: list(r.examTags) || [],
    minPercentage: num(r.minPercentage), minCGPA: num(r.minCGPA), maxIncome: num(r.maxIncome), minAge: num(r.minAge), maxAge: num(r.maxAge),
    requiresIncomeCertificate: bool(r.requiresIncomeCertificate), disabilityRequired: bool(r.disabilityRequired) || null,
    documents: list(r.documents) || [], applicationProcess: r.applicationProcess || '', renewalInfo: r.renewalInfo || '',
    lastVerified: r.lastVerified || new Date().toISOString().slice(0, 10), popular: bool(r.popular), active: r.active === '' || r.active === undefined ? true : bool(r.active),
    specialConditions: [], level: r.level || null, theme: r.theme || null, audiences: list(r.audiences) || [],
    occupations: list(r.occupations), rationCards: list(r.rationCards), residenceAreas: list(r.residenceAreas),
    requiresLandOwnership: bool(r.requiresLandOwnership), criteriaIncomplete: bool(r.criteriaIncomplete), sourceNote: r.sourceNote || null, verified: bool(r.verified),
  } };
}
module.exports = { parseCsv, rowToScheme };
