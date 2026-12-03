require('dotenv').config();
const db = require('./index');
(async () => { await db.init(); console.log(`✔ Migration complete (DB_CLIENT=${process.env.DB_CLIENT || 'sqlite'})`); process.exit(0); })()
  .catch(e => { console.error('Migration failed:', e); process.exit(1); });
