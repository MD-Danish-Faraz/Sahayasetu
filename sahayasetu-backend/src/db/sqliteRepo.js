// SQLite repository (default). postgresRepo.js exposes the exact same async functions.
const path = require('path'), fs = require('fs'), Database = require('better-sqlite3'), { v4: uuid } = require('uuid');
const db = new Database(process.env.SQLITE_FILE || path.join(__dirname, '..', '..', 'data.sqlite'));
db.pragma('journal_mode = WAL'); db.pragma('foreign_keys = ON');

const now = () => new Date().toISOString(), B = v => (v ? 1 : 0), fb = v => !!v;
const J = v => (v === undefined || v === null ? null : JSON.stringify(v)), PJ = v => (v === undefined || v === null ? null : JSON.parse(v));

function ensureColumn(t, c, ddl) { if (!db.prepare(`PRAGMA table_info(${t})`).all().some(x => x.name === c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${ddl}`); }
function init() {
  db.exec(fs.readFileSync(path.join(__dirname, 'schema.sqlite.sql'), 'utf8'));
  // Upgrade databases created by older versions (new installs already have these columns).
  [['users', 'institution TEXT'], ['users', 'email_verified INTEGER NOT NULL DEFAULT 0'], ['users', 'totp_secret TEXT'], ['users', 'totp_enabled INTEGER NOT NULL DEFAULT 0'],
   ['users', 'referral_code TEXT'], ['users', 'referred_by_code TEXT'], ['users', 'whatsapp_number TEXT'], ['users', 'whatsapp_opt_in INTEGER NOT NULL DEFAULT 0'],
   ['student_profiles', 'institution TEXT'], ['student_profiles', 'occupation TEXT'], ['student_profiles', 'ration_card TEXT'], ['student_profiles', 'land_hectares REAL'],
   ['student_profiles', 'residence_area TEXT'], ['student_profiles', 'flags_json TEXT'],
   ['schemes', 'exam_tags_json TEXT'], ['schemes', 'level TEXT'], ['schemes', 'theme TEXT'], ['schemes', 'audiences_json TEXT'], ['schemes', 'occupations_json TEXT'],
   ['schemes', 'ration_cards_json TEXT'], ['schemes', 'residence_areas_json TEXT'], ['schemes', 'requires_land_ownership INTEGER NOT NULL DEFAULT 0'],
   ['schemes', 'max_land_hectares REAL'], ['schemes', 'excluded_flags_json TEXT'], ['schemes', 'criteria_incomplete INTEGER NOT NULL DEFAULT 0'],
   ['schemes', 'source_note TEXT'], ['schemes', 'verified INTEGER NOT NULL DEFAULT 0']].forEach(([t, d]) => ensureColumn(t, d.split(' ')[0], d));
}

// ---------- USERS ----------
function mapUser(r) {
  return { id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, role: r.role, institution: r.institution, emailVerified: fb(r.email_verified),
    totpSecret: r.totp_secret, totpEnabled: fb(r.totp_enabled), referralCode: r.referral_code, referredByCode: r.referred_by_code,
    whatsappNumber: r.whatsapp_number, whatsappOptIn: fb(r.whatsapp_opt_in), createdAt: r.created_at };
}
const genRef = () => 'REF-' + Math.random().toString(36).slice(2, 8).toUpperCase();
async function createUser({ name, email, passwordHash, role, institution, referredByCode }) {
  const id = uuid(), ts = now(); let code; do { code = genRef(); } while (db.prepare('SELECT 1 FROM users WHERE referral_code=?').get(code));
  db.prepare('INSERT INTO users (id,name,email,password_hash,role,institution,referral_code,referred_by_code,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(id, name, email.toLowerCase(), passwordHash, role || 'student', institution || null, code, referredByCode || null, ts, ts);
  return getUserById(id);
}
const one = (sql, ...p) => db.prepare(sql).get(...p);
const getUserByEmail = async e => { const r = one('SELECT * FROM users WHERE email=?', e.toLowerCase()); return r ? mapUser(r) : null; };
const getUserById = async id => { const r = one('SELECT * FROM users WHERE id=?', id); return r ? mapUser(r) : null; };
const getUserByReferralCode = async c => { const r = one('SELECT * FROM users WHERE referral_code=?', c); return r ? mapUser(r) : null; };
const countReferrals = async c => one('SELECT COUNT(*) AS c FROM users WHERE referred_by_code=?', c).c;
const updateUserPassword = async (id, h) => { db.prepare('UPDATE users SET password_hash=?,updated_at=? WHERE id=?').run(h, now(), id); };
async function updateUserProfileMeta(id, { institution, whatsappNumber, whatsappOptIn }) {
  db.prepare('UPDATE users SET institution=COALESCE(?,institution),whatsapp_number=COALESCE(?,whatsapp_number),whatsapp_opt_in=COALESCE(?,whatsapp_opt_in),updated_at=? WHERE id=?')
    .run(institution ?? null, whatsappNumber ?? null, whatsappOptIn == null ? null : B(whatsappOptIn), now(), id);
  return getUserById(id);
}
const setEmailVerified = async id => { db.prepare('UPDATE users SET email_verified=1,updated_at=? WHERE id=?').run(now(), id); };
const setTotpSecret = async (id, s) => { db.prepare('UPDATE users SET totp_secret=?,updated_at=? WHERE id=?').run(s, now(), id); };
const setTotpEnabled = async (id, e) => { db.prepare('UPDATE users SET totp_enabled=?,updated_at=? WHERE id=?').run(B(e), now(), id); };
const deleteUser = async id => { db.prepare('DELETE FROM users WHERE id=?').run(id); };

// ---------- TOKENS (email verification 'ver', password reset 'rst') ----------
async function createEmailVerificationToken(userId, purpose = 'ver') {
  const id = uuid(), token = purpose + uuid().replace(/-/g, ''), exp = new Date(Date.now() + 864e5).toISOString();
  db.prepare('INSERT INTO email_verification_tokens (id,user_id,token,expires_at,created_at) VALUES (?,?,?,?,?)').run(id, userId, token, exp, now());
  return { id, token, expiresAt: exp };
}
async function consumeEmailVerificationToken(token, purpose = 'ver') {
  if (!String(token).startsWith(purpose)) return null;
  const r = one('SELECT * FROM email_verification_tokens WHERE token=?', token);
  if (!r || r.used || new Date(r.expires_at) < new Date()) return null;
  db.prepare('UPDATE email_verification_tokens SET used=1 WHERE id=?').run(r.id); return { userId: r.user_id };
}

// ---------- PROFILES ----------
const PROFILE_COLS = [['age', 'age'], ['state', 'state'], ['district', 'district'], ['gender', 'gender'], ['category', 'category'], ['disabilityStatus', 'disability_status'],
  ['educationLevel', 'education_level'], ['course', 'course'], ['degree', 'degree'], ['branch', 'branch'], ['yearOfStudy', 'year_of_study'], ['collegeType', 'college_type'],
  ['percentage', 'percentage'], ['cgpa', 'cgpa'], ['annualIncome', 'annual_income'], ['incomeCertificateAvailable', 'income_certificate_available'], ['parentOccupation', 'parent_occupation'],
  ['hostelStatus', 'hostel_status'], ['employmentStatus', 'employment_status'], ['institution', 'institution'], ['occupation', 'occupation'], ['rationCard', 'ration_card'],
  ['landHectares', 'land_hectares'], ['residenceArea', 'residence_area']];
function mapProfile(r) {
  const p = { specialFlags: r.flags_json ? JSON.parse(r.flags_json) : {}, updatedAt: r.updated_at };
  PROFILE_COLS.forEach(([c, s]) => { p[c] = r[s]; }); return p;
}
const getProfileByUserId = async uid => { const r = one('SELECT * FROM student_profiles WHERE user_id=?', uid); return r ? mapProfile(r) : null; };
async function upsertProfile(userId, p) {
  const vals = {}; PROFILE_COLS.forEach(([c, s]) => { vals[s] = p[c] ?? null; }); vals.flags_json = p.specialFlags ? JSON.stringify(p.specialFlags) : null;
  const keys = Object.keys(vals), ts = now();
  if (one('SELECT id FROM student_profiles WHERE user_id=?', userId)) db.prepare(`UPDATE student_profiles SET ${keys.map(k => k + '=?').join(',')},updated_at=? WHERE user_id=?`).run(...keys.map(k => vals[k]), ts, userId);
  else db.prepare(`INSERT INTO student_profiles (id,user_id,${keys.join(',')},created_at,updated_at) VALUES (?,?,${keys.map(() => '?').join(',')},?,?)`).run(uuid(), userId, ...keys.map(k => vals[k]), ts, ts);
  return getProfileByUserId(userId);
}

// ---------- SCHEMES ----------
const S_SCALAR = [['name', 'name'], ['provider', 'provider'], ['type', 'type'], ['subtype', 'subtype'], ['fieldOfStudy', 'field_of_study'], ['description', 'description'], ['benefits', 'benefits'],
  ['amountLabel', 'amount_label'], ['amountValue', 'amount_value'], ['deadline', 'deadline'], ['officialUrl', 'official_url'], ['applicationProcess', 'application_process'], ['renewalInfo', 'renewal_info'],
  ['lastVerified', 'last_verified'], ['level', 'level'], ['theme', 'theme'], ['sourceNote', 'source_note'], ['minAge', 'min_age'], ['maxAge', 'max_age'], ['minPercentage', 'min_percentage'],
  ['minCGPA', 'min_cgpa'], ['maxIncome', 'max_income'], ['maxLandHectares', 'max_land_hectares']];
const S_BOOL = [['popular', 'is_popular'], ['active', 'active'], ['requiresIncomeCertificate', 'requires_income_certificate'], ['requiresLandOwnership', 'requires_land_ownership'], ['criteriaIncomplete', 'criteria_incomplete'], ['verified', 'verified']];
const S_JSON = [['states', 'states_json', null], ['courses', 'courses_json', null], ['categories', 'categories_json', null], ['genders', 'genders_json', null], ['educationLevels', 'education_levels_json', null],
  ['yearOfStudy', 'year_of_study_json', null], ['hostelStatus', 'hostel_status_json', null], ['employmentStatus', 'employment_status_json', null], ['collegeTypes', 'college_types_json', null],
  ['documents', 'documents_json', []], ['specialFlags', 'special_flags_json', null], ['specialConditions', 'special_conditions_json', []], ['examTags', 'exam_tags_json', []],
  ['audiences', 'audiences_json', []], ['occupations', 'occupations_json', null], ['rationCards', 'ration_cards_json', null], ['residenceAreas', 'residence_areas_json', null], ['excludedFlags', 'excluded_flags_json', null]];
function mapScheme(r) {
  const s = { id: r.id, createdAt: r.created_at, updatedAt: r.updated_at };
  S_SCALAR.forEach(([c, d]) => { s[c] = r[d]; }); S_BOOL.forEach(([c, d]) => { s[c] = fb(r[d]); });
  S_JSON.forEach(([c, d, def]) => { const v = PJ(r[d]); s[c] = v === null ? def : v; });
  s.disabilityRequired = r.disability_required == null ? null : fb(r.disability_required); return s;
}
function schemeVals(s) {
  const v = {}; S_SCALAR.forEach(([c, d]) => { v[d] = s[c] ?? (c === 'amountValue' ? 0 : null); });
  S_BOOL.forEach(([c, d]) => { v[d] = B(c === 'active' ? s[c] !== false : s[c]); });
  S_JSON.forEach(([c, d, def]) => { v[d] = J(s[c] ?? def); }); v.disability_required = s.disabilityRequired == null ? null : B(s.disabilityRequired); return v;
}
const listSchemes = async ({ activeOnly } = {}) => db.prepare(`SELECT * FROM schemes ${activeOnly ? 'WHERE active=1' : ''} ORDER BY name`).all().map(mapScheme);
const getSchemeById = async id => { const r = one('SELECT * FROM schemes WHERE id=?', id); return r ? mapScheme(r) : null; };
async function createScheme(s) {
  const id = s.id || uuid(), v = schemeVals(s), k = Object.keys(v), ts = now();
  db.prepare(`INSERT INTO schemes (id,${k.join(',')},created_at,updated_at) VALUES (?,${k.map(() => '?').join(',')},?,?)`).run(id, ...k.map(x => v[x]), ts, ts);
  return getSchemeById(id);
}
async function updateScheme(id, s) { const v = schemeVals(s), k = Object.keys(v); db.prepare(`UPDATE schemes SET ${k.map(x => x + '=?').join(',')},updated_at=? WHERE id=?`).run(...k.map(x => v[x]), now(), id); return getSchemeById(id); }
const setSchemeActive = async (id, a) => { db.prepare('UPDATE schemes SET active=?,updated_at=? WHERE id=?').run(B(a), now(), id); return getSchemeById(id); };
const deleteScheme = async id => { db.prepare('DELETE FROM schemes WHERE id=?').run(id); };
const schemeCount = async () => one('SELECT COUNT(*) AS c FROM schemes').c;
async function bulkUpsertSchemes(list) { let created = 0, updated = 0; for (const s of list) { const id = s.id || uuid(); if (one('SELECT id FROM schemes WHERE id=?', id)) { await updateScheme(id, s); updated++; } else { await createScheme({ ...s, id }); created++; } } return { created, updated }; }
async function listStaleSchemes(days) { const cut = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10); return db.prepare('SELECT * FROM schemes WHERE active=1 AND (verified=0 OR last_verified IS NULL OR last_verified < ?) ORDER BY last_verified ASC').all(cut).map(mapScheme); }

// ---------- SCHOLARSHIP SOURCE UPDATES ----------
const { FIELDS, validatePatch, matchesBefore } = require('../automation/changes');
const mapUpdate = r => ({ id: r.id, schemeId: r.scheme_id, name: r.name,
  expectedUrl: r.expected_url, sourceUrl: r.source_url, evidence: r.evidence,
  before: PJ(r.before_values), after: PJ(r.after_values), status: r.status,
  checkedAt: r.checked_at, decidedAt: r.decided_at, decidedBy: r.decided_by });
async function storeScholarshipUpdate(p) {
  validatePatch(p.after);
  return db.prepare('INSERT INTO scholarship_updates (id,scheme_id,expected_url,source_url,evidence,before_values,after_values) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING')
    .run(p.id,p.schemeId,p.expectedUrl,p.sourceUrl,p.evidence,J(p.before),J(p.after)).changes === 1;
}
const listScholarshipUpdates = async () => db.prepare(
  "SELECT u.*, s.name FROM scholarship_updates u JOIN schemes s ON s.id=u.scheme_id ORDER BY CASE WHEN u.status='pending' THEN 0 ELSE 1 END, u.checked_at DESC LIMIT 200").all().map(mapUpdate);
async function decideScholarshipUpdate(id, action, actor) {
  if (!['approve','reject'].includes(action)) throw new Error('Invalid decision');
  return db.transaction(() => {
    const row = one('SELECT * FROM scholarship_updates WHERE id=?', id);
    if (!row) return 'missing';
    if (row.status !== 'pending') return row.status;
    const p = mapUpdate(row);
    let state = 'rejected';
    if (action === 'approve') {
      validatePatch(p.after);
      const scheme = one('SELECT * FROM schemes WHERE id=?', p.schemeId);
      if (!matchesBefore(scheme && mapScheme(scheme), p)) state = 'conflict';
      else {
        const keys = Object.keys(p.after);
        db.prepare('UPDATE schemes SET ' + keys.map(k => FIELDS[k] + '=?').join(',') + ', updated_at=? WHERE id=?')
          .run(...keys.map(k => p.after[k]), now(), p.schemeId);
        state = 'applied';
      }
    }
    db.prepare('UPDATE scholarship_updates SET status=?,decided_at=?,decided_by=? WHERE id=?').run(state,now(),actor.name,id);
    db.prepare('INSERT INTO audit_log (id,actor_id,actor_name,action,target_type,target_id,details,created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(uuid(),actor.id || null,actor.name,'scholarship.sync.' + state,'scheme',p.schemeId,J({ before: p.before, after: p.after, sourceUrl: p.sourceUrl, proposalId: id }),now());
    return state;
  }).immediate();
}

// ---------- SAVED ----------
const mapSaved = r => ({ id: r.id, userId: r.user_id, schemeId: r.scheme_id, savedAt: r.saved_at });
const listSavedByUser = async uid => db.prepare('SELECT * FROM saved_schemes WHERE user_id=?').all(uid).map(mapSaved);
async function saveScheme(uid, sid) { const e = one('SELECT * FROM saved_schemes WHERE user_id=? AND scheme_id=?', uid, sid); if (e) return mapSaved(e); const id = uuid(), ts = now(); db.prepare('INSERT INTO saved_schemes (id,user_id,scheme_id,saved_at) VALUES (?,?,?,?)').run(id, uid, sid, ts); return { id, userId: uid, schemeId: sid, savedAt: ts }; }
const unsaveScheme = async (uid, sid) => { db.prepare('DELETE FROM saved_schemes WHERE user_id=? AND scheme_id=?').run(uid, sid); };

// ---------- APPLICATIONS ----------
const mapApp = r => ({ id: r.id, referenceId: r.reference_id, userId: r.user_id, schemeId: r.scheme_id, status: r.status, notes: r.notes, createdAt: r.created_at, updatedAt: r.updated_at });
const listApplicationsByUser = async uid => db.prepare('SELECT * FROM applications WHERE user_id=? ORDER BY created_at DESC').all(uid).map(mapApp);
const getApplicationById = async id => { const r = one('SELECT * FROM applications WHERE id=?', id); return r ? mapApp(r) : null; };
const getApplicationByUserScheme = async (u, s) => { const r = one('SELECT * FROM applications WHERE user_id=? AND scheme_id=?', u, s); return r ? mapApp(r) : null; };
const findApplicationByReference = async ref => { const r = one('SELECT * FROM applications WHERE reference_id=?', ref); return r ? mapApp(r) : null; };
function addHistory(aid, status, note, role) { db.prepare('INSERT INTO application_status_history (id,application_id,status,note,changed_by_role,created_at) VALUES (?,?,?,?,?,?)').run(uuid(), aid, status, note || null, role || 'student', now()); }
async function createApplication({ userId, schemeId, status, notes, referenceId }) {
  const id = uuid(), ts = now(); db.prepare('INSERT INTO applications (id,reference_id,user_id,scheme_id,status,notes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').run(id, referenceId, userId, schemeId, status, notes || null, ts, ts);
  addHistory(id, status, notes, 'student'); return getApplicationById(id);
}
async function updateApplicationStatus(id, status, note, role) { db.prepare('UPDATE applications SET status=?,notes=?,updated_at=? WHERE id=?').run(status, note ?? null, now(), id); addHistory(id, status, note, role); return getApplicationById(id); }
const getApplicationHistory = async aid => db.prepare('SELECT * FROM application_status_history WHERE application_id=? ORDER BY created_at ASC').all(aid).map(r => ({ id: r.id, status: r.status, note: r.note, changedByRole: r.changed_by_role, createdAt: r.created_at }));
const deleteApplication = async id => { db.prepare('DELETE FROM applications WHERE id=?').run(id); };
async function listApplicationsForAdmin(inst) {
  const base = 'SELECT a.*, u.name AS student_name, u.email AS student_email FROM applications a JOIN users u ON u.id=a.user_id';
  const rows = inst ? db.prepare(base + ' LEFT JOIN student_profiles p ON p.user_id=u.id WHERE p.institution=? OR u.institution=? ORDER BY a.created_at DESC').all(inst, inst) : db.prepare(base + ' ORDER BY a.created_at DESC').all();
  return rows.map(r => ({ ...mapApp(r), studentName: r.student_name, studentEmail: r.student_email }));
}

// ---------- DOCUMENTS ----------
const mapDoc = r => ({ id: r.id, userId: r.user_id, applicationId: r.application_id, schemeId: r.scheme_id, docName: r.doc_name, status: r.status, fileUrl: r.file_url, storageKey: r.storage_key,
  originalFilename: r.original_filename, mimeType: r.mime_type, fileSizeBytes: r.file_size_bytes, verified: fb(r.verified), rejected: fb(r.rejected), rejectionReason: r.rejection_reason,
  verifiedByUserId: r.verified_by_user_id, verifiedAt: r.verified_at, createdAt: r.created_at, updatedAt: r.updated_at });
const listDocumentsByUserScheme = async (u, s) => db.prepare('SELECT * FROM documents WHERE user_id=? AND scheme_id=?').all(u, s).map(mapDoc);
const listDocumentsByUser = async u => db.prepare('SELECT * FROM documents WHERE user_id=?').all(u).map(mapDoc);
const getDocument = async (u, s, n) => { const r = one('SELECT * FROM documents WHERE user_id=? AND scheme_id=? AND doc_name=?', u, s, n); return r ? mapDoc(r) : null; };
const getDocumentById = async id => { const r = one('SELECT * FROM documents WHERE id=?', id); return r ? mapDoc(r) : null; };
async function upsertDocumentStatus({ userId, applicationId, schemeId, docName, status }) {
  const e = await getDocument(userId, schemeId, docName), ts = now();
  if (e) { db.prepare('UPDATE documents SET status=?,application_id=COALESCE(?,application_id),rejected=0,rejection_reason=NULL,updated_at=? WHERE id=?').run(status, applicationId || null, ts, e.id); return getDocumentById(e.id); }
  const id = uuid(); db.prepare('INSERT INTO documents (id,user_id,application_id,scheme_id,doc_name,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').run(id, userId, applicationId || null, schemeId, docName, status, ts, ts); return getDocumentById(id);
}
async function attachFileToDocument({ userId, schemeId, docName, applicationId, fileUrl, storageKey, originalFilename, mimeType, fileSizeBytes }) {
  const e = await getDocument(userId, schemeId, docName), ts = now();
  if (e) { db.prepare("UPDATE documents SET status='Uploaded',file_url=?,storage_key=?,original_filename=?,mime_type=?,file_size_bytes=?,application_id=COALESCE(?,application_id),verified=0,rejected=0,rejection_reason=NULL,updated_at=? WHERE id=?").run(fileUrl, storageKey, originalFilename, mimeType, fileSizeBytes, applicationId || null, ts, e.id); return getDocumentById(e.id); }
  const id = uuid(); db.prepare("INSERT INTO documents (id,user_id,application_id,scheme_id,doc_name,status,file_url,storage_key,original_filename,mime_type,file_size_bytes,created_at,updated_at) VALUES (?,?,?,?,?,'Uploaded',?,?,?,?,?,?,?)").run(id, userId, applicationId || null, schemeId, docName, fileUrl, storageKey, originalFilename, mimeType, fileSizeBytes, ts, ts); return getDocumentById(id);
}
const setDocumentVerified = async ({ documentId, verifiedByUserId }) => { db.prepare('UPDATE documents SET verified=1,rejected=0,rejection_reason=NULL,verified_by_user_id=?,verified_at=?,updated_at=? WHERE id=?').run(verifiedByUserId, now(), now(), documentId); return getDocumentById(documentId); };
const setDocumentRejected = async ({ documentId, verifiedByUserId, reason }) => { db.prepare('UPDATE documents SET verified=0,rejected=1,rejection_reason=?,verified_by_user_id=?,verified_at=?,updated_at=? WHERE id=?').run(reason, verifiedByUserId, now(), now(), documentId); return getDocumentById(documentId); };

// ---------- NOTIFICATIONS / FEEDBACK / AUDIT / TESTIMONIALS ----------
async function createNotification({ userId, type, message }) { const id = uuid(); db.prepare('INSERT INTO notifications (id,user_id,type,message,created_at) VALUES (?,?,?,?,?)').run(id, userId, type, message, now()); return { id, userId, type, message, read: false, createdAt: now() }; }
const listNotifications = async (uid, { unreadOnly } = {}) => db.prepare(`SELECT * FROM notifications WHERE user_id=? ${unreadOnly ? 'AND read=0' : ''} ORDER BY created_at DESC LIMIT 50`).all(uid).map(r => ({ id: r.id, type: r.type, message: r.message, read: fb(r.read), createdAt: r.created_at }));
const markNotificationRead = async id => { db.prepare('UPDATE notifications SET read=1 WHERE id=?').run(id); };
const createFeedback = async ({ userId, message }) => { const id = uuid(); db.prepare('INSERT INTO feedback (id,user_id,message,created_at) VALUES (?,?,?,?)').run(id, userId || null, message, now()); return { id }; };
const addAuditLog = async ({ actorId, actorName, action, targetType, targetId, details }) => { db.prepare('INSERT INTO audit_log (id,actor_id,actor_name,action,target_type,target_id,details,created_at) VALUES (?,?,?,?,?,?,?,?)').run(uuid(), actorId || null, actorName || null, action, targetType || null, targetId || null, details ? JSON.stringify(details) : null, now()); };
const listAuditLog = async ({ limit } = {}) => db.prepare('SELECT * FROM audit_log ORDER BY created_at DESC LIMIT ?').all(limit || 200).map(r => ({ id: r.id, actorId: r.actor_id, actorName: r.actor_name, action: r.action, targetType: r.target_type, targetId: r.target_id, details: r.details ? JSON.parse(r.details) : null, createdAt: r.created_at }));
const mapT = r => ({ id: r.id, name: r.name, schemeId: r.scheme_id, quote: r.quote, approved: fb(r.approved), createdAt: r.created_at });
const listTestimonials = async ({ approvedOnly } = {}) => db.prepare(`SELECT * FROM testimonials ${approvedOnly ? 'WHERE approved=1' : ''} ORDER BY created_at DESC`).all().map(mapT);
const createTestimonial = async ({ name, schemeId, quote }) => { const id = uuid(); db.prepare('INSERT INTO testimonials (id,name,scheme_id,quote,created_at) VALUES (?,?,?,?,?)').run(id, name, schemeId || null, quote, now()); return { id }; };
const setTestimonialApproved = async (id, a) => { db.prepare('UPDATE testimonials SET approved=? WHERE id=?').run(B(a), id); };
const deleteTestimonial = async id => { db.prepare('DELETE FROM testimonials WHERE id=?').run(id); };

// ---------- ANALYTICS / DIGEST ----------
async function getAnalytics() {
  const c = sql => one(sql).c;
  return {
    totals: { students: c("SELECT COUNT(*) c FROM users WHERE role='student'"), schemes: c('SELECT COUNT(*) c FROM schemes WHERE active=1'), applications: c('SELECT COUNT(*) c FROM applications'),
      documentsUploaded: c('SELECT COUNT(*) c FROM documents WHERE storage_key IS NOT NULL'), documentsVerified: c('SELECT COUNT(*) c FROM documents WHERE verified=1') },
    byStatus: db.prepare('SELECT status, COUNT(*) c FROM applications GROUP BY status').all(),
    perScheme: db.prepare(`SELECT s.id, s.name,
      (SELECT COUNT(*) FROM saved_schemes x WHERE x.scheme_id=s.id) AS saves,
      (SELECT COUNT(*) FROM applications a WHERE a.scheme_id=s.id) AS applications,
      (SELECT COUNT(*) FROM applications a WHERE a.scheme_id=s.id AND a.status IN ('Submitted','Under Review','Selected')) AS submitted
      FROM schemes s ORDER BY saves DESC, applications DESC LIMIT 15`).all(),
  };
}
const listStudentsWithProfiles = async () => db.prepare("SELECT * FROM users WHERE role='student'").all().map(mapUser).map(u => { const r = one('SELECT * FROM student_profiles WHERE user_id=?', u.id); return { user: u, profile: r ? mapProfile(r) : null }; });

module.exports = { init, createUser, getUserByEmail, getUserById, getUserByReferralCode, countReferrals, updateUserPassword, updateUserProfileMeta, setEmailVerified, setTotpSecret, setTotpEnabled, deleteUser,
  createEmailVerificationToken, consumeEmailVerificationToken, getProfileByUserId, upsertProfile,
  listSchemes, getSchemeById, createScheme, updateScheme, setSchemeActive, deleteScheme, schemeCount, bulkUpsertSchemes, listStaleSchemes,
  storeScholarshipUpdate, listScholarshipUpdates, decideScholarshipUpdate,
  listSavedByUser, saveScheme, unsaveScheme, listApplicationsByUser, listApplicationsForAdmin, getApplicationById, getApplicationByUserScheme, findApplicationByReference,
  createApplication, updateApplicationStatus, getApplicationHistory, deleteApplication,
  listDocumentsByUserScheme, listDocumentsByUser, getDocument, getDocumentById, upsertDocumentStatus, attachFileToDocument, setDocumentVerified, setDocumentRejected,
  createNotification, listNotifications, markNotificationRead, createFeedback, addAuditLog, listAuditLog,
  listTestimonials, createTestimonial, setTestimonialApproved, deleteTestimonial, getAnalytics, listStudentsWithProfiles };
