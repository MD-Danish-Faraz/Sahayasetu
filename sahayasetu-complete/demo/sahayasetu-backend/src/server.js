require('dotenv').config();
const app = require('./app');
const db = require('./db');
const { startScheduler } = require('./services/digest');
const PORT = process.env.PORT || 4000;
(async () => {
  await db.init();
  startScheduler();
  app.listen(PORT, () => console.log(`SahayaSetu API listening on http://localhost:${PORT} (DB_CLIENT=${process.env.DB_CLIENT || 'sqlite'})`));
})();
