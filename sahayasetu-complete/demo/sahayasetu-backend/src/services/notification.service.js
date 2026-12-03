const db = require('../db');
module.exports = { notify: (userId, type, message) => db.createNotification({ userId, type, message }) };
