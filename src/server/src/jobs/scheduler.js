'use strict';
const cron = require('node-cron');
const env = require('../config/env');
const baseLogger = require('../shared/logger');

/**
 * Scheduler (SAD 4.14): runs the background jobs inside the API process with node-cron.
 * Only ONE API instance may run them (SAD Table 2); set SCHEDULER_ENABLED=false on any extra instance
 * and in tests.
 *
 * A job is { name, schedule (cron, Asia/Ho_Chi_Minh), runOnStart, retry, run({ logger }) }.
 * A job never runs twice at the same time; a failed job with retry=true is tried again after
 * RETRY_DELAY_MS, at most MAX_RETRIES times.
 */
const JOBS = [require('./auto-check-out.job'), require('./loyalty-cycle.job'), require('./freed-slot-notification.job')];
const TIMEZONE = 'Asia/Ho_Chi_Minh';
const RETRY_DELAY_MS = 5 * 60 * 1000;
const MAX_RETRIES = 3;

const tasks = [];
const timers = new Set();
const running = new Set();

async function runJob(job, attempt = 1) {
  if (running.has(job.name)) return;
  running.add(job.name);
  const logger = baseLogger.child({ job: job.name });
  try {
    await job.run({ logger });
  } catch (err) {
    logger.error({ err, attempt }, 'Scheduled job failed');
    if (job.retry && attempt <= MAX_RETRIES) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        runJob(job, attempt + 1);
      }, RETRY_DELAY_MS);
      timer.unref();
      timers.add(timer);
    }
  } finally {
    running.delete(job.name);
  }
}

function start() {
  if (!env.schedulerEnabled) {
    baseLogger.info('Scheduler disabled (SCHEDULER_ENABLED=false)');
    return;
  }
  for (const job of JOBS) {
    tasks.push(cron.schedule(job.schedule, () => runJob(job), { timezone: TIMEZONE, name: job.name }));
    if (job.runOnStart) runJob(job);
  }
  baseLogger.info({ jobs: JOBS.map((j) => `${j.name} (${j.schedule})`) }, 'Scheduler started');
}

function stop() {
  tasks.splice(0).forEach((task) => task.stop());
  timers.forEach((timer) => clearTimeout(timer));
  timers.clear();
}

module.exports = { start, stop, runJob, JOBS };
