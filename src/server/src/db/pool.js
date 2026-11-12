'use strict';
const sql = require('mssql');
const env = require('../config/env');
const logger = require('../shared/logger');

let pool = null;
let connecting = null;

function buildConfig() {
  const d = env.db;
  return {
    server: d.server,
    port: d.port,
    database: d.database,
    user: d.user,
    password: d.password,
    pool: { max: d.poolMax, min: d.poolMin, idleTimeoutMillis: 30000 },
    connectionTimeout: 15000,
    requestTimeout: 30000,
    options: {
      encrypt: d.encrypt,
      trustServerCertificate: d.trustServerCertificate,
      instanceName: d.instanceName,
      // Required by the indexed views used against double booking (see src/database/schema/02-unique-indexed-views.sql)
      enableArithAbort: true,
      // The database stores local (Asia/Ho_Chi_Minh) times; do not shift them to UTC.
      useUTC: false,
    },
  };
}

/** Returns the shared connection pool, creating it on first use. */
async function getPool() {
  if (pool && pool.connected) return pool;
  if (!connecting) {
    const p = new sql.ConnectionPool(buildConfig());
    p.on('error', (err) => logger.error({ err }, 'SQL pool error'));
    connecting = p
      .connect()
      .then((connected) => {
        pool = connected;
        logger.info({ server: env.db.server, database: env.db.database }, 'SQL Server pool connected');
        return pool;
      })
      .finally(() => {
        connecting = null;
      });
  }
  return connecting;
}

async function closePool() {
  if (pool) {
    await pool.close();
    pool = null;
  }
}

module.exports = { sql, getPool, closePool };
