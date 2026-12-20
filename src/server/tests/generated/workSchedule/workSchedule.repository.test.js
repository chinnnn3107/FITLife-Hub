'use strict';
const { assert, at, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');
const { describe, it, afterEach, after } = require('node:test');

// workSchedule.repository destructures `query` from db/unitOfWork when it loads, so that export is
// replaced before the repository is required. The replacement forwards to fakeDb.query, which each test
// stubs with useFakes. restoreFakes puts the guard back after each test.
const unitOfWork = require('../../../src/db/unitOfWork');
const { sql } = require('../../../src/db/pool');
const realQuery = unitOfWork.query;
const fakeDb = {
  query: async () => {
    throw new Error('query was called without a fake');
  },
};
unitOfWork.query = (...args) => fakeDb.query(...args);

const repo = require('../../../src/modules/workSchedule/workSchedule.repository');

const TX = { fake: 'tx' };

/** Stubs query so it returns `result`, and records every call. */
function stubQuery(result) {
  const calls = [];
  useFakes(fakeDb, {
    query: async (executor, text, params) => {
      calls.push({ executor, text, params });
      return result;
    },
  });
  return calls;
}

/** Stubs query so it rejects with `err`. */
function failQuery(err) {
  useFakes(fakeDb, {
    query: async () => {
      throw err;
    },
  });
}

function shiftRow(overrides) {
  return Object.assign(
    { ShiftID: 1, ShiftName: 'Evening', StartTime: '17:00', EndTime: '22:00', IsUsed: true },
    overrides,
  );
}

function scheduleRow(overrides) {
  return Object.assign(
    {
      WorkScheduleID: 10,
      EmployeeID: 5,
      EmployeeName: 'Test Trainer',
      Role: 'PT',
      WorkDate: at('2026-11-15 00:00'),
      Status: 'Scheduled',
      ShiftID: 1,
      ShiftName: 'Evening',
      StartTime: '17:00',
      EndTime: '22:00',
      BranchID: 2,
      BranchName: 'Branch A',
      TotalItems: 1,
    },
    overrides,
  );
}

afterEach(() => {
  restoreFakes();
});

after(() => {
  unitOfWork.query = realQuery;
});

// ---------- Work shifts ----------

describe('listShifts', () => {
  it('UC 2.24: listShifts maps every row to a shift and orders by start time', async () => {
    const calls = stubQuery({
      recordset: [
        shiftRow({ ShiftID: 1, ShiftName: 'Morning', StartTime: '06:00', EndTime: '11:00', IsUsed: false }),
        shiftRow({ ShiftID: 2 }),
      ],
    });

    const shifts = await repo.listShifts(null);

    assert.deepEqual(shifts, [
      { shiftId: 1, shiftName: 'Morning', startTime: '06:00', endTime: '11:00', isUsed: false },
      { shiftId: 2, shiftName: 'Evening', startTime: '17:00', endTime: '22:00', isUsed: true },
    ]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].executor, null);
    assert.match(calls[0].text, /ORDER BY s\.StartTime/);
  });

  it('UC 2.24: listShifts returns an empty list when there is no shift', async () => {
    stubQuery({ recordset: [] });
    assert.deepEqual(await repo.listShifts(null), []);
  });

  it('UC 2.24: listShifts passes the transaction as executor', async () => {
    const calls = stubQuery({ recordset: [] });
    await repo.listShifts(TX);
    assert.equal(calls[0].executor, TX);
  });

  it('UC 2.24: listShifts lets a SQL error through', async () => {
    failQuery(dbError(1205));
    await rejectsWith(repo.listShifts(null), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findShift', () => {
  it('UC 2.24: findShift returns the mapped shift for the id', async () => {
    const calls = stubQuery({ recordset: [shiftRow({ ShiftID: 3 })] });

    const shift = await repo.findShift(TX, 3);

    assert.deepEqual(shift, { shiftId: 3, shiftName: 'Evening', startTime: '17:00', endTime: '22:00', isUsed: true });
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, { id: [sql.Int, 3] });
    assert.match(calls[0].text, /s\.ShiftID = @id/);
  });

  it('UC 2.24: findShift returns null when the shift does not exist', async () => {
    stubQuery({ recordset: [] });
    assert.equal(await repo.findShift(null, 99), null);
  });

  it('UC 2.24: findShift sends null for an undefined id', async () => {
    const calls = stubQuery({ recordset: [] });
    await repo.findShift(null, undefined);
    assert.deepEqual(calls[0].params, { id: [sql.Int, null] });
  });

  it('UC 2.24: findShift lets a SQL error through', async () => {
    failQuery(dbError(1205));
    await rejectsWith(repo.findShift(null, 1), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('checkShift', () => {
  it('UC 2.24: checkShift sends the name, times and excluded id and maps the three flags (ASG-02)', async () => {
    const calls = stubQuery({ recordset: [{ NameUsed: true, Overlaps: false, OnSlotBoundaries: true }] });

    const result = await repo.checkShift(TX, { shiftName: 'Evening', startTime: '17:00', endTime: '22:00' }, 4);

    assert.deepEqual(result, { nameUsed: true, overlaps: false, onSlotBoundaries: true });
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, {
      name: [sql.NVarChar(50), 'Evening'],
      start: [sql.VarChar(5), '17:00'],
      end: [sql.VarChar(5), '22:00'],
      excludeId: [sql.Int, 4],
    });
  });

  it('UC 2.24: checkShift sends a null excluded id for a new shift', async () => {
    const calls = stubQuery({ recordset: [{ NameUsed: false, Overlaps: true, OnSlotBoundaries: false }] });

    const result = await repo.checkShift(null, { shiftName: 'Night', startTime: '21:00', endTime: '23:00' }, null);

    assert.deepEqual(result, { nameUsed: false, overlaps: true, onSlotBoundaries: false });
    assert.deepEqual(calls[0].params.excludeId, [sql.Int, null]);
  });

  it('UC 2.24: checkShift sends null for an undefined excluded id', async () => {
    const calls = stubQuery({ recordset: [{ NameUsed: false, Overlaps: false, OnSlotBoundaries: true }] });
    await repo.checkShift(null, { shiftName: 'Night', startTime: '21:00', endTime: '23:00' });
    assert.deepEqual(calls[0].params.excludeId, [sql.Int, null]);
  });

  it('UC 2.24: checkShift sends null for empty times', async () => {
    const calls = stubQuery({ recordset: [{ NameUsed: false, Overlaps: false, OnSlotBoundaries: false }] });
    await repo.checkShift(null, { shiftName: 'X', startTime: '', endTime: undefined }, null);
    assert.deepEqual(calls[0].params.start, [sql.VarChar(5), null]);
    assert.deepEqual(calls[0].params.end, [sql.VarChar(5), null]);
  });

  it('UC 2.24: checkShift lets a SQL error through', async () => {
    failQuery(dbError(1205));
    await rejectsWith(
      repo.checkShift(null, { shiftName: 'X', startTime: '06:00', endTime: '07:00' }, null),
      503,
      'SERVICE_UNAVAILABLE',
    );
  });
});

describe('insertShift', () => {
  it('UC 2.24: insertShift sends the shift values and returns the new id from SCOPE_IDENTITY', async () => {
    const calls = stubQuery({ recordset: [{ ShiftID: 12 }] });

    const id = await repo.insertShift(TX, { shiftName: 'Morning', startTime: '06:00', endTime: '11:00' });

    assert.equal(id, 12);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, {
      name: [sql.NVarChar(50), 'Morning'],
      start: [sql.VarChar(5), '06:00'],
      end: [sql.VarChar(5), '11:00'],
    });
    // WORK_SHIFT has triggers, so the id has to come from SCOPE_IDENTITY() and not from OUTPUT INSERTED.
    assert.match(calls[0].text, /SCOPE_IDENTITY\(\)/);
    assert.doesNotMatch(calls[0].text, /OUTPUT\s+INSERTED/i);
  });

  it('UC 2.24: insertShift rejects a duplicate shift name with 409 DUPLICATE_VALUE', async () => {
    failQuery(dbError(2627));
    await rejectsWith(
      repo.insertShift(null, { shiftName: 'Morning', startTime: '06:00', endTime: '11:00' }),
      409,
      'DUPLICATE_VALUE',
    );
  });

  it('UC 2.24: insertShift rejects a trigger error with 409 BUSINESS_RULE_VIOLATION', async () => {
    failQuery(dbError(50000));
    await rejectsWith(
      repo.insertShift(null, { shiftName: 'Morning', startTime: '06:00', endTime: '11:00' }),
      409,
      'BUSINESS_RULE_VIOLATION',
    );
  });
});

describe('updateShift', () => {
  it('UC 2.24: updateShift sends the id and the final values', async () => {
    const calls = stubQuery({ recordset: [], rowsAffected: [1] });

    const result = await repo.updateShift(TX, 7, { shiftName: 'Late', startTime: '18:00', endTime: '22:00' });

    assert.equal(result, undefined);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, {
      id: [sql.Int, 7],
      name: [sql.NVarChar(50), 'Late'],
      start: [sql.VarChar(5), '18:00'],
      end: [sql.VarChar(5), '22:00'],
    });
    assert.match(calls[0].text, /WHERE ShiftID = @id/);
  });

  it('UC 2.24: updateShift rejects a duplicate shift name with 409 DUPLICATE_VALUE', async () => {
    failQuery(dbError(2601));
    await rejectsWith(
      repo.updateShift(null, 7, { shiftName: 'Late', startTime: '18:00', endTime: '22:00' }),
      409,
      'DUPLICATE_VALUE',
    );
  });

  it('UC 2.24: updateShift rejects a trigger error with 409 BUSINESS_RULE_VIOLATION', async () => {
    failQuery(dbError(50010));
    await rejectsWith(
      repo.updateShift(null, 7, { shiftName: 'Late', startTime: '18:00', endTime: '22:00' }),
      409,
      'BUSINESS_RULE_VIOLATION',
    );
  });
});

describe('deleteShift', () => {
  it('UC 2.24: deleteShift sends the shift id', async () => {
    const calls = stubQuery({ recordset: [], rowsAffected: [1] });

    const result = await repo.deleteShift(TX, 8);

    assert.equal(result, undefined);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, { id: [sql.Int, 8] });
    assert.match(calls[0].text, /DELETE FROM dbo\.WORK_SHIFT/);
  });

  it('UC 2.24: deleteShift rejects a shift still used by a schedule with 409 BUSINESS_RULE_VIOLATION', async () => {
    failQuery(dbError(547));
    await rejectsWith(repo.deleteShift(null, 8), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('listTimeSlotIdsInShift', () => {
  it('UC 2.26: listTimeSlotIdsInShift returns the time slot ids in order', async () => {
    const calls = stubQuery({
      recordset: [{ TimeSlotID: 11 }, { TimeSlotID: 12 }, { TimeSlotID: 13 }, { TimeSlotID: 14 }, { TimeSlotID: 15 }],
    });

    const ids = await repo.listTimeSlotIdsInShift(TX, 2);

    assert.deepEqual(ids, [11, 12, 13, 14, 15]);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, { id: [sql.Int, 2] });
  });

  it('UC 2.26: listTimeSlotIdsInShift returns an empty list when no slot lies inside the shift', async () => {
    stubQuery({ recordset: [] });
    assert.deepEqual(await repo.listTimeSlotIdsInShift(null, 2), []);
  });

  it('UC 2.26: listTimeSlotIdsInShift lets a SQL error through', async () => {
    failQuery(dbError(1205));
    await rejectsWith(repo.listTimeSlotIdsInShift(null, 2), 503, 'SERVICE_UNAVAILABLE');
  });
});

// ---------- Work schedules ----------

describe('listSchedules', () => {
  it('UC 2.16, 2.26: listSchedules sends every filter and paging value and maps the rows', async () => {
    const calls = stubQuery({ recordset: [scheduleRow({ TotalItems: 3 })] });

    const result = await repo.listSchedules(
      TX,
      { employeeId: 5, branchId: 2, from: '2026-11-01', to: '2026-11-30', status: 'Scheduled' },
      { offset: 20, limit: 10 },
    );

    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, {
      employeeId: [sql.Int, 5],
      branchId: [sql.Int, 2],
      from: [sql.VarChar(10), '2026-11-01'],
      to: [sql.VarChar(10), '2026-11-30'],
      status: [sql.VarChar(20), 'Scheduled'],
      offset: [sql.Int, 20],
      limit: [sql.Int, 10],
    });
    assert.equal(result.totalItems, 3);
    assert.deepEqual(result.items, [
      {
        workScheduleId: 10,
        employee: { employeeId: 5, fullName: 'Test Trainer', role: 'PT' },
        branch: { branchId: 2, branchName: 'Branch A' },
        workDate: '2026-11-15',
        shift: { shiftId: 1, shiftName: 'Evening', startTime: '17:00', endTime: '22:00' },
        status: 'SCHEDULED',
      },
    ]);
  });

  it('UC 2.16, 2.26: listSchedules sends null for every missing filter', async () => {
    const calls = stubQuery({ recordset: [] });

    await repo.listSchedules(null, {}, { offset: 0, limit: 20 });

    assert.equal(calls[0].executor, null);
    assert.deepEqual(calls[0].params, {
      employeeId: [sql.Int, null],
      branchId: [sql.Int, null],
      from: [sql.VarChar(10), null],
      to: [sql.VarChar(10), null],
      status: [sql.VarChar(20), null],
      offset: [sql.Int, 0],
      limit: [sql.Int, 20],
    });
  });

  it('UC 2.16, 2.26: listSchedules returns no items and a total of 0 when nothing matches', async () => {
    stubQuery({ recordset: [] });
    assert.deepEqual(await repo.listSchedules(null, {}, { offset: 0, limit: 20 }), { items: [], totalItems: 0 });
  });

  it('UC 2.16, 2.26: listSchedules reads the total from the first row', async () => {
    stubQuery({
      recordset: [scheduleRow({ WorkScheduleID: 1, TotalItems: 42 }), scheduleRow({ WorkScheduleID: 2, TotalItems: 42 })],
    });
    const result = await repo.listSchedules(null, {}, { offset: 0, limit: 2 });
    assert.equal(result.totalItems, 42);
    assert.deepEqual(
      result.items.map((s) => s.workScheduleId),
      [1, 2],
    );
  });

  it('UC 2.16, 2.26: listSchedules maps a schedule without an assignment branch to branch null (ASG-03)', async () => {
    stubQuery({ recordset: [scheduleRow({ BranchID: null, BranchName: null })] });
    const result = await repo.listSchedules(null, {}, { offset: 0, limit: 20 });
    assert.equal(result.items[0].branch, null);
  });

  it('UC 2.16, 2.26: listSchedules maps the database status and role to API values', async () => {
    stubQuery({ recordset: [scheduleRow({ Status: 'Cancelled', Role: 'BranchManager' })] });
    const result = await repo.listSchedules(null, {}, { offset: 0, limit: 20 });
    assert.equal(result.items[0].status, 'CANCELLED');
    assert.equal(result.items[0].employee.role, 'BRANCH_MANAGER');
  });

  it('UC 2.16, 2.26: listSchedules lets a SQL error through', async () => {
    failQuery(dbError(1205));
    await rejectsWith(repo.listSchedules(null, {}, { offset: 0, limit: 20 }), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findSchedule', () => {
  it('UC 2.26: findSchedule returns the mapped schedule for the id', async () => {
    const calls = stubQuery({ recordset: [scheduleRow({ Role: 'Instructor' })] });

    const schedule = await repo.findSchedule(TX, 10);

    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, { id: [sql.Int, 10] });
    assert.match(calls[0].text, /d\.WorkScheduleID = @id/);
    assert.deepEqual(schedule, {
      workScheduleId: 10,
      employee: { employeeId: 5, fullName: 'Test Trainer', role: 'INSTRUCTOR' },
      branch: { branchId: 2, branchName: 'Branch A' },
      workDate: '2026-11-15',
      shift: { shiftId: 1, shiftName: 'Evening', startTime: '17:00', endTime: '22:00' },
      status: 'SCHEDULED',
    });
  });

  it('UC 2.26: findSchedule returns null when the schedule does not exist', async () => {
    stubQuery({ recordset: [] });
    assert.equal(await repo.findSchedule(null, 999), null);
  });

  it('UC 2.26: findSchedule maps a missing branch to null', async () => {
    stubQuery({ recordset: [scheduleRow({ BranchID: null, BranchName: null })] });
    const schedule = await repo.findSchedule(null, 10);
    assert.equal(schedule.branch, null);
  });

  it('UC 2.26: findSchedule lets a SQL error through', async () => {
    failQuery(dbError(1205));
    await rejectsWith(repo.findSchedule(null, 10), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findEmployeeOn', () => {
  it('UC 2.26: findEmployeeOn sends the employee id and work date and maps the employee with the branch hours (ASG-03)', async () => {
    const calls = stubQuery({
      recordset: [
        {
          EmployeeID: 5,
          FullName: 'Test Trainer',
          Role: 'PT',
          Status: 'Working',
          BranchID: 2,
          OpenTime: '06:00',
          CloseTime: '22:00',
        },
      ],
    });

    const employee = await repo.findEmployeeOn(TX, 5, '2026-11-15');

    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, { id: [sql.Int, 5], d: [sql.VarChar(10), '2026-11-15'] });
    assert.deepEqual(employee, {
      employeeId: 5,
      fullName: 'Test Trainer',
      role: 'PT',
      status: 'WORKING',
      branchId: 2,
      openTime: '06:00',
      closeTime: '22:00',
    });
  });

  it('UC 2.26: findEmployeeOn returns branchId null when no assignment covers the date', async () => {
    stubQuery({
      recordset: [
        {
          EmployeeID: 5,
          FullName: 'Test Trainer',
          Role: 'Receptionist',
          Status: 'Left',
          BranchID: null,
          OpenTime: null,
          CloseTime: null,
        },
      ],
    });

    const employee = await repo.findEmployeeOn(null, 5, '2026-11-15');

    assert.equal(employee.branchId, null);
    assert.equal(employee.openTime, null);
    assert.equal(employee.closeTime, null);
    assert.equal(employee.role, 'RECEPTIONIST');
    assert.equal(employee.status, 'LEFT');
  });

  it('UC 2.26: findEmployeeOn returns null when the employee does not exist', async () => {
    stubQuery({ recordset: [] });
    assert.equal(await repo.findEmployeeOn(null, 404, '2026-11-15'), null);
  });

  it('UC 2.26: findEmployeeOn sends null for an empty work date', async () => {
    const calls = stubQuery({ recordset: [] });
    await repo.findEmployeeOn(null, 5, '');
    assert.deepEqual(calls[0].params.d, [sql.VarChar(10), null]);
  });

  it('UC 2.26: findEmployeeOn lets a SQL error through', async () => {
    failQuery(dbError(1205));
    await rejectsWith(repo.findEmployeeOn(null, 5, '2026-11-15'), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('hasScheduled', () => {
  it('UC 2.26: hasScheduled returns true when the employee already has this shift on this day (ASG-03)', async () => {
    const calls = stubQuery({ recordset: [{ Taken: true }] });

    const taken = await repo.hasScheduled(TX, 5, '2026-11-15', 1);

    assert.equal(taken, true);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, {
      id: [sql.Int, 5],
      d: [sql.VarChar(10), '2026-11-15'],
      shiftId: [sql.Int, 1],
    });
    // Only a Scheduled schedule blocks a new one; a Cancelled schedule does not.
    assert.match(calls[0].text, /Status = 'Scheduled'/);
  });

  it('UC 2.26: hasScheduled returns false when the shift is free', async () => {
    stubQuery({ recordset: [{ Taken: false }] });
    assert.equal(await repo.hasScheduled(null, 5, '2026-11-15', 1), false);
  });

  it('UC 2.26: hasScheduled lets a SQL error through', async () => {
    failQuery(dbError(1205));
    await rejectsWith(repo.hasScheduled(null, 5, '2026-11-15', 1), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('insertSchedule', () => {
  it('UC 2.26: insertSchedule sends the employee, shift and date and returns the new id', async () => {
    const calls = stubQuery({ recordset: [{ WorkScheduleID: 77 }] });

    const id = await repo.insertSchedule(TX, 5, 1, '2026-11-15');

    assert.equal(id, 77);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, {
      id: [sql.Int, 5],
      shiftId: [sql.Int, 1],
      d: [sql.VarChar(10), '2026-11-15'],
    });
    // A new work schedule starts as Scheduled, and WORK_SCHEDULE has triggers so the id comes from SCOPE_IDENTITY().
    assert.match(calls[0].text, /'Scheduled'/);
    assert.match(calls[0].text, /SCOPE_IDENTITY\(\)/);
    assert.doesNotMatch(calls[0].text, /OUTPUT\s+INSERTED/i);
  });

  it('UC 2.26: insertSchedule rejects a duplicate schedule with 409 DUPLICATE_VALUE', async () => {
    failQuery(dbError(2601));
    await rejectsWith(repo.insertSchedule(null, 5, 1, '2026-11-15'), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.26: insertSchedule rejects a trigger error with 409 BUSINESS_RULE_VIOLATION', async () => {
    failQuery(dbError(50000));
    await rejectsWith(repo.insertSchedule(null, 5, 1, '2026-11-15'), 409, 'BUSINESS_RULE_VIOLATION');
  });

  it('UC 2.26: insertSchedule rejects an unknown employee or shift with 409 BUSINESS_RULE_VIOLATION', async () => {
    failQuery(dbError(547));
    await rejectsWith(repo.insertSchedule(null, 5, 999, '2026-11-15'), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('countBookedAppointments', () => {
  it('UC 2.26: countBookedAppointments returns the count of Booked appointments of the schedule', async () => {
    const calls = stubQuery({ recordset: [{ Booked: 3 }] });

    const count = await repo.countBookedAppointments(TX, 10);

    assert.equal(count, 3);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, { id: [sql.Int, 10] });
    assert.match(calls[0].text, /Status = 'Booked'/);
  });

  it('UC 2.26: countBookedAppointments returns 0 when nothing is booked', async () => {
    stubQuery({ recordset: [{ Booked: 0 }] });
    assert.equal(await repo.countBookedAppointments(null, 10), 0);
  });

  it('UC 2.26: countBookedAppointments lets a SQL error through', async () => {
    failQuery(dbError(1205));
    await rejectsWith(repo.countBookedAppointments(null, 10), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('cancelSchedule', () => {
  it('UC 2.26: cancelSchedule returns true when the Scheduled row was cancelled', async () => {
    const calls = stubQuery({ recordset: [], rowsAffected: [1] });

    const cancelled = await repo.cancelSchedule(TX, 10);

    assert.equal(cancelled, true);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(calls[0].params, { id: [sql.Int, 10] });
    // Conditional update: only a schedule that is still Scheduled becomes Cancelled.
    assert.match(calls[0].text, /SET Status = 'Cancelled'/);
    assert.match(calls[0].text, /AND Status = 'Scheduled'/);
  });

  it('UC 2.26: cancelSchedule returns false when the schedule is no longer Scheduled', async () => {
    stubQuery({ recordset: [], rowsAffected: [0] });
    assert.equal(await repo.cancelSchedule(null, 10), false);
  });

  it('UC 2.26: cancelSchedule rejects a trigger error with 409 BUSINESS_RULE_VIOLATION', async () => {
    failQuery(dbError(50000));
    await rejectsWith(repo.cancelSchedule(null, 10), 409, 'BUSINESS_RULE_VIOLATION');
  });

  it('UC 2.26: cancelSchedule lets a deadlock through as 503 SERVICE_UNAVAILABLE', async () => {
    failQuery(dbError(1205));
    await rejectsWith(repo.cancelSchedule(null, 10), 503, 'SERVICE_UNAVAILABLE');
  });
});
