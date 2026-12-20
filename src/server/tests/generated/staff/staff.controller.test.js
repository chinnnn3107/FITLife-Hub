'use strict';
const { test, describe, afterEach } = require('node:test');
const { assert, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');

const staffService = require('../../../src/modules/staff/staff.service');
const { AppError, msg, notFound, conflict, forbidden, validation } = require('../../../src/shared/errors');
const controller = require('../../../src/modules/staff/staff.controller');

afterEach(() => restoreFakes());

// ---------- fakes of req and res ----------

function makeRes() {
  const res = {
    statusCode: null,
    body: undefined,
    headers: {},
    calls: { status: 0, json: 0 },
    status(code) {
      this.calls.status += 1;
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.calls.json += 1;
      this.body = body;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
    },
  };
  return res;
}

function makeReq(overrides) {
  const logs = [];
  const req = {
    body: {},
    params: {},
    validatedQuery: {},
    user: { accountId: 1, personId: 10, role: 'ADMIN' },
    log: {
      info: (obj, text) => logs.push({ obj, text }),
    },
    ...overrides,
  };
  return { req, logs };
}

function staffError(code) {
  return conflict(code, msg(code, code));
}

function assertNoResponse(res, logs) {
  assert.equal(res.calls.status, 0);
  assert.equal(res.calls.json, 0);
  assert.deepEqual(res.headers, {});
  if (logs) assert.equal(logs.length, 0);
}

// ---------- module ----------

describe('staff.controller exports', () => {
  test('exports every handler of /employees, /salary-report and /pt-commissions', () => {
    assert.deepEqual(Object.keys(controller).sort(), [
      'createEmployee',
      'getEmployee',
      'getPtCommissions',
      'getSalaryReport',
      'listBranchAssignments',
      'listEmployees',
      'terminateEmployee',
      'transferEmployee',
      'updateEmployee',
      'updateSalary',
    ]);
  });
});

// ---------- createEmployee ----------

describe('createEmployee', () => {
  test('UC 2.1: createEmployee passes the body to the service and answers 201 with a Location header', async () => {
    const body = { fullName: 'Nguyen Van A', role: 'PT', branchId: 2 };
    const employee = { employeeId: 55, role: 'PT', fullName: 'Nguyen Van A' };
    const calls = [];
    useFakes(staffService, {
      createEmployee: async (data) => {
        calls.push(data);
        return employee;
      },
    });
    const { req, logs } = makeReq({ body, user: { accountId: 7, personId: 3, role: 'ADMIN' } });
    const res = makeRes();

    await controller.createEmployee(req, res);

    assert.deepEqual(calls, [body]);
    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.body, { data: employee });
    assert.equal(res.headers.Location, '/api/v1/employees/55');
    assert.deepEqual(logs, [{ obj: { employeeId: 55, role: 'PT', by: 7 }, text: 'Employee created' }]);
  });

  test('UC 2.1: createEmployee lets 409 BRANCH_ALREADY_HAS_MANAGER reach the error handler', async () => {
    useFakes(staffService, { createEmployee: async () => { throw staffError('BRANCH_ALREADY_HAS_MANAGER'); } });
    const { req, logs } = makeReq({ body: { role: 'BRANCH_MANAGER', branchId: 1 } });
    const res = makeRes();
    await rejectsWith(controller.createEmployee(req, res), 409, 'BRANCH_ALREADY_HAS_MANAGER');
    assertNoResponse(res, logs);
  });

  test('UC 2.1: createEmployee lets 409 DUPLICATE_VALUE reach the error handler', async () => {
    useFakes(staffService, {
      createEmployee: async () => {
        throw new AppError(409, 'DUPLICATE_VALUE', msg('x', 'x'), [{ field: 'email', code: 'DUPLICATE_VALUE' }]);
      },
    });
    const { req, logs } = makeReq({ body: { email: 'a@b.c' } });
    const res = makeRes();
    await rejectsWith(controller.createEmployee(req, res), 409, 'DUPLICATE_VALUE');
    assertNoResponse(res, logs);
  });

  test('UC 2.1: createEmployee lets 404 NOT_FOUND of an unknown branch reach the error handler', async () => {
    useFakes(staffService, { createEmployee: async () => { throw notFound('branch'); } });
    const { req, logs } = makeReq({ body: { branchId: 999 } });
    const res = makeRes();
    await rejectsWith(controller.createEmployee(req, res), 404, 'NOT_FOUND');
    assertNoResponse(res, logs);
  });

  test('UC 2.1: createEmployee lets a mapped SQL unique key error (2627) reach the error handler as 409 DUPLICATE_VALUE', async () => {
    useFakes(staffService, { createEmployee: async () => { throw dbError(2627); } });
    const { req, logs } = makeReq({ body: {} });
    const res = makeRes();
    await rejectsWith(controller.createEmployee(req, res), 409, 'DUPLICATE_VALUE');
    assertNoResponse(res, logs);
  });
});

// ---------- listEmployees ----------

describe('listEmployees', () => {
  test('UC 2.25: listEmployees passes the validated query and the user and answers 200 with data and meta', async () => {
    const query = { page: 2, pageSize: 10, role: 'PT' };
    const user = { accountId: 4, personId: 8, role: 'BRANCH_MANAGER', branchId: 3 };
    const page = { data: [{ employeeId: 1 }, { employeeId: 2 }], meta: { page: 2, pageSize: 10, total: 12 } };
    const calls = [];
    useFakes(staffService, {
      listEmployees: async (q, u) => {
        calls.push([q, u]);
        return page;
      },
    });
    const { req } = makeReq({ validatedQuery: query, user, query: { page: 'raw' } });
    const res = makeRes();

    await controller.listEmployees(req, res);

    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], query);
    assert.equal(calls[0][1], user);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: page.data, meta: page.meta });
  });

  test('UC 2.25: listEmployees answers 200 with only data when the service gives no meta', async () => {
    useFakes(staffService, { listEmployees: async () => ({ data: [] }) });
    const { req } = makeReq();
    const res = makeRes();
    await controller.listEmployees(req, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [] });
  });

  test('UC 2.25: listEmployees lets 403 BRANCH_SCOPE_VIOLATION reach the error handler', async () => {
    useFakes(staffService, {
      listEmployees: async () => { throw new AppError(403, 'BRANCH_SCOPE_VIOLATION', msg('x', 'x')); },
    });
    const { req } = makeReq({ validatedQuery: { branchId: 9 } });
    const res = makeRes();
    await rejectsWith(controller.listEmployees(req, res), 403, 'BRANCH_SCOPE_VIOLATION');
    assertNoResponse(res);
  });
});

// ---------- getEmployee ----------

describe('getEmployee', () => {
  test('UC 2.25: getEmployee passes the employeeId param and the user and answers 200', async () => {
    const employee = { employeeId: 12, fullName: 'B' };
    const calls = [];
    useFakes(staffService, {
      getEmployee: async (id, u) => {
        calls.push([id, u]);
        return employee;
      },
    });
    const { req } = makeReq({ params: { employeeId: 12 } });
    const res = makeRes();

    await controller.getEmployee(req, res);

    assert.deepEqual(calls, [[12, req.user]]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: employee });
  });

  test('UC 2.25: getEmployee passes "me" unchanged so the service resolves the signed-in employee', async () => {
    const calls = [];
    useFakes(staffService, {
      getEmployee: async (id) => {
        calls.push(id);
        return { employeeId: 10 };
      },
    });
    const { req } = makeReq({ params: { employeeId: 'me' } });
    const res = makeRes();
    await controller.getEmployee(req, res);
    assert.deepEqual(calls, ['me']);
    assert.deepEqual(res.body, { data: { employeeId: 10 } });
  });

  test('UC 2.25: getEmployee lets 404 NOT_FOUND reach the error handler', async () => {
    useFakes(staffService, { getEmployee: async () => { throw notFound('employee'); } });
    const { req } = makeReq({ params: { employeeId: 404 } });
    const res = makeRes();
    await rejectsWith(controller.getEmployee(req, res), 404, 'NOT_FOUND');
    assertNoResponse(res);
  });

  test('UC 2.25: getEmployee lets 403 FORBIDDEN of another employee reach the error handler', async () => {
    useFakes(staffService, { getEmployee: async () => { throw forbidden(); } });
    const { req } = makeReq({ params: { employeeId: 99 }, user: { accountId: 2, personId: 5, role: 'PT' } });
    const res = makeRes();
    await rejectsWith(controller.getEmployee(req, res), 403, 'FORBIDDEN');
    assertNoResponse(res);
  });
});

// ---------- updateEmployee ----------

describe('updateEmployee', () => {
  test('UC 2.25: updateEmployee passes the id, the body and the admin, logs and answers 200', async () => {
    const body = { phone: '0900000000' };
    const employee = { employeeId: 21, phone: '0900000000' };
    const calls = [];
    useFakes(staffService, {
      updateEmployee: async (id, b, admin) => {
        calls.push([id, b, admin]);
        return employee;
      },
    });
    const { req, logs } = makeReq({ params: { employeeId: 21 }, body, user: { accountId: 6, personId: 1, role: 'ADMIN' } });
    const res = makeRes();

    await controller.updateEmployee(req, res);

    assert.deepEqual(calls, [[21, body, req.user]]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: employee });
    assert.deepEqual(logs, [{ obj: { employeeId: 21, by: 6 }, text: 'Employee updated' }]);
  });

  for (const code of ['CANNOT_CHANGE_OWN_ROLE', 'WORK_SCHEDULES_NOT_CANCELLED', 'GROUP_SESSIONS_NOT_RESOLVED', 'EMPLOYEE_LEFT']) {
    test(`UC 2.25: updateEmployee lets 409 ${code} reach the error handler`, async () => {
      useFakes(staffService, { updateEmployee: async () => { throw staffError(code); } });
      const { req, logs } = makeReq({ params: { employeeId: 21 }, body: { role: 'RECEPTIONIST' } });
      const res = makeRes();
      await rejectsWith(controller.updateEmployee(req, res), 409, code);
      assertNoResponse(res, logs);
    });
  }

  test('UC 2.25: updateEmployee lets 422 VALIDATION_ERROR reach the error handler', async () => {
    useFakes(staffService, { updateEmployee: async () => { throw validation([{ field: 'role', code: 'INVALID_VALUE' }]); } });
    const { req, logs } = makeReq({ params: { employeeId: 21 }, body: { role: 'X' } });
    const res = makeRes();
    await rejectsWith(controller.updateEmployee(req, res), 422, 'VALIDATION_ERROR');
    assertNoResponse(res, logs);
  });
});

// ---------- listBranchAssignments ----------

describe('listBranchAssignments', () => {
  test('UC 2.25: listBranchAssignments passes only the employeeId and answers 200 with the list', async () => {
    const assignments = [
      { branchAssignmentId: 1, branchId: 2, startDate: '2026-01-01', endDate: '2026-06-30' },
      { branchAssignmentId: 2, branchId: 3, startDate: '2026-07-01', endDate: null },
    ];
    const calls = [];
    useFakes(staffService, {
      listBranchAssignments: async (...args) => {
        calls.push(args);
        return assignments;
      },
    });
    const { req } = makeReq({ params: { employeeId: 30 } });
    const res = makeRes();

    await controller.listBranchAssignments(req, res);

    assert.deepEqual(calls, [[30]]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: assignments });
  });

  test('UC 2.25: listBranchAssignments answers 200 with an empty list', async () => {
    useFakes(staffService, { listBranchAssignments: async () => [] });
    const { req } = makeReq({ params: { employeeId: 30 } });
    const res = makeRes();
    await controller.listBranchAssignments(req, res);
    assert.deepEqual(res.body, { data: [] });
  });

  test('UC 2.25: listBranchAssignments lets 404 NOT_FOUND reach the error handler', async () => {
    useFakes(staffService, { listBranchAssignments: async () => { throw notFound('employee'); } });
    const { req } = makeReq({ params: { employeeId: 404 } });
    const res = makeRes();
    await rejectsWith(controller.listBranchAssignments(req, res), 404, 'NOT_FOUND');
    assertNoResponse(res);
  });
});

// ---------- transferEmployee ----------

describe('transferEmployee', () => {
  test('UC 2.25: transferEmployee passes the id and the body, logs the target branch and answers 201 without Location', async () => {
    const body = { branchId: 4, startDate: '2027-01-01' };
    const result = { branchAssignmentId: 77, branchId: 4, startDate: '2027-01-01' };
    const calls = [];
    useFakes(staffService, {
      transferEmployee: async (id, b) => {
        calls.push([id, b]);
        return result;
      },
    });
    const { req, logs } = makeReq({ params: { employeeId: 31 }, body, user: { accountId: 9, personId: 1, role: 'ADMIN' } });
    const res = makeRes();

    await controller.transferEmployee(req, res);

    assert.deepEqual(calls, [[31, body]]);
    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.body, { data: result });
    assert.equal(res.headers.Location, undefined);
    assert.deepEqual(logs, [{ obj: { employeeId: 31, branchId: 4, by: 9 }, text: 'Employee transferred' }]);
  });

  for (const code of ['ASSIGNMENT_OVERLAP', 'BRANCH_ALREADY_HAS_MANAGER', 'EMPLOYEE_LEFT', 'GROUP_SESSIONS_NOT_RESOLVED']) {
    test(`UC 2.25: transferEmployee lets 409 ${code} reach the error handler`, async () => {
      useFakes(staffService, { transferEmployee: async () => { throw staffError(code); } });
      const { req, logs } = makeReq({ params: { employeeId: 31 }, body: { branchId: 4 } });
      const res = makeRes();
      await rejectsWith(controller.transferEmployee(req, res), 409, code);
      assertNoResponse(res, logs);
    });
  }

  test('UC 2.25: transferEmployee lets 404 NOT_FOUND reach the error handler', async () => {
    useFakes(staffService, { transferEmployee: async () => { throw notFound('branch'); } });
    const { req, logs } = makeReq({ params: { employeeId: 31 }, body: { branchId: 999 } });
    const res = makeRes();
    await rejectsWith(controller.transferEmployee(req, res), 404, 'NOT_FOUND');
    assertNoResponse(res, logs);
  });
});

// ---------- terminateEmployee ----------

describe('terminateEmployee', () => {
  test('UC 2.37: terminateEmployee passes the id, the terminationDate and the admin, logs and answers 200', async () => {
    const result = {
      employeeId: 40,
      status: 'LEFT',
      terminationDate: '2027-02-01',
      accountStatus: 'DISABLED',
      endedAssignment: { branchAssignmentId: 5, endDate: '2027-02-01' },
      cancelledSchedules: 3,
      cancelledAppointments: 2,
      returnedSessions: 2,
    };
    const calls = [];
    useFakes(staffService, {
      terminateEmployee: async (id, date, admin) => {
        calls.push([id, date, admin]);
        return result;
      },
    });
    const { req, logs } = makeReq({
      params: { employeeId: 40 },
      body: { terminationDate: '2027-02-01', note: 'ignored' },
      user: { accountId: 11, personId: 1, role: 'ADMIN' },
    });
    const res = makeRes();

    await controller.terminateEmployee(req, res);

    assert.deepEqual(calls, [[40, '2027-02-01', req.user]]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: result });
    assert.deepEqual(logs, [{ obj: { employeeId: 40, by: 11 }, text: 'Employee terminated' }]);
  });

  test('UC 2.37: terminateEmployee passes undefined when the body has no terminationDate', async () => {
    const calls = [];
    useFakes(staffService, {
      terminateEmployee: async (id, date) => {
        calls.push(date);
        throw validation([{ field: 'terminationDate', code: 'REQUIRED' }]);
      },
    });
    const { req, logs } = makeReq({ params: { employeeId: 40 }, body: {} });
    const res = makeRes();
    await rejectsWith(controller.terminateEmployee(req, res), 422, 'VALIDATION_ERROR');
    assert.deepEqual(calls, [undefined]);
    assertNoResponse(res, logs);
  });

  for (const code of ['CANNOT_DISABLE_OWN_ACCOUNT', 'ALREADY_TERMINATED', 'GROUP_SESSIONS_NOT_RESOLVED']) {
    test(`UC 2.37: terminateEmployee lets 409 ${code} reach the error handler`, async () => {
      useFakes(staffService, { terminateEmployee: async () => { throw staffError(code); } });
      const { req, logs } = makeReq({ params: { employeeId: 40 }, body: { terminationDate: '2027-02-01' } });
      const res = makeRes();
      await rejectsWith(controller.terminateEmployee(req, res), 409, code);
      assertNoResponse(res, logs);
    });
  }

  test('UC 2.37: terminateEmployee lets 404 NOT_FOUND reach the error handler', async () => {
    useFakes(staffService, { terminateEmployee: async () => { throw notFound('employee'); } });
    const { req, logs } = makeReq({ params: { employeeId: 404 }, body: { terminationDate: '2027-02-01' } });
    const res = makeRes();
    await rejectsWith(controller.terminateEmployee(req, res), 404, 'NOT_FOUND');
    assertNoResponse(res, logs);
  });
});

// ---------- updateSalary ----------

describe('updateSalary', () => {
  test('UC 2.27: updateSalary passes the id and the body, logs and answers 200', async () => {
    const body = { baseSalary: 9000000, sessionCommission: 150000 };
    const result = { employeeId: 50, baseSalary: 9000000, sessionCommission: 150000 };
    const calls = [];
    useFakes(staffService, {
      updateSalary: async (id, b) => {
        calls.push([id, b]);
        return result;
      },
    });
    const { req, logs } = makeReq({ params: { employeeId: 50 }, body, user: { accountId: 12, personId: 1, role: 'ADMIN' } });
    const res = makeRes();

    await controller.updateSalary(req, res);

    assert.deepEqual(calls, [[50, body]]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: result });
    assert.deepEqual(logs, [{ obj: { employeeId: 50, by: 12 }, text: 'Salary changed' }]);
  });

  test('UC 2.27: updateSalary lets 409 EMPLOYEE_LEFT reach the error handler', async () => {
    useFakes(staffService, { updateSalary: async () => { throw staffError('EMPLOYEE_LEFT'); } });
    const { req, logs } = makeReq({ params: { employeeId: 50 }, body: { baseSalary: 1 } });
    const res = makeRes();
    await rejectsWith(controller.updateSalary(req, res), 409, 'EMPLOYEE_LEFT');
    assertNoResponse(res, logs);
  });

  test('UC 2.27: updateSalary lets 422 VALIDATION_ERROR when a non-PT gets a session commission', async () => {
    useFakes(staffService, {
      updateSalary: async () => { throw validation([{ field: 'sessionCommission', code: 'INVALID_VALUE' }]); },
    });
    const { req, logs } = makeReq({ params: { employeeId: 50 }, body: { sessionCommission: 100000 } });
    const res = makeRes();
    await rejectsWith(controller.updateSalary(req, res), 422, 'VALIDATION_ERROR');
    assertNoResponse(res, logs);
  });

  test('UC 2.27: updateSalary lets 404 NOT_FOUND reach the error handler', async () => {
    useFakes(staffService, { updateSalary: async () => { throw notFound('employee'); } });
    const { req, logs } = makeReq({ params: { employeeId: 404 }, body: { baseSalary: 1 } });
    const res = makeRes();
    await rejectsWith(controller.updateSalary(req, res), 404, 'NOT_FOUND');
    assertNoResponse(res, logs);
  });
});

// ---------- getSalaryReport ----------

describe('getSalaryReport', () => {
  test('UC 2.29: getSalaryReport passes the validated query and answers 200 with the report', async () => {
    const query = { month: '2026-11', branchId: 2 };
    const report = [
      {
        employee: { employeeId: 1, fullName: 'A', role: 'PT', status: 'ACTIVE' },
        baseSalary: 8000000,
        commissionsByBranch: [{ branch: { branchId: 2 }, sessions: 4, total: 600000 }],
        ptCommission: 600000,
        grossPay: 8600000,
        isSalaryMissing: false,
      },
    ];
    const calls = [];
    useFakes(staffService, {
      getSalaryReport: async (...args) => {
        calls.push(args);
        return report;
      },
    });
    const { req } = makeReq({ validatedQuery: query });
    const res = makeRes();

    await controller.getSalaryReport(req, res);

    assert.equal(calls.length, 1);
    assert.equal(calls[0].length, 1);
    assert.equal(calls[0][0], query);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: report });
  });

  test('UC 2.29: getSalaryReport lets 422 VALIDATION_ERROR reach the error handler', async () => {
    useFakes(staffService, { getSalaryReport: async () => { throw validation([{ field: 'month', code: 'INVALID_FORMAT' }]); } });
    const { req } = makeReq({ validatedQuery: { month: 'bad' } });
    const res = makeRes();
    await rejectsWith(controller.getSalaryReport(req, res), 422, 'VALIDATION_ERROR');
    assertNoResponse(res);
  });

  test('UC 2.29: getSalaryReport lets a deadlock (1205) reach the error handler as 503 SERVICE_UNAVAILABLE', async () => {
    useFakes(staffService, { getSalaryReport: async () => { throw dbError(1205); } });
    const { req } = makeReq({ validatedQuery: { month: '2026-11' } });
    const res = makeRes();
    await rejectsWith(controller.getSalaryReport(req, res), 503, 'SERVICE_UNAVAILABLE');
    assertNoResponse(res);
  });
});

// ---------- getPtCommissions ----------

describe('getPtCommissions', () => {
  test('UC 2.28: getPtCommissions passes the validated query and the user and answers 200', async () => {
    const query = { month: '2026-11', trainerId: 20 };
    const user = { accountId: 3, personId: 20, role: 'PT' };
    const commission = { lines: [{ appointmentId: 1, commission: 150000 }], totalsByBranch: [] };
    const calls = [];
    useFakes(staffService, {
      getPtCommissions: async (q, u) => {
        calls.push([q, u]);
        return commission;
      },
    });
    const { req } = makeReq({ validatedQuery: query, user });
    const res = makeRes();

    await controller.getPtCommissions(req, res);

    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], query);
    assert.equal(calls[0][1], user);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: commission });
  });

  test('UC 2.28: getPtCommissions lets 403 FORBIDDEN of another PT reach the error handler', async () => {
    useFakes(staffService, { getPtCommissions: async () => { throw forbidden(); } });
    const { req } = makeReq({ validatedQuery: { month: '2026-11', trainerId: 99 }, user: { accountId: 3, personId: 20, role: 'PT' } });
    const res = makeRes();
    await rejectsWith(controller.getPtCommissions(req, res), 403, 'FORBIDDEN');
    assertNoResponse(res);
  });
});
