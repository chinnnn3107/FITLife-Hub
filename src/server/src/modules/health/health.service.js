'use strict';
const repo = require('./health.repository');

async function check() {
  const base = { status: 'ok', uptimeSeconds: Math.round(process.uptime()), timestamp: new Date().toISOString() };
  try {
    const db = await repo.ping();
    return { ok: true, body: { ...base, database: { status: 'up', name: db.databaseName } } };
  } catch (_err) {
    return { ok: false, body: { ...base, status: 'degraded', database: { status: 'down' } } };
  }
}

module.exports = { check };
