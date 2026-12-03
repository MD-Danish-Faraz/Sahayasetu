// Picks the database by DB_CLIENT ("sqlite" | "postgres"). Everything else requires this file only.
const c = (process.env.DB_CLIENT || 'sqlite').toLowerCase();
module.exports = ['postgres', 'pg', 'postgresql'].includes(c) ? require('./postgresRepo') : require('./sqliteRepo');
