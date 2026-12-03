const db = require('../db');
async function audit(req, action, targetType, targetId, details) {
  try { await db.addAuditLog({ actorId: req.user && req.user.id, actorName: req.user && req.user.name, action, targetType, targetId, details }); }
  catch (e) { console.error('audit log failed', e.message); }
}
module.exports = { audit };
