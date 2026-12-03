const router = require('express').Router();
const c = require('../controllers/applications.controller'), { requireAuth, requireAdmin } = require('../middleware/auth');
router.get('/', requireAuth, c.listMine); router.get('/admin/all', requireAuth, requireAdmin, c.adminListAll); router.put('/admin/:id/status', requireAuth, requireAdmin, c.adminUpdateStatus);
router.put('/:schemeId', requireAuth, c.createOrUpdate); router.get('/:id/history', requireAuth, c.getHistory); router.delete('/:id', requireAuth, c.remove);
module.exports = router;
