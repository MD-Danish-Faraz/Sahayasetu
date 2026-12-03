const router = require('express').Router();
router.get('/check', require('../middleware/auth').requireAuth, require('../controllers/eligibility.controller').checkEligibility);
module.exports = router;
