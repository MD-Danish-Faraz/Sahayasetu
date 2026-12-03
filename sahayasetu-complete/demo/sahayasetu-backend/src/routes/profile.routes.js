const router = require('express').Router();
const c = require('../controllers/profile.controller'), { requireAuth } = require('../middleware/auth');
router.get('/', requireAuth, c.getProfile); router.put('/', requireAuth, c.updateProfile);
module.exports = router;
