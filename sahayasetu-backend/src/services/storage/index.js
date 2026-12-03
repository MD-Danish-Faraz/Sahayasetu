const crypto = require('crypto'), path = require('path');
const driver = (process.env.STORAGE_DRIVER || 'local').toLowerCase() === 's3' ? require('./s3Driver') : require('./localDriver');
function buildKey({ userId, schemeId, docName, originalFilename }) {
  const safe = docName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40), ext = path.extname(originalFilename || '').slice(0, 10);
  return `${userId}/${schemeId}/${safe}-${crypto.randomBytes(8).toString('hex')}${ext}`;
}
module.exports = { ...driver, buildKey };
