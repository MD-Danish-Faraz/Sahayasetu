const bcrypt = require('bcryptjs'), db = require('../db'), { audit } = require('../utils/audit'), { runDigest } = require('../services/digest');
async function createInstitutionAdmin(req, res) {
  if (req.user.institution) return res.status(403).json({ error: 'Only a super-admin (no institution set) can create institution admins.' });
  const { name, email, password, institution } = req.body;
  if (!name || !email || !password || !institution) return res.status(400).json({ error: 'name, email, password and institution are all required.' });
  if (await db.getUserByEmail(email)) return res.status(409).json({ error: 'An account with this email already exists.' });
  const u = await db.createUser({ name, email, passwordHash: await bcrypt.hash(password, 10), role: 'admin', institution });
  await audit(req, 'admin.create', 'user', u.id, { email, institution }); res.status(201).json({ user: { id: u.id, name: u.name, email: u.email, institution: u.institution } });
}
async function triggerDigest(req, res) { const r = await runDigest({ kind: req.body.kind === 'daily' ? 'daily' : 'weekly' }); await audit(req, 'digest.run', 'system', null, r); res.json(r); }
const analytics = async (req, res) => res.json(await db.getAnalytics());
const auditLog = async (req, res) => res.json({ entries: await db.listAuditLog({ limit: Math.min(Number(req.query.limit) || 200, 500) }) });
const publicTestimonials = async (req, res) => res.json({ testimonials: await db.listTestimonials({ approvedOnly: true }) });
async function submitTestimonial(req, res) {
  const { quote, schemeId } = req.body; if (!quote || quote.trim().length < 20) return res.status(400).json({ error: 'Please write at least a sentence or two (20+ characters).' });
  await db.createTestimonial({ name: req.user.name, schemeId, quote: quote.trim().slice(0, 600) }); res.status(201).json({ ok: true, message: 'Thank you! Your story will appear once an administrator approves it.' });
}
const adminListTestimonials = async (req, res) => res.json({ testimonials: await db.listTestimonials({}) });
async function approveTestimonial(req, res) { await db.setTestimonialApproved(req.params.id, req.body.approved !== false); await audit(req, req.body.approved === false ? 'testimonial.unapprove' : 'testimonial.approve', 'testimonial', req.params.id); res.json({ ok: true }); }
async function deleteTestimonial(req, res) { await db.deleteTestimonial(req.params.id); await audit(req, 'testimonial.delete', 'testimonial', req.params.id); res.status(204).end(); }
module.exports = { createInstitutionAdmin, triggerDigest, analytics, auditLog, publicTestimonials, submitTestimonial, adminListTestimonials, approveTestimonial, deleteTestimonial };
