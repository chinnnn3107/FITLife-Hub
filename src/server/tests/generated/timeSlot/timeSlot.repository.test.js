'use strict';
const { assert, fakeTransaction, rejectsWith, dbError, restoreFakes } = require('../../helpers');
const { describe, it, beforeEach, afterEach, after } = require('node:test');

const { sql } = require('../../../src/db/pool');
const unitOfWork = require('../../../src/db/unitOfWork');

// timeSlot.repository destructures `query` when it loads, so replace it on the exports first.
const realQuery = unitOfWork.query;
let calls = [];
let responses = [];
unitOfWork.query = async (ex, text, params) => {
  calls.push({ ex, text, params });
  const next = responses.shift();
  if (next instanceof Error) throw next;
  if (typeof next === 'function') return next(ex, text, params);
  return next || { recordset: [], rowsAffected: [0] };
};

const repo = require('../../../src/modules/timeSlot/timeSlot.repository');

const TX = { fake: 'tx' };
const reply = (...r) => {
  responses.push(...r);
};
const rows = (recordset) => ({ recordset, rowsAffected: [recordset.length] });
const affected = (n) => ({ recordset: [], rowsAffected: [n] });

const slot = (over = {}) => ({ TimeSlotID: 3, StartTime: '09:00', EndTime: '10:00', IsUsed: false, ...over });

beforeEach(() => {
  calls = [];
  responses = [];
});

afterEach(() => {
  restoreFakes();
});

after(() => {
  unitOfWork.query = realQuery;
});

describe('findTimeSlotById', () => {
  it('UC 2.24: findTimeSlotById returns the first row', async () => {
    const data = slot({ IsUsed: true });
    reply(rows([data]));
    const result = await repo.findTimeSlotById(null, 3);
    assert.deepEqual(result, data);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].ex, null);
  });

  it('UC 2.24: findTimeSlotById passes the id as an Int parameter', async () => {
    reply(rows([]));
    await repo.findTimeSlotById(null, 7);
    assert.deepEqual(calls[0].params, { id: [sql.Int, 7] });
    assert.match(calls[0].text, /WHERE t\.TimeSlotID = @id/);
  });

  it('UC 2.24: findTimeSlotById returns times as HH:mm strings and the IsUsed flag', async () => {
    reply(rows([]));
    await repo.findTimeSlotById(null, 1);
    assert.match(calls[0].text, /CONVERT\(VARCHAR\(5\), t\.StartTime, 108\)/);
    assert.match(calls[0].text, /CONVERT\(VARCHAR\(5\), t\.EndTime, 108\)/);
    assert.match(calls[0].text, /IsUsed/);
  });

  it('UC 2.24: IsUsed counts PT appointments, booking requests and group sessions (OCC-01)', async () => {
    reply(rows([]));
    await repo.findTimeSlotById(null, 1);
    assert.match(calls[0].text, /PT_APPOINTMENT/);
    assert.match(calls[0].text, /BOOKING_REQUEST/);
    assert.match(calls[0].text, /GROUP_SESSION/);
  });

  it('UC 2.24: findTimeSlotById returns null when no slot is found', async () => {
    reply(rows([]));
    assert.equal(await repo.findTimeSlotById(null, 99), null);
  });

  it('UC 2.24: findTimeSlotById passes the transaction to query', async () => {
    reply(rows([slot()]));
    await fakeTransaction((tx) => repo.findTimeSlotById(tx, 3));
    assert.deepEqual(calls[0].ex, TX);
  });

  it('UC 2.24: findTimeSlotById rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.findTimeSlotById(null, 3), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findTimeSlotByStart', () => {
  it('UC 2.24: findTimeSlotByStart returns the slot with the same start time', async () => {
    const data = slot();
    reply(rows([data]));
    const result = await repo.findTimeSlotByStart(null, '09:00');
    assert.deepEqual(result, data);
  });

  it('UC 2.24: findTimeSlotByStart passes the start time and excludeId 0 when no id is excluded', async () => {
    reply(rows([]));
    await repo.findTimeSlotByStart(null, '09:00');
    assert.deepEqual(calls[0].params, {
      start: [sql.VarChar(5), '09:00'],
      excludeId: [sql.Int, 0],
    });
  });

  it('UC 2.24: findTimeSlotByStart treats an explicit null excludeId as 0', async () => {
    reply(rows([]));
    await repo.findTimeSlotByStart(null, '09:00', null);
    assert.deepEqual(calls[0].params.excludeId, [sql.Int, 0]);
  });

  it('UC 2.24: findTimeSlotByStart excludes the slot being edited', async () => {
    reply(rows([]));
    await repo.findTimeSlotByStart(null, '09:00', 5);
    assert.deepEqual(calls[0].params.excludeId, [sql.Int, 5]);
    assert.match(calls[0].text, /t\.TimeSlotID <> @excludeId/);
    assert.match(calls[0].text, /t\.StartTime = CAST\(@start AS TIME\(0\)\)/);
  });

  it('UC 2.24: findTimeSlotByStart returns null when no other slot starts at that time', async () => {
    reply(rows([]));
    assert.equal(await repo.findTimeSlotByStart(null, '11:00'), null);
  });

  it('UC 2.24: findTimeSlotByStart passes the transaction to query', async () => {
    reply(rows([]));
    await fakeTransaction((tx) => repo.findTimeSlotByStart(tx, '09:00'));
    assert.deepEqual(calls[0].ex, TX);
  });

  it('UC 2.24: findTimeSlotByStart rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.findTimeSlotByStart(null, '09:00'), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findOverlappingTimeSlot', () => {
  it('UC 2.24: findOverlappingTimeSlot returns the first overlapping slot', async () => {
    const data = slot({ TimeSlotID: 4, StartTime: '09:30', EndTime: '10:30' });
    reply(rows([data, slot()]));
    const result = await repo.findOverlappingTimeSlot(null, '09:00', '10:00');
    assert.deepEqual(result, data);
  });

  it('UC 2.24: findOverlappingTimeSlot passes start, end and excludeId 0 by default', async () => {
    reply(rows([]));
    await repo.findOverlappingTimeSlot(null, '09:00', '10:00');
    assert.deepEqual(calls[0].params, {
      start: [sql.VarChar(5), '09:00'],
      end: [sql.VarChar(5), '10:00'],
      excludeId: [sql.Int, 0],
    });
  });

  it('UC 2.24: findOverlappingTimeSlot excludes the slot being edited', async () => {
    reply(rows([]));
    await repo.findOverlappingTimeSlot(null, '09:00', '10:00', 8);
    assert.deepEqual(calls[0].params.excludeId, [sql.Int, 8]);
  });

  it('UC 2.24: slots that only touch do not overlap, so the comparisons are strict (OCC-01)', async () => {
    reply(rows([]));
    await repo.findOverlappingTimeSlot(null, '10:00', '11:00');
    assert.match(calls[0].text, /t\.StartTime < CAST\(@end AS TIME\(0\)\)/);
    assert.match(calls[0].text, /CAST\(@start AS TIME\(0\)\) < t\.EndTime/);
    assert.doesNotMatch(calls[0].text, /<=/);
  });

  it('UC 2.24: findOverlappingTimeSlot returns null when nothing overlaps', async () => {
    reply(rows([]));
    assert.equal(await repo.findOverlappingTimeSlot(null, '10:00', '11:00'), null);
  });

  it('UC 2.24: findOverlappingTimeSlot passes the transaction to query', async () => {
    reply(rows([]));
    await fakeTransaction((tx) => repo.findOverlappingTimeSlot(tx, '09:00', '10:00'));
    assert.deepEqual(calls[0].ex, TX);
  });

  it('UC 2.24: findOverlappingTimeSlot rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.findOverlappingTimeSlot(null, '09:00', '10:00'), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('insertTimeSlot', () => {
  it('UC 2.24: insertTimeSlot returns the new TimeSlotID', async () => {
    reply(rows([{ TimeSlotID: 12 }]));
    const id = await repo.insertTimeSlot(null, { startTime: '06:00', endTime: '07:00' });
    assert.equal(id, 12);
  });

  it('UC 2.24: insertTimeSlot passes start and end as VarChar(5) parameters', async () => {
    reply(rows([{ TimeSlotID: 1 }]));
    await repo.insertTimeSlot(null, { startTime: '06:00', endTime: '07:30' });
    assert.deepEqual(calls[0].params, {
      start: [sql.VarChar(5), '06:00'],
      end: [sql.VarChar(5), '07:30'],
    });
  });

  it('UC 2.24: insertTimeSlot reads the new id with SCOPE_IDENTITY because of the table trigger', async () => {
    reply(rows([{ TimeSlotID: 1 }]));
    await repo.insertTimeSlot(null, { startTime: '06:00', endTime: '07:00' });
    assert.match(calls[0].text, /SCOPE_IDENTITY\(\)/);
    assert.doesNotMatch(calls[0].text, /OUTPUT\s+INSERTED/i);
  });

  it('UC 2.24: insertTimeSlot passes the transaction to query', async () => {
    reply(rows([{ TimeSlotID: 1 }]));
    await fakeTransaction((tx) => repo.insertTimeSlot(tx, { startTime: '06:00', endTime: '07:00' }));
    assert.deepEqual(calls[0].ex, TX);
  });

  it('UC 2.24: insertTimeSlot rethrows a unique violation as 409 DUPLICATE_VALUE', async () => {
    reply(dbError(2627));
    await rejectsWith(
      repo.insertTimeSlot(null, { startTime: '06:00', endTime: '07:00' }),
      409,
      'DUPLICATE_VALUE',
    );
  });

  it('UC 2.24: insertTimeSlot rethrows a trigger THROW as 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(dbError(50000));
    await rejectsWith(
      repo.insertTimeSlot(null, { startTime: '06:00', endTime: '07:00' }),
      409,
      'BUSINESS_RULE_VIOLATION',
    );
  });
});

describe('updateTimeSlot', () => {
  it('UC 2.24: updateTimeSlot returns the number of updated rows', async () => {
    reply(affected(1));
    const n = await repo.updateTimeSlot(null, 3, { startTime: '08:00', endTime: '09:00' });
    assert.equal(n, 1);
  });

  it('UC 2.24: updateTimeSlot passes the id, start and end parameters', async () => {
    reply(affected(1));
    await repo.updateTimeSlot(null, 3, { startTime: '08:00', endTime: '09:00' });
    assert.deepEqual(calls[0].params, {
      id: [sql.Int, 3],
      start: [sql.VarChar(5), '08:00'],
      end: [sql.VarChar(5), '09:00'],
    });
    assert.match(calls[0].text, /WHERE TimeSlotID = @id/);
  });

  it('UC 2.24: updateTimeSlot returns 0 when the slot does not exist', async () => {
    reply(affected(0));
    assert.equal(await repo.updateTimeSlot(null, 99, { startTime: '08:00', endTime: '09:00' }), 0);
  });

  it('UC 2.24: updateTimeSlot passes the transaction to query', async () => {
    reply(affected(1));
    await fakeTransaction((tx) => repo.updateTimeSlot(tx, 3, { startTime: '08:00', endTime: '09:00' }));
    assert.deepEqual(calls[0].ex, TX);
  });

  it('UC 2.24: updateTimeSlot rethrows the guard trigger THROW as 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(dbError(50001));
    await rejectsWith(
      repo.updateTimeSlot(null, 3, { startTime: '08:00', endTime: '09:00' }),
      409,
      'BUSINESS_RULE_VIOLATION',
    );
  });

  it('UC 2.24: updateTimeSlot rethrows a unique violation as 409 DUPLICATE_VALUE', async () => {
    reply(dbError(2601));
    await rejectsWith(
      repo.updateTimeSlot(null, 3, { startTime: '08:00', endTime: '09:00' }),
      409,
      'DUPLICATE_VALUE',
    );
  });
});

describe('deleteTimeSlot', () => {
  it('UC 2.24: deleteTimeSlot returns the number of deleted rows', async () => {
    reply(affected(1));
    assert.equal(await repo.deleteTimeSlot(null, 3), 1);
  });

  it('UC 2.24: deleteTimeSlot passes the id as an Int parameter', async () => {
    reply(affected(1));
    await repo.deleteTimeSlot(null, 3);
    assert.deepEqual(calls[0].params, { id: [sql.Int, 3] });
    assert.match(calls[0].text, /DELETE FROM dbo\.TIME_SLOT WHERE TimeSlotID = @id/);
  });

  it('UC 2.24: deleteTimeSlot returns 0 when the slot does not exist', async () => {
    reply(affected(0));
    assert.equal(await repo.deleteTimeSlot(null, 99), 0);
  });

  it('UC 2.24: deleteTimeSlot passes the transaction to query', async () => {
    reply(affected(1));
    await fakeTransaction((tx) => repo.deleteTimeSlot(tx, 3));
    assert.deepEqual(calls[0].ex, TX);
  });

  it('UC 2.24: deleteTimeSlot rethrows a foreign key violation as 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(dbError(547));
    await rejectsWith(repo.deleteTimeSlot(null, 3), 409, 'BUSINESS_RULE_VIOLATION');
  });

  it('UC 2.24: deleteTimeSlot rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.deleteTimeSlot(null, 3), 503, 'SERVICE_UNAVAILABLE');
  });
});
