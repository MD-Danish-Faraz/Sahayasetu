const db = require('../db');
module.exports = {
  getProfile: async (req, res) => res.json({ profile: await db.getProfileByUserId(req.user.id) }),
  updateProfile: async (req, res) => res.json({ profile: await db.upsertProfile(req.user.id, req.body || {}) }),
};
