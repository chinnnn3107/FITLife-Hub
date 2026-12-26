'use strict';

const { describe, it, afterEach } = require('node:test');
const { assert, at, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');

const checkInService = require('../../../src/modules/membership/check-in.service');
const checkInRepository = require('../../../src/modules/membership/check-in.repository');
const clock = require('../../../src/shared/clock');
const job = require('../../../src/jobs/auto-check-out.job');

function fakeLogger() {
  const calls = [];
  return {
    calls,
    info: (...args) => calls.push({ level: 'info', args }),
    warn: (...args) => calls.push({ level: 'warn', args }),
    error: (...args) => calls.push({ level: 'error', args }),
    debug: (...args) => calls.push({ level: 'debug', args }),
  };
}

describe('auto-check-out job settings', () => {
  it('UC 2.21: is named auto-check-out', () => {
    assert.equal(job.name, 'auto-check-out');
  });

  it('UC 2.21: runs every minute because each branch has its own closing time', () => {
    assert.equal(job.schedule, '* * * * *');
  });

  it('UC 2.21: runs once at start-up to close check-ins left open while the API was stopped', () => {
    assert.equal(job.runOnStart, true);
  });

  it('UC 2.21: does not retry because the next minute is the retry', () => {
    assert.equal(job.retry, false);
  });
});

describe('auto-check-out job run', () => {
  afterEach(() => restoreFakes());

  it('UC 2.21: run calls autoCheckOutAtClosing once and returns the number of closed check-ins', async () => {
    let calls = 0;
    useFakes(checkInService, {
      autoCheckOutAtClosing: async (...args) => {
        calls += 1;
        assert.equal(args.length, 0);
        return 3;
      },
    });
    const logger = fakeLogger();

    const result = await job.run({ logger });

    assert.equal(calls, 1);
    assert.deepEqual(result, { closed: 3 });
  });

  it('UC 2.21: run logs the closed count when at least one check-in was closed', async () => {
    useFakes(checkInService, { autoCheckOutAtClosing: async () => 2 });
    const logger = fakeLogger();

    await job.run({ logger });

    assert.equal(logger.calls.length, 1);
    assert.equal(logger.calls[0].level, 'info');
    assert.deepEqual(logger.calls[0].args[0], { closed: 2 });
    assert.equal(typeof logger.calls[0].args[1], 'string');
  });

  it('UC 2.21: run changes nothing and logs nothing when no branch has just closed', async () => {
    useFakes(checkInService, { autoCheckOutAtClosing: async () => 0 });
    const logger = fakeLogger();

    const result = await job.run({ logger });

    assert.deepEqual(result, { closed: 0 });
    assert.equal(logger.calls.length, 0);
  });

  it('UC 2.21: run passes a database error from the service on to the scheduler', async () => {
    useFakes(checkInService, {
      autoCheckOutAtClosing: async () => {
        throw dbError(1205);
      },
    });
    const logger = fakeLogger();

    await rejectsWith(job.run({ logger }), 503, 'SERVICE_UNAVAILABLE');
    assert.equal(logger.calls.length, 0);
  });

  it('UC 2.21: run passes a business rule error from the procedure on to the scheduler', async () => {
    useFakes(checkInService, {
      autoCheckOutAtClosing: async () => {
        throw dbError(50000);
      },
    });

    await rejectsWith(job.run({ logger: fakeLogger() }), 409, 'BUSINESS_RULE_VIOLATION');
  });

  it('UC 2.21: run closes the open check-ins at the current clock time without a transaction', async () => {
    const fixedNow = at('2026-11-15 22:01');
    const received = [];
    useFakes(clock, { now: () => fixedNow });
    useFakes(checkInRepository, {
      closeOpenCheckInsAtClosing: async (ex, now) => {
        received.push({ ex, now });
        return 5;
      },
    });
    const logger = fakeLogger();

    const result = await job.run({ logger });

    assert.equal(received.length, 1);
    assert.equal(received[0].ex, null);
    assert.equal(received[0].now, fixedNow);
    assert.deepEqual(result, { closed: 5 });
    assert.deepEqual(logger.calls[0].args[0], { closed: 5 });
  });
});
