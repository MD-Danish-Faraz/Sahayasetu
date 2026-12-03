const bcrypt = require('bcryptjs'), db = require('../db'), { signToken } = require('../utils/authUtils');
const { verifyCaptcha } = require('../services/captcha'), { sendMail } = require('../services/mailer'), totp = require('../services/totp'), storage = require('../services/storage');
const publicUser = u => ({ id: u.id, name: u.name, email: u.email, role: u.role, institution: u.institution, emailVerified: u.emailVerified, totpEnabled: u.totpEnabled, referralCode: u.referralCode, whatsappNumber: u.whatsappNumber, whatsappOptIn: u.whatsappOptIn });
const base = () => process.env.CLIENT_ORIGIN || 'http://localhost:5173';
async function sendVerificationEmail(user) {
  const { token } = await db.createEmailVerificationToken(user.id, 'ver');
  await sendMail({ to: user.email, subject: 'Verify your SahayaSetu email', text: `Hi ${user.name},\n\nConfirm your email to unlock document uploads:\n${base()}/#/verify/${token}\n\nThis link expires in 24 hours.` });
}
async function register(req, res) {
  const { name, email, password, captchaToken, referralCode, institution } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: 'Name, email and password are required.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (!(await verifyCaptcha(captchaToken)).ok) return res.status(400).json({ error: 'Please complete the CAPTCHA.' });
  if (await db.getUserByEmail(email)) return res.status(409).json({ error: 'An account with this email already exists.' });
  let referredByCode = null;
  if (referralCode) { const r = await db.getUserByReferralCode(String(referralCode).toUpperCase()); if (r) referredByCode = r.referralCode; }
  const user = await db.createUser({ name, email, passwordHash: await bcrypt.hash(password, 10), role: 'student', institution, referredByCode });
  await db.upsertProfile(user.id, institution ? { institution } : {});
  await sendVerificationEmail(user);
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
}
async function login(req, res) {
  const { email, password, captchaToken, totpCode } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });
  if (!(await verifyCaptcha(captchaToken)).ok) return res.status(400).json({ error: 'Please complete the CAPTCHA.' });
  const user = await db.getUserByEmail(email);
  if (!user) return res.status(401).json({ error: 'No account found with that email.' });
  if (!(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ error: 'Incorrect password.' });
  if (user.totpEnabled) {
    if (!totpCode) return res.status(200).json({ requires2fa: true });
    if (!totp.verifyTotp(user.totpSecret, totpCode)) return res.status(401).json({ error: 'Invalid authenticator code.' });
  }
  res.json({ token: signToken(user), user: publicUser(user) });
}
// Always answers "ok" so it cannot be used to discover which emails have accounts.
async function forgotPassword(req, res) {
  const { email } = req.body; if (!email) return res.status(400).json({ error: 'Email is required.' });
  const user = await db.getUserByEmail(email);
  if (user && user.role !== 'admin') {
    const { token } = await db.createEmailVerificationToken(user.id, 'rst');
    await sendMail({ to: user.email, subject: 'Reset your SahayaSetu password', text: `Hi ${user.name},\n\nChoose a new password here:\n${base()}/#/reset/${token}\n\nThis link expires in 24 hours. If you didn't ask for this, ignore this email.` });
  }
  res.json({ ok: true });
}
async function resetPassword(req, res) {
  const { token, newPassword } = req.body;
  if (!token || !newPassword) return res.status(400).json({ error: 'Token and new password are required.' });
  if (newPassword.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  const r = await db.consumeEmailVerificationToken(token, 'rst');
  if (!r) return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
  await db.updateUserPassword(r.userId, await bcrypt.hash(newPassword, 10)); res.json({ ok: true });
}
async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword || newPassword.length < 6) return res.status(400).json({ error: 'Current password and a new password (6+ chars) are required.' });
  const user = await db.getUserById(req.user.id);
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) return res.status(401).json({ error: 'Current password is incorrect.' });
  await db.updateUserPassword(user.id, await bcrypt.hash(newPassword, 10)); res.json({ ok: true });
}
async function me(req, res) { const u = await db.getUserById(req.user.id); res.json({ user: { ...publicUser(u), referralCount: u.referralCode ? await db.countReferrals(u.referralCode) : 0 } }); }
async function verifyEmail(req, res) {
  const r = await db.consumeEmailVerificationToken(req.params.token, 'ver');
  if (!r) return res.status(400).json({ error: 'This verification link is invalid or has expired.' });
  await db.setEmailVerified(r.userId); res.json({ ok: true });
}
async function resendVerification(req, res) { const u = await db.getUserById(req.user.id); if (u.emailVerified) return res.json({ ok: true, alreadyVerified: true }); await sendVerificationEmail(u); res.json({ ok: true }); }
async function totpSetup(req, res) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only.' });
  const secret = totp.generateSecret(); await db.setTotpSecret(req.user.id, secret); res.json({ secret, otpauthUrl: totp.otpauthUrl(req.user.email, secret) });
}
async function totpEnable(req, res) {
  const u = await db.getUserById(req.user.id);
  if (!u.totpSecret) return res.status(400).json({ error: 'Start setup first.' });
  if (!totp.verifyTotp(u.totpSecret, req.body.code)) return res.status(400).json({ error: 'That code is not valid. Try the latest code from your authenticator app.' });
  await db.setTotpEnabled(u.id, true); res.json({ ok: true });
}
async function totpDisable(req, res) {
  const u = await db.getUserById(req.user.id);
  if (!totp.verifyTotp(u.totpSecret, req.body.code)) return res.status(400).json({ error: 'Invalid code.' });
  await db.setTotpEnabled(u.id, false); res.json({ ok: true });
}
async function updateMeta(req, res) {
  const { whatsappNumber, whatsappOptIn, institution } = req.body;
  if (whatsappNumber && !/^\+\d{8,15}$/.test(whatsappNumber)) return res.status(400).json({ error: 'WhatsApp number must be in international format, e.g. +919876543210.' });
  res.json({ user: publicUser(await db.updateUserProfileMeta(req.user.id, { whatsappNumber, whatsappOptIn, institution })) });
}
// DPDP "right to access": everything we hold about the user.
async function exportMyData(req, res) {
  const u = await db.getUserById(req.user.id);
  const [profile, saved, applications, documents, notifications] = await Promise.all([db.getProfileByUserId(u.id), db.listSavedByUser(u.id), db.listApplicationsByUser(u.id), db.listDocumentsByUser(u.id), db.listNotifications(u.id, {})]);
  res.setHeader('Content-Disposition', 'attachment; filename="sahayasetu-my-data.json"');
  res.json({ exportedAt: new Date().toISOString(), account: publicUser(u), profile, saved, applications,
    documents: documents.map(d => ({ docName: d.docName, schemeId: d.schemeId, status: d.status, verified: d.verified, rejected: d.rejected, originalFilename: d.originalFilename, uploadedAt: d.updatedAt })), notifications });
}
// DPDP "right to erasure": removes the account, its data AND the uploaded files.
async function deleteMyAccount(req, res) {
  const u = await db.getUserById(req.user.id);
  if (u.role === 'admin') return res.status(403).json({ error: 'Administrator accounts must be removed by another administrator.' });
  if (!req.body.password || !(await bcrypt.compare(req.body.password, u.passwordHash))) return res.status(401).json({ error: 'Please enter your current password to confirm.' });
  for (const d of await db.listDocumentsByUser(u.id)) if (d.storageKey) { try { await storage.deleteFile({ key: d.storageKey }); } catch (e) { console.error('file delete failed', e.message); } }
  await db.deleteUser(u.id); res.json({ ok: true });
}
module.exports = { register, login, forgotPassword, resetPassword, changePassword, me, verifyEmail, resendVerification, totpSetup, totpEnable, totpDisable, updateMeta, exportMyData, deleteMyAccount };
