const db = require('../db');
exports.submit = async (req, res) => {
  const { message } = req.body; if (!message || !message.trim()) return res.status(400).json({ error: 'message is required.' });
  res.status(201).json(await db.createFeedback({ userId: req.user ? req.user.id : null, message: message.slice(0, 2000) }));
};
