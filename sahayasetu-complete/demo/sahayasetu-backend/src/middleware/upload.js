const multer = require('multer');
const ALLOWED_MIME = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => ALLOWED_MIME.has(file.mimetype) ? cb(null, true) : cb(new Error('Only PDF, JPEG, PNG or WEBP files are accepted.')) });
module.exports = { upload, ALLOWED_MIME };
