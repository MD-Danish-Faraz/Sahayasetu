const router = require('express').Router();
const c = require('../controllers/documents.controller'), { requireAuth, requireAdmin } = require('../middleware/auth'), { upload } = require('../middleware/upload');
router.get('/', requireAuth, c.listMine); router.get('/file/:documentId', requireAuth, c.getFile);
router.get('/admin/application/:applicationId', requireAuth, requireAdmin, c.adminListForApplication);
router.put('/admin/:documentId/verify', requireAuth, requireAdmin, c.adminVerify); router.put('/admin/:documentId/reject', requireAuth, requireAdmin, c.adminReject);
router.get('/:schemeId', requireAuth, c.listForScheme); router.put('/:schemeId/status', requireAuth, c.setStatus); router.post('/:schemeId/upload', requireAuth, upload.single('file'), c.uploadFile);
module.exports = router;
