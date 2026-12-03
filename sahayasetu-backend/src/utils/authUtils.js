const jwt = require('jsonwebtoken');
const signToken = u => jwt.sign({ sub: u.id, role: u.role, name: u.name, email: u.email }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
const verifyToken = t => jwt.verify(t, process.env.JWT_SECRET);
const genReferenceId = () => 'SS-' + Math.random().toString(36).slice(2, 8).toUpperCase();
module.exports = { signToken, verifyToken, genReferenceId };
