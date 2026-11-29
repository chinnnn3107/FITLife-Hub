'use strict';
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('./helpers');
const { describe, it, beforeEach } = require('node:test');
const timeSlotService = require('../src/modules/timeSlot/timeSlot.service');
const timeSlotRepository = require('../src/modules/timeSlot/timeSlot.repository');
const unitOfWork = require('../src/db/unitOfWork');

/** Gives the real time-slot service the in-memory repository and transaction of a test. */
function createTimeSlotService({ repo, withTransaction }) {
  restoreFakes();
  useFakes(timeSlotRepository, repo);
  useFakes(unitOfWork, { withTransaction });
  return timeSlotService;
}

/** In-memory TIME_SLOT: slot 2 is used by an appointment (IsUsed), so it cannot change. */
function createFakeRepo() {
  const db = {
    slots: [
      { TimeSlotID: 1, StartTime: '06:00', EndTime: '07:00', IsUsed: false },
      { TimeSlotID: 2, StartTime: '07:00', EndTime: '08:00', IsUsed: true },
      { TimeSlotID: 3, StartTime: '08:00', EndTime: '09:00', IsUsed: false },
    ],
  };
  const others = (excludeId) => db.slots.filter((s) => s.TimeSlotID !== (excludeId ?? 0));
  const repo = {
    async findTimeSlotById(_ex, id) {
      return db.slots.find((s) => s.TimeSlotID === id) || null;
    },
    async findTimeSlotByStart(_ex, start, excludeId) {
      return others(excludeId).find((s) => s.StartTime === start) || null;
    },
    async findOverlappingTimeSlot(_ex, start, end, excludeId) {
      return others(excludeId).find((s) => s.StartTime < end && start < s.EndTime) || null;
    },
    async insertTimeSlot(_ex, { startTime, endTime }) {
      const id = Math.max(...db.slots.map((s) => s.TimeSlotID)) + 1;
      db.slots.push({ TimeSlotID: id, StartTime: startTime, EndTime: endTime, IsUsed: false });
      return id;
    },
    async updateTimeSlot(_ex, id, { startTime, endTime }) {
      const row = db.slots.find((s) => s.TimeSlotID === id);
      row.StartTime = startTime;
      row.EndTime = endTime;
      return 1;
    },
    async deleteTimeSlot(_ex, id) {
      db.slots = db.slots.filter((s) => s.TimeSlotID !== id);
      return 1;
    },
  };
  return { db, repo };
}

describe('Time slot service (UC 2.24, OCC-01)', () => {
  let fake;
  let service;

  beforeEach(() => {
    fake = createFakeRepo();
    service = createTimeSlotService({ repo: fake.repo, withTransaction: fakeTransaction });
  });

  it('TC-SLOT-01 the Admin creates a one-hour slot; it starts unused', async () => {
    const slot = await service.createTimeSlot({ startTime: '09:00', endTime: '10:00' });
    assert.deepEqual(slot, { timeSlotId: 4, startTime: '09:00', endTime: '10:00', isUsed: false });
  });

  it('TC-SLOT-02 the start must be before the end and the slot lasts exactly one hour (422)', async () => {
    await rejectsWith(service.createTimeSlot({ startTime: '10:00', endTime: '10:00' }), 422, 'VALIDATION_ERROR');
    await rejectsWith(service.createTimeSlot({ startTime: '11:00', endTime: '10:00' }), 422, 'VALIDATION_ERROR');
    await rejectsWith(service.createTimeSlot({ startTime: '10:00', endTime: '11:30' }), 422, 'VALIDATION_ERROR');
    await rejectsWith(service.createTimeSlot({ startTime: '10:00', endTime: '10:30' }), 422, 'VALIDATION_ERROR');
    assert.equal(fake.db.slots.length, 3, 'nothing is saved after a validation failure');
  });

  it('TC-SLOT-03 a second slot with the same start time is 409 DUPLICATE_VALUE on startTime', async () => {
    await assert.rejects(service.createTimeSlot({ startTime: '06:00', endTime: '07:00' }), (err) => {
      assert.equal(err.status, 409);
      assert.equal(err.code, 'DUPLICATE_VALUE');
      assert.deepEqual(err.details, [{ field: 'startTime', code: 'DUPLICATE_VALUE' }]);
      return true;
    });
  });

  it('TC-SLOT-04 a slot that overlaps another is 409 TIME_SLOT_OVERLAP; slots that only touch are allowed', async () => {
    await rejectsWith(service.createTimeSlot({ startTime: '06:30', endTime: '07:30' }), 409, 'TIME_SLOT_OVERLAP');
    await rejectsWith(service.createTimeSlot({ startTime: '07:30', endTime: '08:30' }), 409, 'TIME_SLOT_OVERLAP');
    const touching = await service.createTimeSlot({ startTime: '09:00', endTime: '10:00' });
    assert.equal(touching.startTime, '09:00');
  });

  it('TC-SLOT-05 PATCH changes an unused slot; a field that is not sent keeps its value', async () => {
    const moved = await service.updateTimeSlot(1, { startTime: '05:00', endTime: '06:00' });
    assert.deepEqual([moved.startTime, moved.endTime], ['05:00', '06:00']);
    // Only the start is sent: the stored end time (06:00 here) no longer makes a one-hour slot.
    await rejectsWith(service.updateTimeSlot(1, { startTime: '05:30' }), 422, 'VALIDATION_ERROR');
  });

  it('TC-SLOT-06 a slot used by an appointment, a group session or a request cannot change (409 IN_USE)', async () => {
    await rejectsWith(service.updateTimeSlot(2, { startTime: '12:00', endTime: '13:00' }), 409, 'IN_USE');
    assert.deepEqual(
      [fake.db.slots[1].StartTime, fake.db.slots[1].EndTime],
      ['07:00', '08:00'],
      'the used slot keeps its times',
    );
  });

  it('TC-SLOT-07 PATCH checks the other slots only; a slot may keep its own times', async () => {
    await rejectsWith(service.updateTimeSlot(1, { startTime: '08:00', endTime: '09:00' }), 409, 'DUPLICATE_VALUE');
    await rejectsWith(service.updateTimeSlot(1, { startTime: '07:30', endTime: '08:30' }), 409, 'TIME_SLOT_OVERLAP');
    const same = await service.updateTimeSlot(1, { startTime: '06:00', endTime: '07:00' });
    assert.equal(same.timeSlotId, 1);
  });

  it('TC-SLOT-08 an unknown slot is 404 for PATCH and DELETE', async () => {
    await rejectsWith(service.updateTimeSlot(99, { startTime: '12:00', endTime: '13:00' }), 404, 'NOT_FOUND');
    await rejectsWith(service.deleteTimeSlot(99), 404, 'NOT_FOUND');
  });

  it('TC-SLOT-09 DELETE removes an unused slot and refuses a used one (409 IN_USE)', async () => {
    await service.deleteTimeSlot(3);
    assert.deepEqual(
      fake.db.slots.map((s) => s.TimeSlotID),
      [1, 2],
    );
    await rejectsWith(service.deleteTimeSlot(2), 409, 'IN_USE');
    assert.equal(fake.db.slots.length, 2, 'the used slot is still there');
  });

  it('TC-SLOT-10 database errors of two requests at the same time become the contract errors', async () => {
    const failWith = (number) =>
      createTimeSlotService({
        repo: fake.repo,
        withTransaction: async () => {
          throw dbError(number);
        },
      });
    await rejectsWith(failWith(50024).createTimeSlot({ startTime: '09:00', endTime: '10:00' }), 409, 'TIME_SLOT_OVERLAP');
    await rejectsWith(failWith(2601).createTimeSlot({ startTime: '09:00', endTime: '10:00' }), 409, 'DUPLICATE_VALUE');
    await rejectsWith(failWith(50023).updateTimeSlot(1, { startTime: '05:00', endTime: '06:00' }), 409, 'IN_USE');
    await rejectsWith(failWith(547).deleteTimeSlot(1), 409, 'IN_USE');
  });
});
