'use strict';
const env = require('./config/env');
const logger = require('./shared/logger');
const { getPool, closePool } = require('./db/pool');
const app = require('./app');
const scheduler = require('./jobs/scheduler');

async function main() {
  // Fail fast if the database is unreachable at startup.
  await getPool();
  const server = app.listen(env.port, () => {
    logger.info(`FITLife API listening on http://localhost:${env.port}/api/v1 (health: /health)`);
    if (env.devAuth) logger.warn('DEV_AUTH is on: the X-Dev-User header is accepted instead of a JWT');
    scheduler.start(); // UC 2.21 auto check-out, UC 2.41 loyalty year
  });

  const shutdown = (signal) => {
    logger.info(`${signal} received, shutting down`);
    scheduler.stop();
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
