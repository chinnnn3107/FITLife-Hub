'use strict';
// Unit tests of jobs/freed-slot-notification.job.js (S5-18, SCRUM-149): the Scheduler job of UC 2.48 (REQ-05).
const { assert, useFakes, restoreFakes } = require('../../helpers');
const { describe, it, afterEach } = require('node:test');
const bookingRepository = require('../../../src/modules/booking/booking.repository');
const mailService = require('../../../src/modules/identity/mailService');
const freedSlots = require('../../../src/modules/booking/freedSlots');
const job = require('../../../src/jobs/freed-slot-notification.job');

const SLOT = { date: '2026-12-21', timeSlotId: 3, branchId: 1, trainerName: 'Hà', branchName: 'Thảo Điền' };
const quietLogger = () => {
  const lines = [];
  return { lines, info: (...a) => lines.push(['info', ...a]), error: (...a) => lines.push(['error', ...a]) };
};

afterEach(() => restoreFakes());

describe('freed slot notification job (UC 2.48, F3)', () => {
  it('the job runs every minute, not on start, and logs only when emails were sent', async () => {
    assert.equal(job.name, 'freed-slot-notification');
    assert.equal(job.schedule, '* * * * *');
    assert.equal(job.runOnStart, false);
    assert.equal(job.retry, false);

    const idle = quietLogger();
    useFakes(bookingRepository, { findRequestsToNotify: async () => [] });
    assert.deepEqual(await job.run({ logger: idle }), { sent: 0 });
    assert.equal(idle.lines.length, 0);

    useFakes(bookingRepository, { findRequestsToNotify: async () => [{ email: 'a@example.com' }, { email: 'b@example.com' }] });
    useFakes(mailService, { sendFreedSlot: async () => {} });
    freedSlots.queueFreedSlot(SLOT);
    const busy = quietLogger();
    assert.deepEqual(await job.run({ logger: busy }), { sent: 2 });
    assert.deepEqual(busy.lines[0].slice(0, 2), ['info', { sent: 2 }]);
  });
});
