const router = require('express').Router();
const c = require('../controllers/notifications.controller'), { requireAuth } = require('../middleware/auth');
router.get('/', requireAuth, c.listMine); router.patch('/:id/read', requireAuth, c.markRead);
module.exports = router;
