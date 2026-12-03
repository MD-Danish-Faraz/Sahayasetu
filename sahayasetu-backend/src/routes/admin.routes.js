const router = require('express').Router();
const c = require('../controllers/admin.controller'), { requireAuth, requireAdmin } = require('../middleware/auth'), A = [requireAuth, requireAdmin];
router.post('/institution-admins', ...A, c.createInstitutionAdmin); router.post('/run-digest', ...A, c.triggerDigest);
router.get('/analytics', ...A, c.analytics); router.get('/audit-log', ...A, c.auditLog);
router.get('/testimonials', ...A, c.adminListTestimonials); router.patch('/testimonials/:id', ...A, c.approveTestimonial); router.delete('/testimonials/:id', ...A, c.deleteTestimonial);
module.exports = router;
