const db = require('../db');
module.exports = {
  listMine: async (req, res) => res.json({ notifications: await db.listNotifications(req.user.id, {}) }),
  markRead: async (req, res) => { await db.markNotificationRead(req.params.id); res.status(204).end(); },
};
