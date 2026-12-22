// PostgreSQL repository (production). Same async functions as sqliteRepo.js.
const fs = require('fs'), path = require('path'), { Pool, types } = require('pg'), { v4: uuid } = require('uuid');
types.setTypeParser(1082, v => v); // keep DATE columns as 'YYYY-MM-DD' strings
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSL === 'false' ? false : { rejectUnauthorized: process.env.PGSSL_VERIFY === 'true' } });
const q = (t, p) => pool.query(t, p), one = async (t, p) => (await q(t, p)).rows[0], all = async (t, p) => (await q(t, p)).rows;
const J = v => (v === undefined || v === null ? null : JSON.stringify(v));
const init = async () => { await q(fs.readFileSync(path.join(__dirname, 'schema.postgres.sql'), 'utf8')); };

// ---------- USERS ----------
const mapUser = r => ({ id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, role: r.role, institution: r.institution, emailVerified: r.email_verified,
  totpSecret: r.totp_secret, totpEnabled: r.totp_enabled, referralCode: r.referral_code, referredByCode: r.referred_by_code, whatsappNumber: r.whatsapp_number, whatsappOptIn: r.whatsapp_opt_in, createdAt: r.created_at });
const genRef = () => 'REF-' + Math.random().toString(36).slice(2, 8).toUpperCase();
async function createUser({ name, email, passwordHash, role, institution, referredByCode }) {
  const id = uuid(); let code; do { code = genRef(); } while (await one('SELECT 1 FROM users WHERE referral_code=$1', [code]));
  await q('INSERT INTO users (id,name,email,password_hash,role,institution,referral_code,referred_by_code) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [id, name, email.toLowerCase(), passwordHash, role || 'student', institution || null, code, referredByCode || null]);
  return getUserById(id);
}
const getUserByEmail = async e => { const r = await one('SELECT * FROM users WHERE email=$1', [e.toLowerCase()]); return r ? mapUser(r) : null; };
const getUserById = async id => { const r = await one('SELECT * FROM users WHERE id=$1', [id]); return r ? mapUser(r) : null; };
const getUserByReferralCode = async c => { const r = await one('SELECT * FROM users WHERE referral_code=$1', [c]); return r ? mapUser(r) : null; };
const countReferrals = async c => Number((await one('SELECT COUNT(*) AS c FROM users WHERE referred_by_code=$1', [c])).c);
const updateUserPassword = async (id, h) => { await q('UPDATE users SET password_hash=$1,updated_at=now() WHERE id=$2', [h, id]); };
async function updateUserProfileMeta(id, { institution, whatsappNumber, whatsappOptIn }) {
  await q('UPDATE users SET institution=COALESCE($1,institution),whatsapp_number=COALESCE($2,whatsapp_number),whatsapp_opt_in=COALESCE($3,whatsapp_opt_in),updated_at=now() WHERE id=$4', [institution ?? null, whatsappNumber ?? null, whatsappOptIn == null ? null : !!whatsappOptIn, id]);
  return getUserById(id);
}
const setEmailVerified = async id => { await q('UPDATE users SET email_verified=true,updated_at=now() WHERE id=$1', [id]); };
const setTotpSecret = async (id, s) => { await q('UPDATE users SET totp_secret=$1,updated_at=now() WHERE id=$2', [s, id]); };
const setTotpEnabled = async (id, e) => { await q('UPDATE users SET totp_enabled=$1,updated_at=now() WHERE id=$2', [!!e, id]); };
const deleteUser = async id => { await q('DELETE FROM users WHERE id=$1', [id]); };
async function createEmailVerificationToken(userId, purpose = 'ver') {
  const id = uuid(), token = purpose + uuid().replace(/-/g, ''), exp = new Date(Date.now() + 864e5).toISOString();
  await q('INSERT INTO email_verification_tokens (id,user_id,token,expires_at) VALUES ($1,$2,$3,$4)', [id, userId, token, exp]); return { id, token, expiresAt: exp };
}
async function consumeEmailVerificationToken(token, purpose = 'ver') {
  if (!String(token).startsWith(purpose)) return null;
  const r = await one('SELECT * FROM email_verification_tokens WHERE token=$1', [token]);
  if (!r || r.used || new Date(r.expires_at) < new Date()) return null;
  await q('UPDATE email_verification_tokens SET used=true WHERE id=$1', [r.id]); return { userId: r.user_id };
}

// ---------- PROFILES ----------
const PROFILE_COLS = [['age', 'age'], ['state', 'state'], ['district', 'district'], ['gender', 'gender'], ['category', 'category'], ['disabilityStatus', 'disability_status'],
  ['educationLevel', 'education_level'], ['course', 'course'], ['degree', 'degree'], ['branch', 'branch'], ['yearOfStudy', 'year_of_study'], ['collegeType', 'college_type'],
  ['percentage', 'percentage'], ['cgpa', 'cgpa'], ['annualIncome', 'annual_income'], ['incomeCertificateAvailable', 'income_certificate_available'], ['parentOccupation', 'parent_occupation'],
  ['hostelStatus', 'hostel_status'], ['employmentStatus', 'employment_status'], ['institution', 'institution'], ['occupation', 'occupation'], ['rationCard', 'ration_card'],
  ['landHectares', 'land_hectares'], ['residenceArea', 'residence_area']];
const mapProfile = r => { const p = { specialFlags: r.flags_json || {}, updatedAt: r.updated_at }; PROFILE_COLS.forEach(([c, s]) => { p[c] = r[s]; }); return p; };
const getProfileByUserId = async uid => { const r = await one('SELECT * FROM student_profiles WHERE user_id=$1', [uid]); return r ? mapProfile(r) : null; };
async function upsertProfile(userId, p) {
  const keys = [...PROFILE_COLS.map(c => c[1]), 'flags_json'], vals = [...PROFILE_COLS.map(([c]) => p[c] ?? null), p.specialFlags ? JSON.stringify(p.specialFlags) : null];
  if (await one('SELECT id FROM student_profiles WHERE user_id=$1', [userId])) await q(`UPDATE student_profiles SET ${keys.map((k, i) => `${k}=$${i + 1}`).join(',')},updated_at=now() WHERE user_id=$${keys.length + 1}`, [...vals, userId]);
  else await q(`INSERT INTO student_profiles (id,user_id,${keys.join(',')}) VALUES ($1,$2,${keys.map((_, i) => '$' + (i + 3)).join(',')})`, [uuid(), userId, ...vals]);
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
  S_SCALAR.forEach(([c, d]) => { s[c] = r[d]; }); S_BOOL.forEach(([c, d]) => { s[c] = !!r[d]; }); S_JSON.forEach(([c, d, def]) => { s[c] = r[d] ?? def; });
  s.disabilityRequired = r.disability_required == null ? null : r.disability_required; return s;
}
function schemeVals(s) {
  const v = {}; S_SCALAR.forEach(([c, d]) => { v[d] = s[c] ?? (c === 'amountValue' ? 0 : null); }); S_BOOL.forEach(([c, d]) => { v[d] = c === 'active' ? s[c] !== false : !!s[c]; });
  S_JSON.forEach(([c, d, def]) => { v[d] = J(s[c] ?? def); }); v.disability_required = s.disabilityRequired ?? null; return v;
}
const listSchemes = async ({ activeOnly } = {}) => (await all(`SELECT * FROM schemes ${activeOnly ? 'WHERE active=true' : ''} ORDER BY name`)).map(mapScheme);
const getSchemeById = async id => { const r = await one('SELECT * FROM schemes WHERE id=$1', [id]); return r ? mapScheme(r) : null; };
async function createScheme(s) { const id = s.id || uuid(), v = schemeVals(s), k = Object.keys(v); await q(`INSERT INTO schemes (id,${k.join(',')}) VALUES ($1,${k.map((_, i) => '$' + (i + 2)).join(',')})`, [id, ...k.map(x => v[x])]); return getSchemeById(id); }
async function updateScheme(id, s) { const v = schemeVals(s), k = Object.keys(v); await q(`UPDATE schemes SET ${k.map((x, i) => `${x}=$${i + 1}`).join(',')},updated_at=now() WHERE id=$${k.length + 1}`, [...k.map(x => v[x]), id]); return getSchemeById(id); }
const setSchemeActive = async (id, a) => { await q('UPDATE schemes SET active=$1,updated_at=now() WHERE id=$2', [!!a, id]); return getSchemeById(id); };
const deleteScheme = async id => { await q('DELETE FROM schemes WHERE id=$1', [id]); };
const schemeCount = async () => Number((await one('SELECT COUNT(*) AS c FROM schemes')).c);
async function bulkUpsertSchemes(list) { let created = 0, updated = 0; for (const s of list) { const id = s.id || uuid(); if (await getSchemeById(id)) { await updateScheme(id, s); updated++; } else { await createScheme({ ...s, id }); created++; } } return { created, updated }; }
async function listStaleSchemes(days) { const cut = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10); return (await all('SELECT * FROM schemes WHERE active=true AND (verified=false OR last_verified IS NULL OR last_verified < $1) ORDER BY last_verified ASC', [cut])).map(mapScheme); }

// ---------- SCHOLARSHIP SOURCE UPDATES ----------
const { FIELDS, validatePatch, matchesBefore } = require('../automation/changes');
const mapUpdate = r => ({ id: r.id, schemeId: r.scheme_id, name: r.name,
  expectedUrl: r.expected_url, sourceUrl: r.source_url, evidence: r.evidence,
  before: r.before_values, after: r.after_values, status: r.status,
  checkedAt: r.checked_at, decidedAt: r.decided_at, decidedBy: r.decided_by });
async function checkScholarshipSyncAccess() {
  const r = await one("SELECT has_table_privilege(current_user, 'public.scholarship_updates', 'SELECT') AS can_select, has_table_privilege(current_user, 'public.scholarship_updates', 'INSERT') AS can_insert");
  return r?.can_select === true && r?.can_insert === true;
}
async function storeScholarshipUpdate(p) {
  validatePatch(p.after);
  const r = await q(
    'INSERT INTO scholarship_updates (id,scheme_id,expected_url,source_url,evidence,before_values,after_values) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING',
    [p.id, p.schemeId, p.expectedUrl, p.sourceUrl, p.evidence, JSON.stringify(p.before), JSON.stringify(p.after)]);
  return r.rowCount === 1;
}
const listScholarshipUpdates = async () => (await all(
  "SELECT u.*, s.name FROM scholarship_updates u JOIN schemes s ON s.id=u.scheme_id ORDER BY CASE WHEN u.status='pending' THEN 0 ELSE 1 END, u.checked_at DESC LIMIT 200")).map(mapUpdate);
async function decideScholarshipUpdate(id, action, actor) {
  if (!['approve', 'reject'].includes(action)) throw new Error('Invalid decision');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const row = (await client.query('SELECT * FROM scholarship_updates WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!row) { await client.query('ROLLBACK'); return 'missing'; }
    if (row.status !== 'pending') { await client.query('ROLLBACK'); return row.status; }
    const p = mapUpdate(row);
    let state = 'rejected';
    if (action === 'approve') {
      validatePatch(p.after);
      const scheme = (await client.query('SELECT * FROM schemes WHERE id=$1 FOR UPDATE', [p.schemeId])).rows[0];
      if (!matchesBefore(scheme && mapScheme(scheme), p)) state = 'conflict';
      else {
        const keys = Object.keys(p.after);
        await client.query('UPDATE schemes SET ' + keys.map((k,i) => FIELDS[k] + '=$' + (i+1)).join(',') + ', updated_at=now() WHERE id=$' + (keys.length+1),
          [...keys.map(k => p.after[k]), p.schemeId]);
        state = 'applied';
      }
    }
    await client.query('UPDATE scholarship_updates SET status=$1,decided_at=now(),decided_by=$2 WHERE id=$3', [state, actor.name, id]);
    await client.query('INSERT INTO audit_log (actor_id,actor_name,action,target_type,target_id,details) VALUES ($1,$2,$3,$4,$5,$6)',
      [actor.id || null, actor.name, 'scholarship.sync.' + state, 'scheme', p.schemeId, JSON.stringify({ before: p.before, after: p.after, sourceUrl: p.sourceUrl, proposalId: id })]);
    await client.query('COMMIT');
    return state;
  } catch (e) { await client.query('ROLLBACK'); throw e; }
  finally { client.release(); }
}
const close = () => pool.end();

// ---------- SAVED ----------
const mapSaved = r => ({ id: r.id, userId: r.user_id, schemeId: r.scheme_id, savedAt: r.saved_at });
const listSavedByUser = async uid => (await all('SELECT * FROM saved_schemes WHERE user_id=$1', [uid])).map(mapSaved);
const saveScheme = async (uid, sid) => mapSaved(await one('INSERT INTO saved_schemes (id,user_id,scheme_id) VALUES ($1,$2,$3) ON CONFLICT (user_id,scheme_id) DO UPDATE SET saved_at=saved_schemes.saved_at RETURNING *', [uuid(), uid, sid]));
const unsaveScheme = async (uid, sid) => { await q('DELETE FROM saved_schemes WHERE user_id=$1 AND scheme_id=$2', [uid, sid]); };

// ---------- APPLICATIONS ----------
const mapApp = r => ({ id: r.id, referenceId: r.reference_id, userId: r.user_id, schemeId: r.scheme_id, status: r.status, notes: r.notes, createdAt: r.created_at, updatedAt: r.updated_at });
const listApplicationsByUser = async uid => (await all('SELECT * FROM applications WHERE user_id=$1 ORDER BY created_at DESC', [uid])).map(mapApp);
const getApplicationById = async id => { const r = await one('SELECT * FROM applications WHERE id=$1', [id]); return r ? mapApp(r) : null; };
const getApplicationByUserScheme = async (u, s) => { const r = await one('SELECT * FROM applications WHERE user_id=$1 AND scheme_id=$2', [u, s]); return r ? mapApp(r) : null; };
const findApplicationByReference = async ref => { const r = await one('SELECT * FROM applications WHERE reference_id=$1', [ref]); return r ? mapApp(r) : null; };
const addHistory = (aid, status, note, role) => q('INSERT INTO application_status_history (id,application_id,status,note,changed_by_role) VALUES ($1,$2,$3,$4,$5)', [uuid(), aid, status, note || null, role || 'student']);
async function createApplication({ userId, schemeId, status, notes, referenceId }) { const id = uuid(); await q('INSERT INTO applications (id,reference_id,user_id,scheme_id,status,notes) VALUES ($1,$2,$3,$4,$5,$6)', [id, referenceId, userId, schemeId, status, notes || null]); await addHistory(id, status, notes, 'student'); return getApplicationById(id); }
async function updateApplicationStatus(id, status, note, role) { await q('UPDATE applications SET status=$1,notes=$2,updated_at=now() WHERE id=$3', [status, note ?? null, id]); await addHistory(id, status, note, role); return getApplicationById(id); }
const getApplicationHistory = async aid => (await all('SELECT * FROM application_status_history WHERE application_id=$1 ORDER BY created_at ASC', [aid])).map(r => ({ id: r.id, status: r.status, note: r.note, changedByRole: r.changed_by_role, createdAt: r.created_at }));
const deleteApplication = async id => { await q('DELETE FROM applications WHERE id=$1', [id]); };
async function listApplicationsForAdmin(inst) {
  const base = 'SELECT a.*, u.name AS student_name, u.email AS student_email FROM applications a JOIN users u ON u.id=a.user_id';
  const rows = inst ? await all(base + ' LEFT JOIN student_profiles p ON p.user_id=u.id WHERE p.institution=$1 OR u.institution=$1 ORDER BY a.created_at DESC', [inst]) : await all(base + ' ORDER BY a.created_at DESC');
  return rows.map(r => ({ ...mapApp(r), studentName: r.student_name, studentEmail: r.student_email }));
}

// ---------- DOCUMENTS ----------
const mapDoc = r => ({ id: r.id, userId: r.user_id, applicationId: r.application_id, schemeId: r.scheme_id, docName: r.doc_name, status: r.status, fileUrl: r.file_url, storageKey: r.storage_key,
  originalFilename: r.original_filename, mimeType: r.mime_type, fileSizeBytes: r.file_size_bytes, verified: r.verified, rejected: r.rejected, rejectionReason: r.rejection_reason,
  verifiedByUserId: r.verified_by_user_id, verifiedAt: r.verified_at, createdAt: r.created_at, updatedAt: r.updated_at });
const listDocumentsByUserScheme = async (u, s) => (await all('SELECT * FROM documents WHERE user_id=$1 AND scheme_id=$2', [u, s])).map(mapDoc);
const listDocumentsByUser = async u => (await all('SELECT * FROM documents WHERE user_id=$1', [u])).map(mapDoc);
const getDocument = async (u, s, n) => { const r = await one('SELECT * FROM documents WHERE user_id=$1 AND scheme_id=$2 AND doc_name=$3', [u, s, n]); return r ? mapDoc(r) : null; };
const getDocumentById = async id => { const r = await one('SELECT * FROM documents WHERE id=$1', [id]); return r ? mapDoc(r) : null; };
async function upsertDocumentStatus({ userId, applicationId, schemeId, docName, status }) {
  const e = await getDocument(userId, schemeId, docName);
  if (e) { await q('UPDATE documents SET status=$1,application_id=COALESCE($2,application_id),rejected=false,rejection_reason=NULL,updated_at=now() WHERE id=$3', [status, applicationId || null, e.id]); return getDocumentById(e.id); }
  const id = uuid(); await q('INSERT INTO documents (id,user_id,application_id,scheme_id,doc_name,status) VALUES ($1,$2,$3,$4,$5,$6)', [id, userId, applicationId || null, schemeId, docName, status]); return getDocumentById(id);
}
async function attachFileToDocument({ userId, schemeId, docName, applicationId, fileUrl, storageKey, originalFilename, mimeType, fileSizeBytes }) {
  const e = await getDocument(userId, schemeId, docName);
  if (e) { await q("UPDATE documents SET status='Uploaded',file_url=$1,storage_key=$2,original_filename=$3,mime_type=$4,file_size_bytes=$5,application_id=COALESCE($6,application_id),verified=false,rejected=false,rejection_reason=NULL,updated_at=now() WHERE id=$7", [fileUrl, storageKey, originalFilename, mimeType, fileSizeBytes, applicationId || null, e.id]); return getDocumentById(e.id); }
  const id = uuid(); await q("INSERT INTO documents (id,user_id,application_id,scheme_id,doc_name,status,file_url,storage_key,original_filename,mime_type,file_size_bytes) VALUES ($1,$2,$3,$4,$5,'Uploaded',$6,$7,$8,$9,$10)", [id, userId, applicationId || null, schemeId, docName, fileUrl, storageKey, originalFilename, mimeType, fileSizeBytes]); return getDocumentById(id);
}
const setDocumentVerified = async ({ documentId, verifiedByUserId }) => { await q('UPDATE documents SET verified=true,rejected=false,rejection_reason=NULL,verified_by_user_id=$1,verified_at=now(),updated_at=now() WHERE id=$2', [verifiedByUserId, documentId]); return getDocumentById(documentId); };
const setDocumentRejected = async ({ documentId, verifiedByUserId, reason }) => { await q('UPDATE documents SET verified=false,rejected=true,rejection_reason=$1,verified_by_user_id=$2,verified_at=now(),updated_at=now() WHERE id=$3', [reason, verifiedByUserId, documentId]); return getDocumentById(documentId); };

// ---------- NOTIFICATIONS / FEEDBACK / AUDIT / TESTIMONIALS ----------
async function createNotification({ userId, type, message }) { const id = uuid(); await q('INSERT INTO notifications (id,user_id,type,message) VALUES ($1,$2,$3,$4)', [id, userId, type, message]); return { id, userId, type, message, read: false, createdAt: new Date().toISOString() }; }
const listNotifications = async (uid, { unreadOnly } = {}) => (await all(`SELECT * FROM notifications WHERE user_id=$1 ${unreadOnly ? 'AND read=false' : ''} ORDER BY created_at DESC LIMIT 50`, [uid])).map(r => ({ id: r.id, type: r.type, message: r.message, read: r.read, createdAt: r.created_at }));
const markNotificationRead = async id => { await q('UPDATE notifications SET read=true WHERE id=$1', [id]); };
const createFeedback = async ({ userId, message }) => { const id = uuid(); await q('INSERT INTO feedback (id,user_id,message) VALUES ($1,$2,$3)', [id, userId || null, message]); return { id }; };
const addAuditLog = async ({ actorId, actorName, action, targetType, targetId, details }) => { await q('INSERT INTO audit_log (id,actor_id,actor_name,action,target_type,target_id,details) VALUES ($1,$2,$3,$4,$5,$6,$7)', [uuid(), actorId || null, actorName || null, action, targetType || null, targetId || null, details ? JSON.stringify(details) : null]); };
const listAuditLog = async ({ limit } = {}) => (await all('SELECT * FROM audit_log ORDER BY created_at DESC LIMIT $1', [limit || 200])).map(r => ({ id: r.id, actorId: r.actor_id, actorName: r.actor_name, action: r.action, targetType: r.target_type, targetId: r.target_id, details: r.details, createdAt: r.created_at }));
const mapT = r => ({ id: r.id, name: r.name, schemeId: r.scheme_id, quote: r.quote, approved: r.approved, createdAt: r.created_at });
const listTestimonials = async ({ approvedOnly } = {}) => (await all(`SELECT * FROM testimonials ${approvedOnly ? 'WHERE approved=true' : ''} ORDER BY created_at DESC`)).map(mapT);
const createTestimonial = async ({ name, schemeId, quote }) => { const id = uuid(); await q('INSERT INTO testimonials (id,name,scheme_id,quote) VALUES ($1,$2,$3,$4)', [id, name, schemeId || null, quote]); return { id }; };
const setTestimonialApproved = async (id, a) => { await q('UPDATE testimonials SET approved=$1 WHERE id=$2', [!!a, id]); };
const deleteTestimonial = async id => { await q('DELETE FROM testimonials WHERE id=$1', [id]); };

// ---------- ANALYTICS / DIGEST ----------
async function getAnalytics() {
  const c = async sql => Number((await one(sql)).c);
  return {
    totals: { students: await c("SELECT COUNT(*) c FROM users WHERE role='student'"), schemes: await c('SELECT COUNT(*) c FROM schemes WHERE active=true'), applications: await c('SELECT COUNT(*) c FROM applications'),
      documentsUploaded: await c('SELECT COUNT(*) c FROM documents WHERE storage_key IS NOT NULL'), documentsVerified: await c('SELECT COUNT(*) c FROM documents WHERE verified=true') },
    byStatus: await all('SELECT status, COUNT(*)::int c FROM applications GROUP BY status'),
    perScheme: await all(`SELECT s.id, s.name,
      (SELECT COUNT(*)::int FROM saved_schemes x WHERE x.scheme_id=s.id) AS saves,
      (SELECT COUNT(*)::int FROM applications a WHERE a.scheme_id=s.id) AS applications,
      (SELECT COUNT(*)::int FROM applications a WHERE a.scheme_id=s.id AND a.status IN ('Submitted','Under Review','Selected')) AS submitted
      FROM schemes s ORDER BY saves DESC, applications DESC LIMIT 15`),
  };
}
async function listStudentsWithProfiles() { const out = []; for (const r of await all("SELECT * FROM users WHERE role='student'")) { const u = mapUser(r); out.push({ user: u, profile: await getProfileByUserId(u.id) }); } return out; }

module.exports = { init, createUser, getUserByEmail, getUserById, getUserByReferralCode, countReferrals, updateUserPassword, updateUserProfileMeta, setEmailVerified, setTotpSecret, setTotpEnabled, deleteUser,
  createEmailVerificationToken, consumeEmailVerificationToken, getProfileByUserId, upsertProfile,
  listSchemes, getSchemeById, createScheme, updateScheme, setSchemeActive, deleteScheme, schemeCount, bulkUpsertSchemes, listStaleSchemes,
  storeScholarshipUpdate, listScholarshipUpdates, decideScholarshipUpdate, checkScholarshipSyncAccess, close,
  listSavedByUser, saveScheme, unsaveScheme, listApplicationsByUser, listApplicationsForAdmin, getApplicationById, getApplicationByUserScheme, findApplicationByReference,
  createApplication, updateApplicationStatus, getApplicationHistory, deleteApplication,
  listDocumentsByUserScheme, listDocumentsByUser, getDocument, getDocumentById, upsertDocumentStatus, attachFileToDocument, setDocumentVerified, setDocumentRejected,
  createNotification, listNotifications, markNotificationRead, createFeedback, addAuditLog, listAuditLog,
  listTestimonials, createTestimonial, setTestimonialApproved, deleteTestimonial, getAnalytics, listStudentsWithProfiles };
