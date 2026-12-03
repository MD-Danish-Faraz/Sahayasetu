const router = require('express').Router();
const rateLimit = require('express-rate-limit');
router.get('/', rateLimit({ windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false }), require('../controllers/applications.controller').trackByReference);
module.exports = router;
