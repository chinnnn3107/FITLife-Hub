'use strict';
// Unit tests of modules/timeSlot/timeSlot.repository.js (S5-18, SCRUM-149). query() is replaced before the
// repository loads, so no SQL Server is used: the tests check the parameters and the returned values.
const { assert } = require('../../helpers');
const { describe, it, beforeEach } = require('node:test');
const unitOfWork = require('../../../src/db/unitOfWork');

let calls;
let results;
unitOfWork.query = async (executor, text, params) => {
  calls.push({ executor, text, params: params || {} });
  return results.shift() || { recordset: [], rowsAffected: [0] };
};
const repo = require('../../../src/modules/timeSlot/timeSlot.repository');

const TX = { fake: 'tx' };
const value = (call, name) => call.params[name][1];

beforeEach(() => {
  calls = [];
  results = [];
});

describe('time slot repository (UC 2.24, OCC-01)', () => {
  it('findTimeSlotById returns the row with IsUsed, or null', async () => {
    results.push({ recordset: [{ TimeSlotID: 2, StartTime: '07:00', EndTime: '08:00', IsUsed: true }] });
    assert.deepEqual(await repo.findTimeSlotById(null, 2), { TimeSlotID: 2, StartTime: '07:00', EndTime: '08:00', IsUsed: true });
    assert.equal(value(calls[0], 'id'), 2);
    assert.match(calls[0].text, /IsUsed/);
    assert.equal(await repo.findTimeSlotById(TX, 99), null);
    assert.equal(calls[1].executor, TX);
  });

  it('findTimeSlotByStart: excludeId defaults to 0 so a new slot is compared with every slot', async () => {
    assert.equal(await repo.findTimeSlotByStart(TX, '08:00'), null);
    assert.equal(value(calls[0], 'start'), '08:00');
    assert.equal(value(calls[0], 'excludeId'), 0);
    results.push({ recordset: [{ TimeSlotID: 3 }] });
    assert.deepEqual(await repo.findTimeSlotByStart(TX, '08:00', 5), { TimeSlotID: 3 });
    assert.equal(value(calls[1], 'excludeId'), 5);
  });

  it('OCC-01: findOverlappingTimeSlot uses strict comparisons, so slots that only touch do not overlap', async () => {
    assert.equal(await repo.findOverlappingTimeSlot(TX, '08:30', '09:30'), null);
    const call = calls[0];
    assert.deepEqual([value(call, 'start'), value(call, 'end'), value(call, 'excludeId')], ['08:30', '09:30', 0]);
    assert.match(call.text, /t\.StartTime < CAST\(@end AS TIME\(0\)\)/);
    assert.match(call.text, /CAST\(@start AS TIME\(0\)\) < t\.EndTime/);
    results.push({ recordset: [{ TimeSlotID: 3 }] });
    assert.deepEqual(await repo.findOverlappingTimeSlot(TX, '08:30', '09:30', 4), { TimeSlotID: 3 });
    assert.equal(value(calls[1], 'excludeId'), 4);
  });

  it('insertTimeSlot reads the new id with SCOPE_IDENTITY (the table has a trigger)', async () => {
    results.push({ recordset: [{ TimeSlotID: 9 }] });
    assert.equal(await repo.insertTimeSlot(TX, { startTime: '20:00', endTime: '21:00' }), 9);
    assert.match(calls[0].text, /SCOPE_IDENTITY/);
    assert.doesNotMatch(calls[0].text, /OUTPUT/);
    assert.deepEqual([value(calls[0], 'start'), value(calls[0], 'end')], ['20:00', '21:00']);
  });

  it('updateTimeSlot and deleteTimeSlot return the number of rows changed', async () => {
    results.push({ rowsAffected: [1] }, { rowsAffected: [0] });
    assert.equal(await repo.updateTimeSlot(TX, 9, { startTime: '21:00', endTime: '22:00' }), 1);
    assert.deepEqual([value(calls[0], 'id'), value(calls[0], 'start'), value(calls[0], 'end')], [9, '21:00', '22:00']);
    assert.equal(await repo.deleteTimeSlot(TX, 9), 0);
    assert.equal(value(calls[1], 'id'), 9);
    assert.match(calls[1].text, /DELETE FROM dbo\.TIME_SLOT/);
  });
});
