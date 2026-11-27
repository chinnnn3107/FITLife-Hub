'use strict';
// Freed-slot notification (UC 2.48, REQ-05): a cancelled slot is emailed to the members who asked for it,
// and a slot whose email fails stays queued for the next minute.
const { test } = require('node:test');
const assert = require('node:assert/strict');
Object.assign(process.env, { NODE_ENV: 'test', DB_SERVER: 'unused', DB_USER: 'unused', DB_PASSWORD: 'unused', JWT_SECRET: 'freed-slots-test-secret-'.repeat(3), LOG_LEVEL: 'silent' });
const freedSlots = require('../../src/modules/booking/freedSlots');
const bookingRepository = require('../../src/modules/booking/booking.repository');
const mailService = require('../../src/modules/identity/mailService');

const logger = { error() {} };

test('a freed slot is emailed once to every member with a matching request; a failure is retried', async (t) => {
  const sentTo = [];
  let failNext = true;
  t.mock.method(bookingRepository, 'findRequestsToNotify', async (_tx, slot) => {
    assert.deepEqual(slot, { date: '2026-12-01', timeSlotId: 12, branchId: 2 });
    return [
      { email: 'a@test', fullName: 'A', date: '2026-12-01', startTime: '17:00', endTime: '18:00' },
      { email: 'b@test', fullName: 'B', date: '2026-12-01', startTime: '17:00', endTime: '18:00' },
    ];
  });
  t.mock.method(mailService, 'sendFreedSlot', async (mail) => {
    if (failNext) {
      failNext = false;
      throw new Error('SMTP down');
    }
    assert.equal(mail.trainerName, 'James Parker', 'the email names the PT');
    assert.equal(mail.branchName, 'FITLife Thu Duc', 'the email names the branch');
    sentTo.push(mail.to);
  });

  freedSlots.queueFreedSlot({ date: '2026-12-01', timeSlotId: 12, branchId: 2, trainerName: 'James Parker', branchName: 'FITLife Thu Duc' });
  assert.equal(await freedSlots.sendQueuedSlots(logger), 0, 'the first email failed: the slot stays queued');
  assert.equal(await freedSlots.sendQueuedSlots(logger), 2);
  assert.deepEqual(sentTo, ['a@test', 'b@test']);
  assert.equal(await freedSlots.sendQueuedSlots(logger), 0, 'nothing left in the queue');
});
