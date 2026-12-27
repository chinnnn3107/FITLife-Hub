'use strict';
// S5-05 (SCRUM-114): the loyalty year close job of UC 2.41 without a database.
// The S4-11D cases TC-UC2.41-01 and TC-UC2.41-08 were Blocked because they need the server date moved and the
// database stopped. Here the clock is a fake (shared/clock.js) and the failure is a fake repository error.
// The tier rules of the procedure itself are checked on a real database by
// tests/integration/loyalty-year.integration.test.js (npm run test:sql).
const { assert, useFakes, restoreFakes } = require('./helpers');
const { describe, it, before, after, afterEach, mock } = require('node:test');
const app = require('../src/app');
const tokenService = require('../src/modules/identity/tokenService');
const identityRepository = require('../src/modules/identity/identity.repository');
const loyaltyService = require('../src/modules/sales/loyalty.service');
const loyaltyRepository = require('../src/modules/sales/loyalty.repository');
const unitOfWork = require('../src/db/unitOfWork');
const clock = require('../src/shared/clock');
const scheduler = require('../src/jobs/scheduler');
const loyaltyJob = require('../src/jobs/loyalty-cycle.job');

/** In-memory members { id: { points, year } }; applyYearStart counts each member it processes. */
function fakeMembers(members) {
  const processed = [];
  useFakes(loyaltyRepository, {
    countMembersBeforeYear: async (_ex, year) => Object.values(members).filter((m) => m.year < year).length,
    applyYearStart: async (_ex, year) => {
      for (const [id, m] of Object.entries(members)) {
        if (m.year < year) {
          m.points = 0;
          m.year = year;
          processed.push(Number(id));
        }
      }
    },
  });
  useFakes(unitOfWork, { withTransaction: async (work) => work({ fake: 'tx' }) });
  return processed;
}

const setNow = (iso) => useFakes(clock, { now: () => new Date(iso) });

describe('Loyalty year close job (UC 2.41)', () => {
  afterEach(() => restoreFakes());

  it('TC-UC2.41-01 the job is scheduled for 00:05 on 1 January only, and runs at start-up', () => {
    assert.equal(loyaltyJob.schedule, '5 0 1 1 *');
    assert.equal(loyaltyJob.runOnStart, true);
    assert.equal(loyaltyJob.retry, true);
    assert.ok(scheduler.JOBS.includes(loyaltyJob));
  });

  it('TC-UC2.41-01 on 31/12/2026 nobody is processed (points year 2026 stays)', async () => {
    const members = { 1: { points: 138, year: 2026 }, 2: { points: 40, year: 2026 } };
    const processed = fakeMembers(members);
    setNow('2026-12-31T23:59:00');
    assert.deepEqual(await loyaltyService.closeLoyaltyYear(), { year: 2026, processed: 0 });
    assert.deepEqual(processed, []);
    assert.deepEqual(members[1], { points: 138, year: 2026 });
  });

  it('TC-UC2.41-03 on 01/01/2027 every member of 2026 is processed once', async () => {
    const members = { 1: { points: 138, year: 2026 }, 2: { points: 40, year: 2026 }, 10: { points: 9, year: 2027 } };
    const processed = fakeMembers(members);
    setNow('2027-01-01T00:05:00');
    assert.deepEqual(await loyaltyService.closeLoyaltyYear(), { year: 2027, processed: 2 });
    assert.deepEqual(processed, [1, 2], 'member 10 was already closed by an invoice of 2027 (AF1)');
  });

  it('TC-UC2.41-07 a second run processes nobody and keeps the points of 2027 (AF2)', async () => {
    const members = { 1: { points: 0, year: 2026 } };
    const processed = fakeMembers(members);
    setNow('2027-01-01T00:05:00');
    await loyaltyService.closeLoyaltyYear();
    members[1].points = 9; // an invoice after the job
    assert.deepEqual(await loyaltyService.closeLoyaltyYear(), { year: 2027, processed: 0 });
    assert.deepEqual(processed, [1]);
    assert.equal(members[1].points, 9);
  });

  it('TC-UC2.41-08 a failed run is logged and retried; the retry completes', async () => {
    const members = { 1: { points: 9, year: 2027 }, 2: { points: 0, year: 2027 } };
    fakeMembers(members);
    setNow('2028-01-01T00:05:00');
    let calls = 0;
    const realApply = loyaltyRepository.applyYearStart;
    useFakes(loyaltyRepository, {
      applyYearStart: async (...args) => {
        calls += 1;
        if (calls === 1) throw new Error('database unavailable');
        return realApply(...args);
      },
    });
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      await scheduler.runJob(loyaltyJob);
      assert.equal(calls, 1, 'first run failed');
      assert.equal(members[1].year, 2027, 'nothing changed by the failed run');
      mock.timers.tick(5 * 60 * 1000);
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(calls, 2, 'retried after 5 minutes');
      assert.deepEqual(members[1], { points: 0, year: 2028 });
      assert.deepEqual(members[2], { points: 0, year: 2028 });
    } finally {
      mock.timers.reset();
    }
  });
});

describe('No endpoint starts the loyalty job (TC-UC2.41-01)', () => {
  let server;
  let base;
  const adminToken = tokenService.signAccessToken({ accountId: 6, role: 'ADMIN', personId: 6, branchId: null, passwordHash: 'hash-6' }).accessToken;

  before(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
  });
  after(() => server.close());
  afterEach(() => restoreFakes());

  for (const path of ['/jobs/loyalty-cycle', '/loyalty/close-year', '/member-tiers/close-year']) {
    it(`POST ${path} as Admin is 404`, async () => {
      useFakes(identityRepository, {
        findAccountById: async () => ({
          AccountID: 6, Role: 'Admin', MemberID: null, EmployeeID: 6, FullName: 'Admin', AccountStatus: 'Active',
          EmployeeStatus: 'Working', BranchID: null, BranchName: null, PasswordHash: 'hash-6',
        }),
      });
      const res = await fetch(base + path, { method: 'POST', headers: { Authorization: 'Bearer ' + adminToken } });
      assert.equal(res.status, 404);
    });
  }
});
