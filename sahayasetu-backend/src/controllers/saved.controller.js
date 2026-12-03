const db = require('../db');
module.exports = {
  listSaved: async (req, res) => res.json({ saved: await db.listSavedByUser(req.user.id) }),
  saveScheme: async (req, res) => { if (!(await db.getSchemeById(req.params.schemeId))) return res.status(404).json({ error: 'Scheme not found.' }); res.status(201).json({ saved: await db.saveScheme(req.user.id, req.params.schemeId) }); },
  unsaveScheme: async (req, res) => { await db.unsaveScheme(req.user.id, req.params.schemeId); res.status(204).end(); },
};
