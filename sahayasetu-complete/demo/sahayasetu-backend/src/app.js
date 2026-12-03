require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const fs = require('fs');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();
// CSP is off because this server can also serve the (inline-script) website for the one-click demo; the API itself returns JSON only.
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: process.env.CLIENT_ORIGIN || '*', credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use('/uploads', express.static(path.resolve(process.env.LOCAL_UPLOAD_DIR || './uploads')));

app.get('/api/health', (req, res) => res.json({ ok: true, dbClient: process.env.DB_CLIENT || 'sqlite' }));
app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/profile', require('./routes/profile.routes'));
app.use('/api/schemes', require('./routes/schemes.routes'));
app.use('/api/eligibility', require('./routes/eligibility.routes'));
app.use('/api/saved', require('./routes/saved.routes'));
app.use('/api/applications', require('./routes/applications.routes'));
app.use('/api/documents', require('./routes/documents.routes'));
app.use('/api/notifications', require('./routes/notifications.routes'));
app.use('/api/track', require('./routes/track.routes'));
app.use('/api/feedback', require('./routes/feedback.routes'));
app.use('/api/admin', require('./routes/admin.routes'));
app.use('/api/testimonials', require('./routes/testimonials.routes'));
// One-click demo: if the website folder sits next to this one, serve it from the same address.
const siteDir = process.env.SITE_DIR || path.join(__dirname, '..', '..', 'sahayasetu-site');
if (fs.existsSync(path.join(siteDir, 'index.html'))) app.use(express.static(siteDir));
app.use(notFound);
app.use(errorHandler);
module.exports = app;
