'use strict';
const env = require('./config/env');
const logger = require('./shared/logger');
const { getPool, closePool } = require('./db/pool');
const app = require('./app');

async function main() {
  // Fail fast if the database is unreachable at startup.
  await getPool();
  const server = app.listen(env.port, () => {
    logger.info(`FITLife API listening on http://localhost:${env.port}/api/v1 (health: /health)`);
  });

  const shutdown = (signal) => {
    logger.info(`${signal} received, shutting down`);
    server.close(async () => {
      await closePool().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

process.on('unhandledRejection', (err) => logger.error({ err }, 'Unhandled rejection'));

main().catch((err) => {
  logger.fatal({ err }, 'Cannot start server (check .env and that SQL Server is running)');
  process.exit(1);
});
