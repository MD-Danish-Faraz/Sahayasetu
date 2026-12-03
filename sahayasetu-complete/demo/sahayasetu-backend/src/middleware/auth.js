const { verifyToken } = require('../utils/authUtils');
const db = require('../db');
const shape = u => ({ id: u.id, name: u.name, email: u.email, role: u.role, institution: u.institution, emailVerified: u.emailVerified });
async function requireAuth(req, res, next) {
  try {
    const h = req.headers.authorization || ''; const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Missing or invalid Authorization header.' });
    const user = await db.getUserById(verifyToken(token).sub);
    if (!user) return res.status(401).json({ error: 'User no longer exists.' });
    req.user = shape(user); next();
  } catch (e) { return res.status(401).json({ error: 'Invalid or expired token.' }); }
}
async function optionalAuth(req, res, next) {
  try {
    const h = req.headers.authorization || ''; const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (token) { const user = await db.getUserById(verifyToken(token).sub); if (user) req.user = shape(user); }
  } catch (e) { /* ignore */ }
  next();
}
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access only.' });
  next();
}
module.exports = { requireAuth, optionalAuth, requireAdmin };
