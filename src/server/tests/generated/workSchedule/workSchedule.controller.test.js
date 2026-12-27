'use strict';
// Unit tests of src/modules/workSchedule/workSchedule.controller.js.
// The controller calls workScheduleService.<fn> when a request comes in, so the service is replaced on its
// exports with useFakes. No database, network or real time is used.
const {
  assert,
  rejectsWith,
  dbError,
  useFakes,
  restoreFakes,
} = require('../../helpers');

const { describe, it, afterEach } = require('node:test');
const { AppError, notFound, forbidden, validation, branchScopeViolation } = require('../../../src/shared/errors');
const workScheduleService = require('../../../src/modules/workSchedule/workSchedule.service');
const controller = require('../../../src/modules/workSchedule/workSchedule.controller');

// A fake Express response that records what the handler sent.
function fakeRes() {
  const res = {
    statusCode: undefined,
    body: undefined,
    headers: {},
    ended: false,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      return res;
    },
    setHeader(name, value) {
      res.headers[name] = value;
    },
    end() {
      res.ended = true;
      return res;
    },
  };
  return res;
}

// A fake request with a logger that records its calls.
function fakeReq(fields) {
  const logs = [];
  const req = Object.assign(
    {
      params: {},
      body: {},
      validatedQuery: {},
      user: { accountId: 7, personId: 70, role: 'BRANCH_MANAGER', branchId: 1 },
      log: {
        info(obj, message) {
          logs.push({ obj: obj, message: message });
        },
      },
    },
    fields || {},
  );
  req.logs = logs;
  return req;
}

// A contract error as the service throws it (status, code).
function contractError(status, code) {
  return new AppError(status, code, { vi: code, en: code });
}

afterEach(() => {
  restoreFakes();
});

describe('workSchedule.controller exports', () => {
  it('exports every handler of the work shifts and work schedules', () => {
    assert.deepEqual(Object.keys(controller).sort(), [
      'cancelSchedule',
      'createSchedules',
      'createShift',
      'deleteShift',
      'listSchedules',
      'listShifts',
      'updateShift',
    ]);
  });
});

describe('listShifts', () => {
  it('UC 2.24: listShifts answers 200 with the whole list and no meta', async () => {
    const shifts = [
      { shiftId: 1, shiftName: 'Morning', startTime: '06:00', endTime: '12:00' },
      { shiftId: 2, shiftName: 'Afternoon', startTime: '12:00', endTime: '18:00' },
    ];
    let calls = 0;
    useFakes(workScheduleService, {
      listShifts: async (...args) => {
        calls += 1;
        assert.equal(args.length, 0);
        return shifts;
      },
    });
    const res = fakeRes();
    await controller.listShifts(fakeReq(), res);
    assert.equal(calls, 1);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: shifts });
    assert.equal('meta' in res.body, false);
  });

  it('UC 2.24: listShifts answers 200 with an empty list when there is no shift', async () => {
    useFakes(workScheduleService, { listShifts: async () => [] });
    const res = fakeRes();
    await controller.listShifts(fakeReq(), res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [] });
  });

  it('UC 2.24: listShifts passes a service error on and sends nothing', async () => {
    useFakes(workScheduleService, {
      listShifts: async () => {
        throw dbError(1205);
      },
    });
    const res = fakeRes();
    await assert.rejects(controller.listShifts(fakeReq(), res), (err) => err.name === 'AppError');
    assert.equal(res.statusCode, undefined);
    assert.equal(res.body, undefined);
  });
});

describe('createShift', () => {
  const body = { shiftName: 'Morning', startTime: '06:00', endTime: '12:00' };

  it('UC 2.24: createShift answers 201 with the shift and the Location of the new shift', async () => {
    const shift = { shiftId: 5, shiftName: 'Morning', startTime: '06:00', endTime: '12:00', isUsed: false };
    let received;
    useFakes(workScheduleService, {
      createShift: async (b) => {
        received = b;
        return shift;
      },
    });
    const res = fakeRes();
    await controller.createShift(fakeReq({ body: body }), res);
    assert.deepEqual(received, body);
    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.body, { data: shift });
    assert.equal(res.headers.Location, '/api/v1/work-shifts/5');
  });

  it('UC 2.24: createShift passes SHIFT_OVERLAP (409) on', async () => {
    useFakes(workScheduleService, {
      createShift: async () => {
        throw contractError(409, 'SHIFT_OVERLAP');
      },
    });
    const res = fakeRes();
    await rejectsWith(controller.createShift(fakeReq({ body: body }), res), 409, 'SHIFT_OVERLAP');
    assert.equal(res.statusCode, undefined);
    assert.deepEqual(res.headers, {});
  });

  it('UC 2.24: createShift passes SHIFT_NOT_ON_SLOT_BOUNDARY (422) on', async () => {
    useFakes(workScheduleService, {
      createShift: async () => {
        throw contractError(422, 'SHIFT_NOT_ON_SLOT_BOUNDARY');
      },
    });
    await rejectsWith(controller.createShift(fakeReq({ body: body }), fakeRes()), 422, 'SHIFT_NOT_ON_SLOT_BOUNDARY');
  });

  it('UC 2.24: createShift passes DUPLICATE_VALUE (409) on when the shift name is used', async () => {
    useFakes(workScheduleService, {
      createShift: async () => {
        throw contractError(409, 'DUPLICATE_VALUE');
      },
    });
    await rejectsWith(controller.createShift(fakeReq({ body: body }), fakeRes()), 409, 'DUPLICATE_VALUE');
  });
});

describe('updateShift', () => {
  it('UC 2.24: updateShift answers 200 with the changed shift', async () => {
    const shift = { shiftId: 3, shiftName: 'Evening', startTime: '18:00', endTime: '22:00', isUsed: false };
    let received;
    useFakes(workScheduleService, {
      updateShift: async (shiftId, b) => {
        received = { shiftId: shiftId, body: b };
        return shift;
      },
    });
    const res = fakeRes();
    await controller.updateShift(fakeReq({ params: { shiftId: 3 }, body: { shiftName: 'Evening' } }), res);
    assert.deepEqual(received, { shiftId: 3, body: { shiftName: 'Evening' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: shift });
  });

  it('UC 2.24: updateShift passes NOT_FOUND (404) on for an unknown shift', async () => {
    useFakes(workScheduleService, {
      updateShift: async () => {
        throw notFound('workShift');
      },
    });
    const res = fakeRes();
    await rejectsWith(controller.updateShift(fakeReq({ params: { shiftId: 99 }, body: {} }), res), 404, 'NOT_FOUND');
    assert.equal(res.statusCode, undefined);
  });

  it('UC 2.24: updateShift passes IN_USE (409) on for a shift used by a work schedule', async () => {
    useFakes(workScheduleService, {
      updateShift: async () => {
        throw contractError(409, 'IN_USE');
      },
    });
    await rejectsWith(
      controller.updateShift(fakeReq({ params: { shiftId: 3 }, body: { endTime: '23:00' } }), fakeRes()),
      409,
      'IN_USE',
    );
  });

  it('UC 2.24: updateShift passes VALIDATION_ERROR (422) on when the start is not before the end', async () => {
    useFakes(workScheduleService, {
      updateShift: async () => {
        throw validation([{ field: 'endTime', code: 'OUT_OF_RANGE' }]);
      },
    });
    await rejectsWith(
      controller.updateShift(fakeReq({ params: { shiftId: 3 }, body: { endTime: '05:00' } }), fakeRes()),
      422,
      'VALIDATION_ERROR',
    );
  });
});

describe('deleteShift', () => {
  it('UC 2.24: deleteShift answers 204 with no body', async () => {
    let receivedId;
    useFakes(workScheduleService, {
      deleteShift: async (shiftId) => {
        receivedId = shiftId;
      },
    });
    const res = fakeRes();
    await controller.deleteShift(fakeReq({ params: { shiftId: 4 } }), res);
    assert.equal(receivedId, 4);
    assert.equal(res.statusCode, 204);
    assert.equal(res.ended, true);
    assert.equal(res.body, undefined);
  });

  it('UC 2.24: deleteShift passes NOT_FOUND (404) on and sends nothing', async () => {
    useFakes(workScheduleService, {
      deleteShift: async () => {
        throw notFound('workShift');
      },
    });
    const res = fakeRes();
    await rejectsWith(controller.deleteShift(fakeReq({ params: { shiftId: 99 } }), res), 404, 'NOT_FOUND');
    assert.equal(res.statusCode, undefined);
    assert.equal(res.ended, false);
  });

  it('UC 2.24: deleteShift passes IN_USE (409) on for a shift used by a work schedule', async () => {
    useFakes(workScheduleService, {
      deleteShift: async () => {
        throw contractError(409, 'IN_USE');
      },
    });
    await rejectsWith(controller.deleteShift(fakeReq({ params: { shiftId: 4 } }), fakeRes()), 409, 'IN_USE');
  });
});

describe('listSchedules', () => {
  it('UC 2.16, 2.26: listSchedules answers 200 with one page and its meta', async () => {
    const query = { page: 2, pageSize: 10, branchId: 1, from: '2026-11-01', to: '2026-11-30' };
    const user = { accountId: 7, personId: 70, role: 'BRANCH_MANAGER', branchId: 1 };
    const items = [{ workScheduleId: 11, workDate: '2026-11-15', status: 'SCHEDULED' }];
    const meta = { page: 2, pageSize: 10, totalItems: 11, totalPages: 2 };
    let received;
    useFakes(workScheduleService, {
      listSchedules: async (q, u) => {
        received = { query: q, user: u };
        return { data: items, meta: meta };
      },
    });
    const res = fakeRes();
    await controller.listSchedules(fakeReq({ validatedQuery: query, user: user, query: { page: 'raw' } }), res);
    // The handler reads the validated query, not the raw req.query.
    assert.deepEqual(received, { query: query, user: user });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: items, meta: meta });
  });

  it('UC 2.16, 2.26: listSchedules passes FORBIDDEN (403) on when a PT asks for another employee', async () => {
    useFakes(workScheduleService, {
      listSchedules: async () => {
        throw forbidden();
      },
    });
    const res = fakeRes();
    await rejectsWith(
      controller.listSchedules(
        fakeReq({ validatedQuery: { employeeId: 5 }, user: { accountId: 8, personId: 80, role: 'PT' } }),
        res,
      ),
      403,
      'FORBIDDEN',
    );
    assert.equal(res.statusCode, undefined);
  });

  it('UC 2.16, 2.26: listSchedules passes BRANCH_SCOPE_VIOLATION (403) on for another branch', async () => {
    useFakes(workScheduleService, {
      listSchedules: async () => {
        throw branchScopeViolation();
      },
    });
    await rejectsWith(
      controller.listSchedules(fakeReq({ validatedQuery: { branchId: 2 } }), fakeRes()),
      403,
      'BRANCH_SCOPE_VIOLATION',
    );
  });
});

describe('createSchedules', () => {
  const body = { employeeId: 20, workDate: '2026-11-15', shiftIds: [1, 2] };
  const user = { accountId: 7, personId: 70, role: 'BRANCH_MANAGER', branchId: 1 };

  it('UC 2.26: createSchedules answers 201 with the new schedules and logs who created them', async () => {
    const list = [
      { workScheduleId: 31, workDate: '2026-11-15', status: 'SCHEDULED', shift: { shiftId: 1 } },
      { workScheduleId: 32, workDate: '2026-11-15', status: 'SCHEDULED', shift: { shiftId: 2 } },
    ];
    let received;
    useFakes(workScheduleService, {
      createSchedules: async (b, u) => {
        received = { body: b, user: u };
        return list;
      },
    });
    const req = fakeReq({ body: body, user: user });
    const res = fakeRes();
    await controller.createSchedules(req, res);
    assert.deepEqual(received, { body: body, user: user });
    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.body, { data: list });
    // Several resources are created, so there is no single Location.
    assert.deepEqual(res.headers, {});
    assert.deepEqual(req.logs, [
      { obj: { employeeId: 20, workDate: '2026-11-15', by: 7 }, message: 'Work schedules created' },
    ]);
  });

  const errors = [
    [404, 'NOT_FOUND', () => notFound('employee')],
    [409, 'EMPLOYEE_LEFT', () => contractError(409, 'EMPLOYEE_LEFT')],
    [422, 'EMPLOYEE_NOT_SCHEDULABLE', () => contractError(422, 'EMPLOYEE_NOT_SCHEDULABLE')],
    [409, 'NO_BRANCH_ASSIGNMENT', () => contractError(409, 'NO_BRANCH_ASSIGNMENT')],
    [403, 'BRANCH_SCOPE_VIOLATION', () => branchScopeViolation()],
    [409, 'SHIFT_OUTSIDE_HOURS', () => contractError(409, 'SHIFT_OUTSIDE_HOURS')],
    [409, 'SCHEDULE_CONFLICT', () => contractError(409, 'SCHEDULE_CONFLICT')],
  ];
  for (const [status, code, make] of errors) {
    it(`UC 2.26: createSchedules passes ${code} (${status}) on without logging or answering`, async () => {
      useFakes(workScheduleService, {
        createSchedules: async () => {
          throw make();
        },
      });
      const req = fakeReq({ body: body, user: user });
      const res = fakeRes();
      await rejectsWith(controller.createSchedules(req, res), status, code);
      assert.deepEqual(req.logs, []);
      assert.equal(res.statusCode, undefined);
    });
  }
});

describe('cancelSchedule', () => {
  const user = { accountId: 7, personId: 70, role: 'BRANCH_MANAGER', branchId: 1 };

  it('UC 2.26: cancelSchedule answers 200 with the result and logs who cancelled it', async () => {
    const result = { workScheduleId: 41, status: 'CANCELLED', cancelledAppointments: 2, returnedSessions: 2 };
    let received;
    useFakes(workScheduleService, {
      cancelSchedule: async (id, u) => {
        received = { id: id, user: u };
        return result;
      },
    });
    const req = fakeReq({ params: { workScheduleId: 41 }, user: user });
    const res = fakeRes();
    await controller.cancelSchedule(req, res);
    assert.deepEqual(received, { id: 41, user: user });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: result });
    assert.deepEqual(req.logs, [{ obj: { workScheduleId: 41, by: 7 }, message: 'Work schedule cancelled' }]);
  });

  it('UC 2.26: cancelSchedule returns as many sessions as it cancels Booked appointments (PT-06)', async () => {
    const result = { workScheduleId: 42, status: 'CANCELLED', cancelledAppointments: 0, returnedSessions: 0 };
    useFakes(workScheduleService, { cancelSchedule: async () => result });
    const res = fakeRes();
    await controller.cancelSchedule(fakeReq({ params: { workScheduleId: 42 }, user: user }), res);
    assert.equal(res.body.data.returnedSessions, res.body.data.cancelledAppointments);
    assert.equal(res.body.data.status, 'CANCELLED');
  });

  const errors = [
    [404, 'NOT_FOUND', () => notFound('workSchedule')],
    [403, 'BRANCH_SCOPE_VIOLATION', () => branchScopeViolation()],
    [409, 'SCHEDULE_STATE_INVALID', () => contractError(409, 'SCHEDULE_STATE_INVALID')],
  ];
  for (const [status, code, make] of errors) {
    it(`UC 2.26: cancelSchedule passes ${code} (${status}) on without logging or answering`, async () => {
      useFakes(workScheduleService, {
        cancelSchedule: async () => {
          throw make();
        },
      });
      const req = fakeReq({ params: { workScheduleId: 41 }, user: user });
      const res = fakeRes();
      await rejectsWith(controller.cancelSchedule(req, res), status, code);
      assert.deepEqual(req.logs, []);
      assert.equal(res.statusCode, undefined);
    });
  }
});
