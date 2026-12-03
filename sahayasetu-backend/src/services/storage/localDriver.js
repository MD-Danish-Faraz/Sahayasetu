// Local-disk storage (default). Fine for development; NOT for Render/Railway (ephemeral disks).
const fs = require('fs'), path = require('path');
const DIR = path.resolve(process.env.LOCAL_UPLOAD_DIR || './uploads'), BASE = process.env.LOCAL_PUBLIC_BASE_URL || 'http://localhost:4000/uploads';
if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });
async function saveFile({ buffer, key }) { const p = path.join(DIR, key); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, buffer); return { storageKey: key, fileUrl: `${BASE}/${key}` }; }
async function deleteFile({ key }) { const p = path.join(DIR, key); if (fs.existsSync(p)) fs.unlinkSync(p); }
module.exports = { saveFile, deleteFile, name: 'local' };
