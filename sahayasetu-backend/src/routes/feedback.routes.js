const router = require('express').Router();
router.post('/', require('../middleware/auth').optionalAuth, require('../controllers/feedback.controller').submit);
module.exports = router;
