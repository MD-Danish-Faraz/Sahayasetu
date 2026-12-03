const router = require('express').Router();
const c = require('../controllers/admin.controller'), { requireAuth } = require('../middleware/auth');
router.get('/', c.publicTestimonials); router.post('/', requireAuth, c.submitTestimonial);
module.exports = router;
