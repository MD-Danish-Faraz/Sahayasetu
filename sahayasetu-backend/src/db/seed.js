// Seeds the database with: an admin account (set YOUR OWN ADMIN_SEED_* in .env first!), the education
// scholarships (src/data/schemes.seed.json) and the government schemes (src/data/govt.*.json).
// Safe to re-run: existing records (and admin edits) are kept unless SEED_FORCE=true, which refreshes
// the curated government records from the files.
require('dotenv').config();
const fs = require('fs'), path = require('path'), bcrypt = require('bcryptjs'), db = require('./index');
const dir = path.join(__dirname, '..', 'data');
function normaliseScholarship(s) {
  const wasPrivate = s.type === 'scholarship'; let level = 'Private';
  if (!wasPrivate) level = Array.isArray(s.states) && s.states.length === 1 ? (s.states[0] === 'Karnataka' ? 'Karnataka' : 'Other State') : 'Central';
  return { ...s, type: 'scholarship', level, theme: 'Education & Scholarships', audiences: s.audiences || ['Students'], verified: false,
    sourceNote: s.sourceNote || 'Compiled from the National Scholarship Portal / provider website — confirm amounts, income limits and dates on the official link' };
}
function loadAll() {
  const out = JSON.parse(fs.readFileSync(path.join(dir, 'schemes.seed.json'), 'utf8')).map(normaliseScholarship);
  fs.readdirSync(dir).filter(f => /^govt\..*\.json$/.test(f)).sort().forEach(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).forEach(s => out.push({ active: true, popular: false, states: null, ...s })));
  return out;
}
(async () => {
  await db.init();
  const email = process.env.ADMIN_SEED_EMAIL || 'admin@sahayasetu.demo';
  if (!(await db.getUserByEmail(email))) {
    await db.createUser({ name: process.env.ADMIN_SEED_NAME || 'SahayaSetu Admin', email, passwordHash: await bcrypt.hash(process.env.ADMIN_SEED_PASSWORD || 'Admin@123', 10), role: 'admin' });
    console.log(`✔ Created admin account: ${email}`);
  } else console.log(`• Admin account already exists: ${email}`);
  const force = process.env.SEED_FORCE === 'true'; let created = 0, updated = 0, kept = 0;
  for (const s of loadAll()) {
    const e = await db.getSchemeById(s.id);
    if (!e) { await db.createScheme(s); created++; continue; }
    if (force && s.id.startsWith('gov_')) { await db.updateScheme(s.id, { ...e, ...s }); updated++; continue; }
    if (!e.theme) { await db.updateScheme(s.id, { ...e, type: s.type, level: s.level, theme: s.theme, audiences: s.audiences, sourceNote: e.sourceNote || s.sourceNote, verified: e.verified || s.verified, examTags: (e.examTags && e.examTags.length) ? e.examTags : s.examTags }); updated++; continue; }
    kept++;
  }
  console.log(`✔ Schemes: ${created} created, ${updated} updated, ${kept} unchanged. Database now has ${await db.schemeCount()}.`);
  process.exit(0);
})().catch(e => { console.error('Seed failed:', e); process.exit(1); });
