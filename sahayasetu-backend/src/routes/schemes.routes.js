const router = require('express').Router();
const c = require('../controllers/schemes.controller'), { requireAuth, requireAdmin, optionalAuth } = require('../middleware/auth');
router.get('/', optionalAuth, c.listSchemes);
router.get('/admin/stale', requireAuth, requireAdmin, c.staleSchemes); router.post('/admin/import', requireAuth, requireAdmin, c.importCsv);
router.get('/:id/similar', c.similarSchemes); router.get('/:id', c.getScheme);
router.post('/', requireAuth, requireAdmin, c.createScheme); router.put('/:id', requireAuth, requireAdmin, c.updateScheme);
router.patch('/:id/publish', requireAuth, requireAdmin, c.setPublished); router.delete('/:id', requireAuth, requireAdmin, c.deleteScheme);
module.exports = router;
