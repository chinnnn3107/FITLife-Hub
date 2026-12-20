'use strict';
// Unit tests for src/modules/timeSlot/timeSlot.service.js (UC 2.24, API Contract v1.2 Section 4.2, OCC-01).
const { describe, it, afterEach } = require('node:test');
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');

// The repository destructures query() of db/unitOfWork when it loads. Put a guard in its place first, so a
// repository function that is not faked fails at once and never opens a real SQL Server connection.
const unitOfWork = require('../../../src/db/unitOfWork');
unitOfWork.query = async () => {
  throw new Error('No real database in unit tests: fake the repository function.');
};

const timeSlotRepository = require('../../../src/modules/timeSlot/timeSlot.repository');
const timeSlotService = require('../../../src/modules/timeSlot/timeSlot.service');

const TX = { fake: 'tx' };

function row(id, start, end, isUsed = 0) {
  return { TimeSlotID: id, StartTime: start, EndTime: end, IsUsed: isUsed };
}

/**
 * Fakes the repository with an in-memory list of rows and records every call.
 * options: byStart / overlapping = the row the duplicate and overlap lookups return (default none).
 */
function fakeRepository(rows, options = {}) {
  const calls = { findById: [], byStart: [], overlapping: [], insert: [], update: [], remove: [] };
  const store = new Map(rows.map((r) => [r.TimeSlotID, { ...r }]));
  let nextId = options.nextId ?? 100;
  useFakes(unitOfWork, { withTransaction: fakeTransaction });
  useFakes(timeSlotRepository, {
    findTimeSlotById: async (ex, id) => {
      calls.findById.push([ex, id]);
      return store.has(id) ? { ...store.get(id) } : null;
    },
    findTimeSlotByStart: async (ex, start, excludeId) => {
      calls.byStart.push([ex, start, excludeId]);
      return options.byStart ?? null;
    },
    findOverlappingTimeSlot: async (ex, start, end, excludeId) => {
      calls.overlapping.push([ex, start, end, excludeId]);
      return options.overlapping ?? null;
    },
    insertTimeSlot: async (ex, data) => {
      calls.insert.push([ex, data]);
      if (options.insertError) throw options.insertError;
      const id = nextId++;
      store.set(id, row(id, data.startTime, data.endTime, 0));
      return id;
    },
    updateTimeSlot: async (ex, id, data) => {
      calls.update.push([ex, id, data]);
      if (options.updateError) throw options.updateError;
      store.set(id, { ...store.get(id), StartTime: data.startTime, EndTime: data.endTime });
      return 1;
    },
    deleteTimeSlot: async (ex, id) => {
      calls.remove.push([ex, id]);
      if (options.deleteError) throw options.deleteError;
      store.delete(id);
      return 1;
    },
  });
  return calls;
}

async function rejectsWithField(promise, status, code, field, fieldCode) {
  await assert.rejects(promise, (err) => {
    assert.equal(err.name, 'AppError');
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    assert.ok(Array.isArray(err.details), 'expected field details');
    assert.equal(err.details[0].field, field);
    assert.equal(err.details[0].code, fieldCode);
    return true;
  });
}

afterEach(() => restoreFakes());

describe('createTimeSlot', () => {
  it('UC 2.24: checks the start time and the overlap in the transaction without excluding a slot', async () => {
    const calls = fakeRepository([]);
    await timeSlotService.createTimeSlot({ startTime: '10:00', endTime: '11:00' });
    assert.deepEqual(calls.byStart, [[TX, '10:00', null]]);
    assert.deepEqual(calls.overlapping, [[TX, '10:00', '11:00', null]]);
  });

  it('UC 2.24: reads the new slot again from the pool after the commit', async () => {
    const calls = fakeRepository([], { nextId: 12 });
    await timeSlotService.createTimeSlot({ startTime: '13:00', endTime: '14:00' });
    assert.deepEqual(calls.findById, [[null, 12]]);
  });

  it('UC 2.24: counts the minutes when it checks the one-hour rule', async () => {
    fakeRepository([], { nextId: 3 });
    const result = await timeSlotService.createTimeSlot({ startTime: '08:30', endTime: '09:30' });
    assert.equal(result.startTime, '08:30');
    assert.equal(result.endTime, '09:30');
  });

  it('UC 2.24: turns a unique key error 2627 into 409 DUPLICATE_VALUE', async () => {
    fakeRepository([], { insertError: dbError(2627) });
    await rejectsWith(timeSlotService.createTimeSlot({ startTime: '08:00', endTime: '09:00' }), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.24: passes on a database error that has no time slot meaning', async () => {
    fakeRepository([], { insertError: dbError(1205) });
    await rejectsWith(timeSlotService.createTimeSlot({ startTime: '08:00', endTime: '09:00' }), 503, 'SERVICE_UNAVAILABLE');
  });

  it('UC 2.24: passes on an error without a database number unchanged', async () => {
    const boom = new Error('boom');
    fakeRepository([], { insertError: boom });
    await assert.rejects(timeSlotService.createTimeSlot({ startTime: '08:00', endTime: '09:00' }), (err) => err === boom);
  });
});

describe('updateTimeSlot', () => {
  it('UC 2.24: reads the slot in the transaction and again from the pool after the commit', async () => {
    const calls = fakeRepository([row(5, '08:00', '09:00', 0)]);
    await timeSlotService.updateTimeSlot(5, { startTime: '10:00', endTime: '11:00' });
    assert.deepEqual(calls.findById, [[TX, 5], [null, 5]]);
  });

  it('UC 2.24: excludes the slot being changed from the duplicate and overlap checks', async () => {
    const calls = fakeRepository([row(5, '08:00', '09:00', 0)]);
    await timeSlotService.updateTimeSlot(5, { startTime: '08:30', endTime: '09:30' });
    assert.deepEqual(calls.byStart, [[TX, '08:30', 5]]);
    assert.deepEqual(calls.overlapping, [[TX, '08:30', '09:30', 5]]);
  });

  it('UC 2.24: keeps the stored times when no field is sent', async () => {
    const calls = fakeRepository([row(5, '08:00', '09:00', 0)]);
    await timeSlotService.updateTimeSlot(5, {});
    assert.deepEqual(calls.update, [[TX, 5, { startTime: '08:00', endTime: '09:00' }]]);
  });

  it('UC 2.24: keeps the stored time for a field sent as null', async () => {
    const calls = fakeRepository([row(5, '08:00', '09:00', 0)]);
    await timeSlotService.updateTimeSlot(5, { startTime: null, endTime: null });
    assert.deepEqual(calls.update, [[TX, 5, { startTime: '08:00', endTime: '09:00' }]]);
  });

  it('UC 2.24: checks the one-hour rule with the stored start time when only endTime is sent', async () => {
    const calls = fakeRepository([row(5, '08:00', '09:00', 0)]);
    await rejectsWithField(
      timeSlotService.updateTimeSlot(5, { endTime: '10:00' }),
      422, 'VALIDATION_ERROR', 'endTime', 'OUT_OF_RANGE',
    );
    assert.equal(calls.update.length, 0);
  });

  it('UC 2.24: checks the order with the stored end time when only startTime is sent', async () => {
    fakeRepository([row(5, '08:00', '09:00', 0)]);
    await rejectsWithField(
      timeSlotService.updateTimeSlot(5, { startTime: '09:30' }),
      422, 'VALIDATION_ERROR', 'endTime', 'OUT_OF_RANGE',
    );
  });

  it('UC 2.24: rejects a slot in use before it checks the new times', async () => {
    fakeRepository([row(5, '08:00', '09:00', true)]);
    await rejectsWith(timeSlotService.updateTimeSlot(5, { startTime: '10:00', endTime: '09:00' }), 409, 'IN_USE');
  });

  it('UC 2.24: turns the overlap trigger error 50024 into 409 TIME_SLOT_OVERLAP', async () => {
    fakeRepository([row(5, '08:00', '09:00', 0)], { updateError: dbError(50024) });
    await rejectsWith(timeSlotService.updateTimeSlot(5, { startTime: '10:00', endTime: '11:00' }), 409, 'TIME_SLOT_OVERLAP');
  });

  it('UC 2.24: turns a unique index error 2601 into 409 DUPLICATE_VALUE', async () => {
    fakeRepository([row(5, '08:00', '09:00', 0)], { updateError: dbError(2601) });
    await rejectsWith(timeSlotService.updateTimeSlot(5, { startTime: '10:00', endTime: '11:00' }), 409, 'DUPLICATE_VALUE');
  });
});

describe('deleteTimeSlot', () => {
  it('UC 2.24: turns the guard trigger error 50023 into 409 IN_USE', async () => {
    fakeRepository([row(5, '08:00', '09:00', 0)], { deleteError: dbError(50023) });
    await rejectsWith(timeSlotService.deleteTimeSlot(5), 409, 'IN_USE');
  });

  it('UC 2.24: passes on a deadlock error as 503 SERVICE_UNAVAILABLE', async () => {
    fakeRepository([row(5, '08:00', '09:00', 0)], { deleteError: dbError(1205) });
    await rejectsWith(timeSlotService.deleteTimeSlot(5), 503, 'SERVICE_UNAVAILABLE');
  });
});
