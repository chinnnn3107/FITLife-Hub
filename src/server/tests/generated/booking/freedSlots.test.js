'use strict';
// Unit tests of modules/booking/freedSlots.js (S5-18, SCRUM-149):
// the freed slot notification of UC 2.48 (REQ-05). No database and no email server.
const { assert, useFakes, restoreFakes } = require('../../helpers');
const { describe, it, afterEach } = require('node:test');
const bookingRepository = require('../../../src/modules/booking/booking.repository');
const mailService = require('../../../src/modules/identity/mailService');
const freedSlots = require('../../../src/modules/booking/freedSlots');

const SLOT = { date: '2026-12-21', timeSlotId: 3, branchId: 1, trainerName: 'Hà', branchName: 'Thảo Điền', extra: 'dropped' };
const quietLogger = () => {
  const lines = [];
  return { lines, info: (...a) => lines.push(['info', ...a]), error: (...a) => lines.push(['error', ...a]) };
};

afterEach(async () => {
  // Empty the in-memory queue for the next test.
  useFakes(bookingRepository, { findRequestsToNotify: async () => [] });
  await freedSlots.sendQueuedSlots(quietLogger());
  restoreFakes();
});

describe('freed slot notification (UC 2.48, REQ-05)', () => {
  it('REQ-05: an empty queue sends nothing', async () => {
    let asked = 0;
    useFakes(bookingRepository, { findRequestsToNotify: async () => { asked += 1; return []; } });
    assert.equal(await freedSlots.sendQueuedSlots(quietLogger()), 0);
    assert.equal(asked, 0);
  });

  it('REQ-05: a queued slot is looked up by date, slot and branch; only the known fields are kept', async () => {
    let asked;
    const mails = [];
    useFakes(bookingRepository, { findRequestsToNotify: async (_ex, slot) => {
      asked = slot;
      return [{ email: 'a@example.com', fullName: 'A', date: '2026-12-21', startTime: '08:00', endTime: '09:00' }];
    } });
    useFakes(mailService, { sendFreedSlot: async (mail) => mails.push(mail) });
    freedSlots.queueFreedSlot(SLOT);
    assert.equal(await freedSlots.sendQueuedSlots(quietLogger()), 1);
    assert.deepEqual(asked, { date: '2026-12-21', timeSlotId: 3, branchId: 1 });
    assert.deepEqual(mails, [{
      to: 'a@example.com', fullName: 'A', date: '2026-12-21', startTime: '08:00', endTime: '09:00', trainerName: 'Hà', branchName: 'Thảo Điền',
    }]);
  });

  it('REQ-05: a slot with no matching request sends no email and leaves the queue', async () => {
    useFakes(bookingRepository, { findRequestsToNotify: async () => [] });
    freedSlots.queueFreedSlot(SLOT);
    assert.equal(await freedSlots.sendQueuedSlots(quietLogger()), 0);
    assert.equal(await freedSlots.sendQueuedSlots(quietLogger()), 0);
  });

  it('REQ-05: a failed lookup is logged and the slot is tried again next minute', async () => {
    let attempts = 0;
    useFakes(bookingRepository, { findRequestsToNotify: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('database down');
      return [{ email: 'a@example.com' }];
    } });
    useFakes(mailService, { sendFreedSlot: async () => {} });
    const logger = quietLogger();
    freedSlots.queueFreedSlot(SLOT);
    assert.equal(await freedSlots.sendQueuedSlots(logger), 0);
    assert.equal(logger.lines[0][0], 'error');
    assert.equal(await freedSlots.sendQueuedSlots(logger), 1);
    assert.equal(attempts, 2);
  });
});
