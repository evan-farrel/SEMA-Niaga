const mysql = require('mysql2/promise');
require('dotenv').config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || process.env.DB_PASS || '',
  database: process.env.DB_NAME || 'db_sema_niaga',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

async function catatAuditLog(conn, aktor, aksi, detail) {
  await conn.execute(
    'INSERT INTO audit_logs (aktor, aksi, detail) VALUES (?, ?, ?)',
    [aktor, aksi, detail]
  );
}

module.exports = {
  pool,
  catatAuditLog,
};
