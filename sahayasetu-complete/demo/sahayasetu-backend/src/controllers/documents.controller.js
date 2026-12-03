const db = require('../db'), storage = require('../services/storage'), { notify } = require('../services/notification.service'), { scanUpload } = require('../services/scanner'), { audit } = require('../utils/audit'), { adminCanAccessStudent } = require('../utils/scope');
const STATUSES = ['Need to Obtain', 'Available', 'Uploaded'];
const blank = docName => ({ docName, status: 'Need to Obtain', verified: false, rejected: false, rejectionReason: null, fileUrl: null });
const checklistFor = (scheme, existing) => { const by = Object.fromEntries(existing.map(d => [d.docName, d])); return (scheme.documents || []).map(n => by[n] || blank(n)); };
const listMine = async (req, res) => res.json({ documents: await db.listDocumentsByUser(req.user.id) });
async function listForScheme(req, res) { const s = await db.getSchemeById(req.params.schemeId); if (!s) return res.status(404).json({ error: 'Scheme not found.' }); res.json({ checklist: checklistFor(s, await db.listDocumentsByUserScheme(req.user.id, s.id)) }); }
async function setStatus(req, res) {
  const { docName, status } = req.body; if (!docName || !STATUSES.includes(status)) return res.status(400).json({ error: `status must be one of: ${STATUSES.join(', ')}` });
  const s = await db.getSchemeById(req.params.schemeId); if (!s) return res.status(404).json({ error: 'Scheme not found.' });
  if (!(s.documents || []).includes(docName)) return res.status(400).json({ error: 'That document is not required for this scheme.' });
  const app = await db.getApplicationByUserScheme(req.user.id, s.id);
  res.json({ document: await db.upsertDocumentStatus({ userId: req.user.id, applicationId: app ? app.id : null, schemeId: s.id, docName, status }) });
}
async function uploadFile(req, res) {
  const { docName } = req.body; if (!docName) return res.status(400).json({ error: 'docName is required.' }); if (!req.file) return res.status(400).json({ error: 'No file uploaded.' });
  if (process.env.REQUIRE_EMAIL_VERIFICATION === 'true' && !req.user.emailVerified) return res.status(403).json({ error: 'Please verify your email address before uploading documents.' });
  const s = await db.getSchemeById(req.params.schemeId); if (!s) return res.status(404).json({ error: 'Scheme not found.' });
  if (!(s.documents || []).includes(docName)) return res.status(400).json({ error: 'That document is not required for this scheme.' });
  const scan = await scanUpload(req.file.buffer, req.file.mimetype); if (!scan.clean) return res.status(422).json({ error: scan.reason || 'This file was rejected by the security scan.' });
  const key = storage.buildKey({ userId: req.user.id, schemeId: s.id, docName, originalFilename: req.file.originalname });
  const { storageKey, fileUrl } = await storage.saveFile({ buffer: req.file.buffer, key, mimeType: req.file.mimetype });
  const app = await db.getApplicationByUserScheme(req.user.id, s.id);
  res.status(201).json({ document: await db.attachFileToDocument({ userId: req.user.id, schemeId: s.id, docName, applicationId: app ? app.id : null, fileUrl, storageKey, originalFilename: req.file.originalname, mimeType: req.file.mimetype, fileSizeBytes: req.file.size }) });
}
async function getFile(req, res) {
  const d = await db.getDocumentById(req.params.documentId); if (!d) return res.status(404).json({ error: 'Document not found.' });
  if (d.userId !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Not authorized to view this file.' });
  if (!d.storageKey) return res.status(404).json({ error: 'No file has been uploaded for this document yet.' });
  if (storage.name === 's3') return res.json({ url: await storage.getSignedFileUrl(d.storageKey, 300), expiresInSeconds: 300 });
  res.json({ url: d.fileUrl });
}
async function adminListForApplication(req, res) {
  const a = await db.getApplicationById(req.params.applicationId); if (!a) return res.status(404).json({ error: 'Application not found.' });
  if (!(await adminCanAccessStudent(req.user, a.userId))) return res.status(403).json({ error: 'This applicant belongs to a different institution.' });
  const s = await db.getSchemeById(a.schemeId); res.json({ application: a, scheme: s, checklist: checklistFor(s, await db.listDocumentsByUserScheme(a.userId, a.schemeId)) });
}
async function adminVerify(req, res) {
  const d = await db.getDocumentById(req.params.documentId); if (!d) return res.status(404).json({ error: 'Document not found.' });
  if (!(await adminCanAccessStudent(req.user, d.userId))) return res.status(403).json({ error: 'This applicant belongs to a different institution.' });
  const u = await db.setDocumentVerified({ documentId: d.id, verifiedByUserId: req.user.id }), s = await db.getSchemeById(d.schemeId);
  await audit(req, 'document.verify', 'document', d.id, { docName: d.docName, schemeId: d.schemeId, studentId: d.userId });
  await notify(d.userId, 'DOCUMENT_VERIFIED', `"${d.docName}" for ${s ? s.name : 'your scheme'} has been verified. ✓`); res.json({ document: u });
}
async function adminReject(req, res) {
  const { reason } = req.body; if (!reason || !reason.trim()) return res.status(400).json({ error: 'A reason is required so the applicant knows what to fix.' });
  const d = await db.getDocumentById(req.params.documentId); if (!d) return res.status(404).json({ error: 'Document not found.' });
  if (!(await adminCanAccessStudent(req.user, d.userId))) return res.status(403).json({ error: 'This applicant belongs to a different institution.' });
  const u = await db.setDocumentRejected({ documentId: d.id, verifiedByUserId: req.user.id, reason }), s = await db.getSchemeById(d.schemeId);
  await audit(req, 'document.reject', 'document', d.id, { docName: d.docName, schemeId: d.schemeId, studentId: d.userId, reason });
  await notify(d.userId, 'DOCUMENT_REJECTED', `"${d.docName}" for ${s ? s.name : 'your scheme'} was not verified: ${reason} Please fix and resubmit.`); res.json({ document: u });
}
module.exports = { listMine, listForScheme, setStatus, uploadFile, getFile, adminListForApplication, adminVerify, adminReject };
