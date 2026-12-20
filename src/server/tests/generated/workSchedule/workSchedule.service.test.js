'use strict';

const {
  assert,
  fakeTransaction,
  rejectsWith,
  dbError,
  useFakes,
  restoreFakes,
} = require('../../helpers');

const { describe, it, beforeEach, afterEach } = require('node:test');

const unitOfWork = require('../../../src/db/unitOfWork');
const freedSlots = require('../../../src/modules/booking/freedSlots');
const workScheduleRepository = require('../../../src/modules/workSchedule/workSchedule.repository');
const service = require('../../../src/modules/workSchedule/workSchedule.service');

const TX = { fake: 'tx' };

// Records every call of the fakes: calls.findShift = [[tx, shiftId], ...]
let calls;
let queued;

function record(name, impl) {
  return async function (...args) {
    (calls[name] = calls[name] || []).push(args);
    return impl(...args);
  };
}

// Installs the repository fakes; every function fails loudly unless the test gives it.
function fakeRepo(overrides) {
  const names = Object.keys(workScheduleRepository).filter(
    (n) => typeof workScheduleRepository[n] === 'function',
  );
  const fakes = {};
  for (const name of names) {
    const impl = overrides[name]
      || (() => {
        throw new Error(`unexpected call of ${name}`);
      });
    fakes[name] = record(name, impl);
  }
  useFakes(workScheduleRepository, fakes);
}

function shift(over) {
  return {
    shiftId: 1,
    shiftName: 'Morning',
    startTime: '06:00',
    endTime: '12:00',
    isUsed: false,
    ...over,
  };
}

function employee(over) {
  return {
    employeeId: 7,
    role: 'PT',
    status: 'WORKING',
    branchId: 3,
    openTime: '06:00',
    closeTime: '22:00',
    ...over,
  };
}

function schedule(id, shiftId, over) {
  return {
    workScheduleId: id,
    workDate: '2027-01-10',
    status: 'SCHEDULED',
    shift: { shiftId: shiftId },
    branch: { branchId: 3, branchName: 'District 1' },
    employee: { employeeId: 7, fullName: 'Tran Van PT' },
    ...over,
  };
}

const ADMIN = { role: 'ADMIN', personId: 1 };
const MANAGER = { role: 'BRANCH_MANAGER', personId: 2, branchId: 3 };
const OTHER_MANAGER = { role: 'BRANCH_MANAGER', personId: 4, branchId: 9 };

beforeEach(() => {
  calls = {};
  queued = [];
  useFakes(unitOfWork, { withTransaction: fakeTransaction });
  useFakes(freedSlots, {
    queueFreedSlot: (slot) => {
      queued.push(slot);
    },
  });
});

afterEach(() => {
  restoreFakes();
});

// ---------------------------------------------------------------------------
describe('listShifts', () => {
  it('UC 2.24: listShifts returns the shifts of the repository without a transaction', async () => {
    const rows = [shift(), shift({ shiftId: 2, shiftName: 'Afternoon' })];
    fakeRepo({ listShifts: async () => rows });

    const result = await service.listShifts();

    assert.deepEqual(result, rows);
    assert.deepEqual(calls.listShifts, [[null]]);
  });
});

// ---------------------------------------------------------------------------
describe('createShift', () => {
  const body = { shiftName: 'Morning', startTime: '06:00', endTime: '12:00' };
  const okCheck = { onSlotBoundaries: true, nameUsed: false, overlaps: false };

  it('UC 2.24: createShift turns trigger error 50021 into 409 SHIFT_OVERLAP', async () => {
    fakeRepo({
      checkShift: async () => okCheck,
      insertShift: async () => {
        throw dbError(50021);
      },
    });

    await rejectsWith(service.createShift(body), 409, 'SHIFT_OVERLAP');
  });

  it('UC 2.24: createShift turns trigger error 50022 into 422 SHIFT_NOT_ON_SLOT_BOUNDARY', async () => {
    fakeRepo({
      checkShift: async () => okCheck,
      insertShift: async () => {
        throw dbError(50022);
      },
    });

    await rejectsWith(service.createShift(body), 422, 'SHIFT_NOT_ON_SLOT_BOUNDARY');
  });

  it('UC 2.24: createShift keeps a database error without a contract code unchanged', async () => {
    fakeRepo({
      checkShift: async () => okCheck,
      insertShift: async () => {
        throw dbError(547);
      },
    });

    await rejectsWith(service.createShift(body), 409, 'BUSINESS_RULE_VIOLATION');
  });

  it('UC 2.24: createShift rethrows an error that is not a database error unchanged', async () => {
    const boom = new Error('boom');
    fakeRepo({
      checkShift: async () => {
        throw boom;
      },
    });

    await assert.rejects(service.createShift(body), (err) => err === boom);
  });
});

// ---------------------------------------------------------------------------
describe('updateShift', () => {
  const okCheck = { onSlotBoundaries: true, nameUsed: false, overlaps: false };

  it('UC 2.24: updateShift rejects an unknown shift with 404 NOT_FOUND', async () => {
    fakeRepo({ findShift: async () => null });

    await rejectsWith(service.updateShift(5, { shiftName: 'X' }), 404, 'NOT_FOUND');
    await assert.rejects(service.updateShift(5, { shiftName: 'X' }), (err) => {
      assert.deepEqual(err.details, [{ resource: 'workShift' }]);
      return true;
    });
  });

  it('UC 2.24: updateShift changes every sent field and checks the rules without the shift itself', async () => {
    let found = 0;
    fakeRepo({
      findShift: async () => {
        found += 1;
        return found === 1 ? shift() : shift({ shiftName: 'Early', startTime: '05:00', endTime: '11:00' });
      },
      checkShift: async () => okCheck,
      updateShift: async () => true,
    });

    const body = { shiftName: 'Early', startTime: '05:00', endTime: '11:00' };
    const result = await service.updateShift(1, body);

    assert.equal(result.shiftName, 'Early');
    assert.deepEqual(calls.checkShift, [[TX, body, 1]]);
    assert.deepEqual(calls.updateShift, [[TX, 1, body]]);
    assert.deepEqual(calls.findShift, [[TX, 1], [TX, 1]]);
  });

  it('UC 2.24: updateShift keeps the stored values of the fields that are not sent', async () => {
    fakeRepo({
      findShift: async () => shift(),
      checkShift: async () => okCheck,
      updateShift: async () => true,
    });

    await service.updateShift(1, { endTime: '13:00' });

    const expected = { shiftName: 'Morning', startTime: '06:00', endTime: '13:00' };
    assert.deepEqual(calls.checkShift[0][1], expected);
    assert.deepEqual(calls.updateShift[0][2], expected);
  });

  it('UC 2.24: updateShift keeps the stored name and end time when only the start time is sent', async () => {
    fakeRepo({
      findShift: async () => shift(),
      checkShift: async () => okCheck,
      updateShift: async () => true,
    });

    await service.updateShift(1, { startTime: '07:00' });

    assert.deepEqual(calls.updateShift[0][2], { shiftName: 'Morning', startTime: '07:00', endTime: '12:00' });
  });

  it('UC 2.24: updateShift rejects an end time equal to the start time with 422 VALIDATION_ERROR', async () => {
    fakeRepo({ findShift: async () => shift() });

    await rejectsWith(service.updateShift(1, { endTime: '06:00' }), 422, 'VALIDATION_ERROR');
  });

  it('UC 2.24: updateShift rejects the new times off the slot boundaries with 422 SHIFT_NOT_ON_SLOT_BOUNDARY', async () => {
    fakeRepo({
      findShift: async () => shift(),
      checkShift: async () => ({ onSlotBoundaries: false, nameUsed: false, overlaps: false }),
    });

    await rejectsWith(service.updateShift(1, { endTime: '12:15' }), 422, 'SHIFT_NOT_ON_SLOT_BOUNDARY');
    assert.equal(calls.updateShift, undefined);
  });

  it('UC 2.24: updateShift rejects a name used by another shift with 409 DUPLICATE_VALUE', async () => {
    fakeRepo({
      findShift: async () => shift(),
      checkShift: async () => ({ onSlotBoundaries: true, nameUsed: true, overlaps: false }),
    });

    await rejectsWith(service.updateShift(1, { shiftName: 'Evening' }), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.24: updateShift rejects times overlapping another shift with 409 SHIFT_OVERLAP', async () => {
    fakeRepo({
      findShift: async () => shift(),
      checkShift: async () => ({ onSlotBoundaries: true, nameUsed: false, overlaps: true }),
    });

    await rejectsWith(service.updateShift(1, { endTime: '14:00' }), 409, 'SHIFT_OVERLAP');
  });

  it('UC 2.24: updateShift turns trigger error 50020 into 409 IN_USE', async () => {
    fakeRepo({
      findShift: async () => shift(),
      checkShift: async () => okCheck,
      updateShift: async () => {
        throw dbError(50020);
      },
    });

    await rejectsWith(service.updateShift(1, { shiftName: 'X' }), 409, 'IN_USE');
  });
});

// ---------------------------------------------------------------------------
describe('deleteShift', () => {
  it('UC 2.24: deleteShift rejects an unknown shift with 404 NOT_FOUND', async () => {
    fakeRepo({ findShift: async () => null });

    await rejectsWith(service.deleteShift(99), 404, 'NOT_FOUND');
    assert.equal(calls.deleteShift, undefined);
  });

  it('UC 2.24: deleteShift turns trigger error 50020 into 409 IN_USE', async () => {
    fakeRepo({
      findShift: async () => shift(),
      deleteShift: async () => {
        throw dbError(50020);
      },
    });

    await rejectsWith(service.deleteShift(1), 409, 'IN_USE');
  });
});

// ---------------------------------------------------------------------------
describe('listSchedules', () => {
  function pageOf(items, totalItems) {
    return async () => ({ items: items, totalItems: totalItems });
  }

  it('UC 2.16, 2.26: listSchedules lets the Admin filter every branch and builds the paging meta', async () => {
    const items = [schedule(1, 1)];
    fakeRepo({ listSchedules: pageOf(items, 25) });

    const query = {
      page: 2,
      pageSize: 10,
      employeeId: 7,
      branchId: 5,
      from: '2027-01-01',
      to: '2027-01-31',
      status: 'SCHEDULED',
    };
    const result = await service.listSchedules(query, ADMIN);

    assert.deepEqual(result, {
      data: items,
      meta: { page: 2, pageSize: 10, totalItems: 25, totalPages: 3 },
    });
    assert.deepEqual(calls.listSchedules, [[
      null,
      { employeeId: 7, branchId: 5, from: '2027-01-01', to: '2027-01-31', status: 'Scheduled' },
      { offset: 10, limit: 10 },
    ]]);
  });

  it('UC 2.16, 2.26: listSchedules maps the status CANCELLED to the database value and leaves a missing status empty', async () => {
    fakeRepo({ listSchedules: pageOf([], 0) });

    await service.listSchedules({ page: 1, pageSize: 20, status: 'CANCELLED' }, ADMIN);
    await service.listSchedules({ page: 1, pageSize: 20 }, ADMIN);

    assert.equal(calls.listSchedules[0][1].status, 'Cancelled');
    assert.equal(calls.listSchedules[1][1].status, undefined);
  });

  it('UC 2.16, 2.26: listSchedules gives one page in the meta when there are no rows', async () => {
    fakeRepo({ listSchedules: pageOf([], 0) });

    const result = await service.listSchedules({ page: 1, pageSize: 20 }, ADMIN);

    assert.deepEqual(result.meta, { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 });
  });

  it('UC 2.16, 2.26: listSchedules shows a PT only their own schedules', async () => {
    fakeRepo({ listSchedules: pageOf([], 0) });

    await service.listSchedules({ page: 1, pageSize: 20, branchId: 5 }, { role: 'PT', personId: 7 });

    assert.equal(calls.listSchedules[0][1].employeeId, 7);
  });

  it('UC 2.16, 2.26: listSchedules allows a Receptionist to ask for their own employeeId', async () => {
    fakeRepo({ listSchedules: pageOf([], 0) });

    await service.listSchedules({ page: 1, pageSize: 20, employeeId: 8 }, { role: 'RECEPTIONIST', personId: 8, branchId: 3 });

    assert.equal(calls.listSchedules[0][1].employeeId, 8);
  });

  it('UC 2.16, 2.26: listSchedules rejects a Receptionist asking for another employee with 403 FORBIDDEN', async () => {
    fakeRepo({ listSchedules: pageOf([], 0) });

    await rejectsWith(
      service.listSchedules({ page: 1, pageSize: 20, employeeId: 9 }, { role: 'RECEPTIONIST', personId: 8, branchId: 3 }),
      403,
      'FORBIDDEN',
    );
    assert.equal(calls.listSchedules, undefined);
  });

  it('UC 2.16, 2.26: listSchedules accepts the Branch Manager asking for their own branch', async () => {
    fakeRepo({ listSchedules: pageOf([], 0) });

    await service.listSchedules({ page: 1, pageSize: 20, branchId: 3 }, MANAGER);

    assert.equal(calls.listSchedules[0][1].branchId, 3);
  });

  it('UC 2.16, 2.26: listSchedules rejects the Branch Manager asking for another branch with 403 BRANCH_SCOPE_VIOLATION', async () => {
    fakeRepo({ listSchedules: pageOf([], 0) });

    await rejectsWith(service.listSchedules({ page: 1, pageSize: 20, branchId: 5 }, MANAGER), 403, 'BRANCH_SCOPE_VIOLATION');
    assert.equal(calls.listSchedules, undefined);
  });

  it('UC 2.16, 2.26: listSchedules rejects a Branch Manager without a branch assignment with 403 FORBIDDEN', async () => {
    fakeRepo({ listSchedules: pageOf([], 0) });

    await rejectsWith(
      service.listSchedules({ page: 1, pageSize: 20 }, { role: 'BRANCH_MANAGER', personId: 2, branchId: null }),
      403,
      'FORBIDDEN',
    );
  });
});

// ---------------------------------------------------------------------------
describe('createSchedules', () => {
  const body = { employeeId: 7, workDate: '2027-01-10', shiftIds: [1, 2] };

  function happyRepo(emp, over) {
    let nextId = 100;
    fakeRepo({
      findEmployeeOn: async () => emp,
      findShift: async (tx, id) => (id === 1
        ? shift({ shiftId: 1, startTime: '06:00', endTime: '12:00' })
        : shift({ shiftId: 2, shiftName: 'Afternoon', startTime: '12:00', endTime: '18:00' })),
      hasScheduled: async () => false,
      insertSchedule: async () => {
        nextId += 1;
        return nextId;
      },
      findSchedule: async (tx, id) => schedule(id, id === 101 ? 1 : 2),
      listTimeSlotIdsInShift: async (tx, shiftId) => (shiftId === 1 ? [10, 11] : [20]),
      ...over,
    });
  }

  it('UC 2.26: createSchedules does not send the slots of a Receptionist schedule to the freed-slot job', async () => {
    happyRepo(employee({ role: 'RECEPTIONIST' }));

    const result = await service.createSchedules(body, MANAGER);

    assert.equal(result.length, 2);
    assert.equal(calls.listTimeSlotIdsInShift, undefined);
    assert.deepEqual(queued, []);
  });

  it('UC 2.26: createSchedules rejects an unknown employee with 404 NOT_FOUND', async () => {
    happyRepo(null);

    await rejectsWith(service.createSchedules(body, ADMIN), 404, 'NOT_FOUND');
    assert.equal(calls.insertSchedule, undefined);
  });

  for (const role of ['BRANCH_MANAGER', 'ADMIN', 'INSTRUCTOR']) {
    it(`UC 2.26: createSchedules rejects a ${role} employee with 422 EMPLOYEE_NOT_SCHEDULABLE`, async () => {
      happyRepo(employee({ role: role }));

      await rejectsWith(service.createSchedules(body, ADMIN), 422, 'EMPLOYEE_NOT_SCHEDULABLE');
      assert.equal(calls.insertSchedule, undefined);
    });
  }

  it('UC 2.26: createSchedules lets the Admin schedule an employee of any branch', async () => {
    happyRepo(employee({ branchId: 9, role: 'RECEPTIONIST' }));

    const result = await service.createSchedules(body, ADMIN);

    assert.equal(result.length, 2);
  });

  it('UC 2.26: createSchedules rejects an unknown shift with 404 NOT_FOUND', async () => {
    happyRepo(employee(), { findShift: async () => null });

    await rejectsWith(service.createSchedules(body, ADMIN), 404, 'NOT_FOUND');
    assert.equal(calls.insertSchedule, undefined);
  });

  it('UC 2.26: createSchedules rejects a shift starting before the branch opens with 409 SHIFT_OUTSIDE_HOURS', async () => {
    happyRepo(employee({ openTime: '07:00' }));

    await rejectsWith(service.createSchedules({ ...body, shiftIds: [1] }, ADMIN), 409, 'SHIFT_OUTSIDE_HOURS');
    assert.equal(calls.insertSchedule, undefined);
  });

  it('UC 2.26: createSchedules rejects a shift ending after the branch closes with 409 SHIFT_OUTSIDE_HOURS', async () => {
    happyRepo(employee({ closeTime: '17:00' }));

    await rejectsWith(service.createSchedules(body, ADMIN), 409, 'SHIFT_OUTSIDE_HOURS');
    assert.equal(calls.insertSchedule.length, 1); // the first shift was inserted; the transaction rolls it back
    assert.deepEqual(queued, []);
  });

  it('UC 2.26: createSchedules accepts a shift exactly within the opening hours', async () => {
    happyRepo(employee({ openTime: '06:00', closeTime: '18:00', role: 'RECEPTIONIST' }));

    const result = await service.createSchedules(body, ADMIN);

    assert.equal(result.length, 2);
  });

  it('UC 2.26: createSchedules turns the unique index error 2601 into 409 SCHEDULE_CONFLICT', async () => {
    happyRepo(employee(), {
      insertSchedule: async () => {
        throw dbError(2601);
      },
    });

    await rejectsWith(service.createSchedules(body, ADMIN), 409, 'SCHEDULE_CONFLICT');
  });

  const triggerCases = [
    [50005, 409, 'EMPLOYEE_LEFT'],
    [50030, 409, 'NO_BRANCH_ASSIGNMENT'],
    [50031, 409, 'SHIFT_OUTSIDE_HOURS'],
    [50034, 422, 'EMPLOYEE_NOT_SCHEDULABLE'],
  ];
  for (const [number, status, code] of triggerCases) {
    it(`UC 2.26: createSchedules turns trigger error ${number} into ${status} ${code}`, async () => {
      happyRepo(employee(), {
        insertSchedule: async () => {
          throw dbError(number);
        },
      });

      await rejectsWith(service.createSchedules(body, ADMIN), status, code);
      assert.deepEqual(queued, []);
    });
  }
});

// ---------------------------------------------------------------------------
describe('cancelSchedule', () => {
  function cancelRepo(found, over) {
    fakeRepo({
      findSchedule: async () => found,
      countBookedAppointments: async () => 2,
      cancelSchedule: async () => true,
      ...over,
    });
  }

  it('UC 2.26: cancelSchedule does not send the slots to the freed-slot job', async () => {
    cancelRepo(schedule(50, 1));

    await service.cancelSchedule(50, ADMIN);

    assert.deepEqual(queued, []);
  });

  it('UC 2.26: cancelSchedule reports zero when no appointment was booked', async () => {
    cancelRepo(schedule(50, 1), { countBookedAppointments: async () => 0 });

    const result = await service.cancelSchedule(50, ADMIN);

    assert.equal(result.cancelledAppointments, 0);
    assert.equal(result.returnedSessions, 0);
  });

  it('UC 2.26: cancelSchedule rejects an unknown schedule with 404 NOT_FOUND', async () => {
    cancelRepo(null);

    await rejectsWith(service.cancelSchedule(50, ADMIN), 404, 'NOT_FOUND');
    assert.equal(calls.cancelSchedule, undefined);
  });

  it('UC 2.26: cancelSchedule rejects a Branch Manager when the schedule has no branch with 403 BRANCH_SCOPE_VIOLATION', async () => {
    cancelRepo(schedule(50, 1, { branch: null }));

    await rejectsWith(service.cancelSchedule(50, MANAGER), 403, 'BRANCH_SCOPE_VIOLATION');
  });

  it('UC 2.26: cancelSchedule lets the Admin cancel a schedule of any branch', async () => {
    cancelRepo(schedule(50, 1, { branch: { branchId: 9, branchName: 'Other' } }));

    const result = await service.cancelSchedule(50, ADMIN);

    assert.equal(result.status, 'CANCELLED');
  });

  it('UC 2.26: cancelSchedule rejects a schedule cancelled meanwhile by another request with 409 SCHEDULE_STATE_INVALID', async () => {
    cancelRepo(schedule(50, 1), { cancelSchedule: async () => false });

    await rejectsWith(service.cancelSchedule(50, ADMIN), 409, 'SCHEDULE_STATE_INVALID');
  });

  it('UC 2.26: cancelSchedule turns trigger error 50032 into 409 SCHEDULE_STATE_INVALID', async () => {
    cancelRepo(schedule(50, 1), {
      cancelSchedule: async () => {
        throw dbError(50032);
      },
    });

    await rejectsWith(service.cancelSchedule(50, ADMIN), 409, 'SCHEDULE_STATE_INVALID');
  });
});
