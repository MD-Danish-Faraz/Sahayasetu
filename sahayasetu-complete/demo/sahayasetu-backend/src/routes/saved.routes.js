const router = require('express').Router();
const c = require('../controllers/saved.controller'), { requireAuth } = require('../middleware/auth');
router.get('/', requireAuth, c.listSaved); router.post('/:schemeId', requireAuth, c.saveScheme); router.delete('/:schemeId', requireAuth, c.unsaveScheme);
module.exports = router;
