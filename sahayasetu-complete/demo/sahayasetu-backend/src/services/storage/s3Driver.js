// S3-compatible storage (AWS S3, Cloudflare R2, DigitalOcean Spaces, MinIO). Bucket must stay PRIVATE.
let S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand, getSignedUrl;
try { ({ S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3')); ({ getSignedUrl } = require('@aws-sdk/s3-request-presigner')); } catch (e) { /* optional dependency */ }
const client = () => new S3Client({ region: process.env.AWS_REGION, endpoint: process.env.AWS_ENDPOINT || undefined, forcePathStyle: !!process.env.AWS_ENDPOINT, credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY } });
const need = () => { if (!S3Client) throw new Error('Run: npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner'); };
async function saveFile({ buffer, key, mimeType }) { need(); await client().send(new PutObjectCommand({ Bucket: process.env.AWS_S3_BUCKET, Key: key, Body: buffer, ContentType: mimeType })); return { storageKey: key, fileUrl: null }; }
async function getSignedFileUrl(key, secs = 300) { need(); return getSignedUrl(client(), new GetObjectCommand({ Bucket: process.env.AWS_S3_BUCKET, Key: key }), { expiresIn: secs }); }
async function deleteFile({ key }) { need(); await client().send(new DeleteObjectCommand({ Bucket: process.env.AWS_S3_BUCKET, Key: key })); }
module.exports = { saveFile, deleteFile, getSignedFileUrl, name: 's3' };
