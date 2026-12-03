const db = require('../db'), { genReferenceId } = require('../utils/authUtils'), { notify } = require('../services/notification.service'), { audit } = require('../utils/audit'), { adminCanAccessStudent } = require('../utils/scope');
const VALID = ['Not Started', 'Planning to Apply', 'Application Started', 'Submitted', 'Under Review', 'Selected', 'Rejected'];
const listMine = async (req, res) => res.json({ applications: await db.listApplicationsByUser(req.user.id) });
async function createOrUpdate(req, res) {
  const { schemeId } = req.params, { status, notes } = req.body;
  if (!VALID.includes(status)) return res.status(400).json({ error: `status must be one of: ${VALID.join(', ')}` });
  if (!(await db.getSchemeById(schemeId))) return res.status(404).json({ error: 'Scheme not found.' });
  const existing = await db.getApplicationByUserScheme(req.user.id, schemeId); let application;
  if (existing) application = await db.updateApplicationStatus(existing.id, status, notes, 'student');
  else { let ref; do { ref = genReferenceId(); } while (await db.findApplicationByReference(ref)); application = await db.createApplication({ userId: req.user.id, schemeId, status, notes, referenceId: ref }); }
  res.status(existing ? 200 : 201).json({ application });
}
async function getHistory(req, res) {
  const a = await db.getApplicationById(req.params.id); if (!a || a.userId !== req.user.id) return res.status(404).json({ error: 'Application not found.' });
  res.json({ application: a, history: await db.getApplicationHistory(a.id) });
}
async function remove(req, res) { const a = await db.getApplicationById(req.params.id); if (!a || a.userId !== req.user.id) return res.status(404).json({ error: 'Application not found.' }); await db.deleteApplication(a.id); res.status(204).end(); }
// Public, no login: needs the reference ID AND the email used.
async function trackByReference(req, res) {
  const { referenceId, email } = req.query; if (!referenceId || !email) return res.status(400).json({ error: 'referenceId and email are required.' });
  const a = await db.findApplicationByReference(String(referenceId).toUpperCase()), user = a && await db.getUserById(a.userId);
  if (!a || !user || user.email.toLowerCase() !== String(email).toLowerCase()) return res.status(404).json({ error: 'No application found for that reference ID and email.' });
  const s = await db.getSchemeById(a.schemeId);
  res.json({ referenceId: a.referenceId, status: a.status, scheme: s ? { id: s.id, name: s.name, provider: s.provider } : null, history: await db.getApplicationHistory(a.id) });
}
const adminListAll = async (req, res) => res.json({ applications: await db.listApplicationsForAdmin(req.user.institution || null) });
async function adminUpdateStatus(req, res) {
  const { status, note } = req.body; if (!VALID.includes(status)) return res.status(400).json({ error: `status must be one of: ${VALID.join(', ')}` });
  const a = await db.getApplicationById(req.params.id); if (!a) return res.status(404).json({ error: 'Application not found.' });
  if (!(await adminCanAccessStudent(req.user, a.userId))) return res.status(403).json({ error: 'This applicant belongs to a different institution.' });
  const u = await db.updateApplicationStatus(a.id, status, note, 'admin'); await audit(req, 'application.status', 'application', a.id, { from: a.status, to: status, note });
  await notify(a.userId, 'APPLICATION_STATUS', `Your application status was updated to "${status}"${note ? ': ' + note : '.'}`); res.json({ application: u });
}
module.exports = { listMine, createOrUpdate, getHistory, remove, trackByReference, adminListAll, adminUpdateStatus };
