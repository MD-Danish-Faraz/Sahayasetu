const multer = require('multer');
const notFound = (req, res) => res.status(404).json({ error: 'Not found.' });
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof multer.MulterError) return res.status(400).json({ error: err.message });
  if (err && err.message && err.message.includes('Only PDF, JPEG')) return res.status(400).json({ error: err.message });
  console.error(err);
  res.status(err.status || 500).json({ error: err.publicMessage || 'Something went wrong on our end.' });
}
module.exports = { notFound, errorHandler };
