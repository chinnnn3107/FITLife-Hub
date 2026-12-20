'use strict';
const { assert, at, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');
const { describe, it, afterEach, after } = require('node:test');

// staff.repository destructures `query` from db/unitOfWork when it loads, so the export is replaced
// before the repository is required. The replacement forwards to fakeDb.query, which each test stubs.
const unitOfWork = require('../../../src/db/unitOfWork');
const { sql } = require('../../../src/db/pool');
const realQuery = unitOfWork.query;
const fakeDb = {
  query: async () => {
    throw new Error('query was called without a fake');
  },
};
unitOfWork.query = (...args) => fakeDb.query(...args);

const repo = require('../../../src/modules/staff/staff.repository');

const TX = { fake: 'tx' };

/** Stubs query with `result` and records every call. */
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

/** Stubs query so that it rejects with `err`. */
function failQuery(err) {
  useFakes(fakeDb, {
    query: async () => {
      throw err;
    },
  });
}

/** The values of the parameters, without their SQL types. */
function valuesOf(params) {
  const values = {};
  for (const name of Object.keys(params)) {
    values[name] = params[name][1];
  }
  return values;
}

function employeeRow(overrides) {
  return Object.assign(
    {
      EmployeeID: 12,
      FullName: 'Nguyen Van A',
      PhoneNumber: '0901234567',
      Role: 'PT',
      Status: 'Working',
      HireDate: at('2026-03-01 00:00'),
      TerminationDate: null,
      BaseSalary: '8000000',
      SessionCommission: '150000',
      AccountID: 30,
      Email: 'pt@example.test',
      AccountStatus: 'Active',
      BranchAssignmentID: 5,
      BranchID: 2,
      BranchName: 'District 1',
      StartDate: at('2026-03-01 00:00'),
      EndDate: null,
      TotalItems: 3,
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

describe('listEmployees', () => {
  it('UC 2.25: listEmployees maps the rows and takes the total from the first row', async () => {
    const calls = stubQuery({ recordset: [employeeRow()] });

    const page = await repo.listEmployees(null, {}, { offset: 0, limit: 20 });

    assert.equal(page.totalItems, 3);
    assert.deepEqual(page.items, [
      {
        employeeId: 12,
        accountId: 30,
        fullName: 'Nguyen Van A',
        phoneNumber: '0901234567',
        email: 'pt@example.test',
        role: 'PT',
        status: 'WORKING',
        accountStatus: 'ACTIVE',
        hireDate: '2026-03-01',
        terminationDate: null,
        branch: { branchId: 2, branchName: 'District 1' },
        branchAssignment: { branchAssignmentId: 5, startDate: '2026-03-01', endDate: null },
        baseSalary: 8000000,
        sessionCommission: 150000,
      },
    ]);
    assert.equal(calls[0].executor, null);
  });

  it('UC 2.25: listEmployees sends null filters and salaryMissing 0 when no filter is given', async () => {
    const calls = stubQuery({ recordset: [] });

    await repo.listEmployees(null, {}, { offset: 40, limit: 20 });

    assert.deepEqual(valuesOf(calls[0].params), {
      branchId: null,
      role: null,
      status: null,
      salaryMissing: 0,
      q: null,
      offset: 40,
      limit: 20,
    });
    assert.equal(calls[0].params.branchId[0], sql.Int);
    assert.equal(calls[0].params.salaryMissing[0], sql.Bit);
  });

  it('UC 2.25: listEmployees wraps the search text in % and sets salaryMissing 1', async () => {
    const calls = stubQuery({ recordset: [] });

    await repo.listEmployees(
      TX,
      { branchId: 2, role: 'BranchManager', status: 'Left', isSalaryMissing: true, q: 'Lan' },
      { offset: 0, limit: 10 },
    );

    assert.equal(calls[0].executor, TX);
    assert.deepEqual(valuesOf(calls[0].params), {
      branchId: 2,
      role: 'BranchManager',
      status: 'Left',
      salaryMissing: 1,
      q: '%Lan%',
      offset: 0,
      limit: 10,
    });
  });

  it('UC 2.25: listEmployees returns no items and a total of 0 for an empty page', async () => {
    stubQuery({ recordset: [] });

    const page = await repo.listEmployees(null, {}, { offset: 0, limit: 20 });

    assert.deepEqual(page, { items: [], totalItems: 0 });
  });

  it('UC 2.25: listEmployees shows no branch for an employee without an open assignment', async () => {
    stubQuery({
      recordset: [
        employeeRow({
          BranchAssignmentID: null,
          BranchID: null,
          BranchName: null,
          StartDate: null,
          EndDate: null,
          BaseSalary: null,
          SessionCommission: null,
          Status: 'Left',
          AccountStatus: 'Disabled',
          TerminationDate: at('2026-10-01 00:00'),
        }),
      ],
    });

    const page = await repo.listEmployees(null, {}, { offset: 0, limit: 20 });
    const employee = page.items[0];

    assert.equal(employee.branch, null);
    assert.equal(employee.branchAssignment, null);
    assert.equal(employee.baseSalary, null);
    assert.equal(employee.sessionCommission, null);
    assert.equal(employee.status, 'LEFT');
    assert.equal(employee.accountStatus, 'DISABLED');
    assert.equal(employee.terminationDate, '2026-10-01');
  });

  it('UC 2.25: listEmployees passes a database error on', async () => {
    failQuery(dbError(1205));

    await rejectsWith(repo.listEmployees(null, {}, { offset: 0, limit: 20 }), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findEmployee', () => {
  it('UC 2.25: findEmployee returns the mapped employee', async () => {
    const calls = stubQuery({
      recordset: [employeeRow({ Role: 'BranchManager', EndDate: at('2026-12-31 00:00') })],
    });

    const employee = await repo.findEmployee(TX, 12);

    assert.equal(calls[0].executor, TX);
    assert.deepEqual(valuesOf(calls[0].params), { id: 12 });
    assert.equal(employee.employeeId, 12);
    assert.equal(employee.role, 'BRANCH_MANAGER');
    assert.equal(employee.branchAssignment.endDate, '2026-12-31');
  });

  it('UC 2.25: findEmployee returns null when no row is found', async () => {
    stubQuery({ recordset: [] });

    assert.equal(await repo.findEmployee(null, 99), null);
  });

  it('UC 2.25: findEmployee passes a database error on', async () => {
    failQuery(dbError(547));

    await rejectsWith(repo.findEmployee(null, 12), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('findUsedValues', () => {
  it('UC 2.1, 2.25: findUsedValues reports a used email (ACC-01) and a used phone number (ACC-05)', async () => {
    const calls = stubQuery({ recordset: [{ EmailUsed: true, PhoneUsed: true }] });

    const used = await repo.findUsedValues(TX, { email: 'a@example.test', phoneNumber: '0900000001' }, 12);

    assert.deepEqual(used, { email: true, phoneNumber: true });
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(valuesOf(calls[0].params), {
      email: 'a@example.test',
      phone: '0900000001',
      excludeId: 12,
    });
  });

  it('UC 2.1, 2.25: findUsedValues sends null for missing values and no excluded employee', async () => {
    const calls = stubQuery({ recordset: [{ EmailUsed: false, PhoneUsed: false }] });

    const used = await repo.findUsedValues(null, {});

    assert.deepEqual(used, { email: false, phoneNumber: false });
    assert.deepEqual(valuesOf(calls[0].params), { email: null, phone: null, excludeId: null });
  });

  it('UC 2.1, 2.25: findUsedValues passes a database error on', async () => {
    failQuery(dbError(1205));

    await rejectsWith(repo.findUsedValues(null, { email: 'a@example.test' }), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('createEmployee', () => {
  it('UC 2.1: createEmployee calls sp_CreateEmployee with the database role and returns the new id (ACC-07)', async () => {
    const calls = stubQuery({ recordset: [{ EmployeeID: 41 }] });

    const id = await repo.createEmployee(
      TX,
      {
        email: 'new@example.test',
        fullName: 'Tran Thi B',
        phoneNumber: '0912345678',
        role: 'BRANCH_MANAGER',
        baseSalary: 12000000,
        sessionCommission: 0,
        hireDate: '2026-12-01',
        branchId: 3,
      },
      'hashed-password',
    );

    assert.equal(id, 41);
    assert.equal(calls[0].executor, TX);
    assert.match(calls[0].text, /sp_CreateEmployee/);
    assert.deepEqual(valuesOf(calls[0].params), {
      email: 'new@example.test',
      passwordHash: 'hashed-password',
      fullName: 'Tran Thi B',
      phone: '0912345678',
      role: 'BranchManager',
      baseSalary: 12000000,
      sessionCommission: 0,
      hireDate: '2026-12-01',
      branchId: 3,
    });
    assert.equal(calls[0].params.baseSalary[0], sql.BigInt);
    assert.deepEqual(calls[0].params.hireDate[0], sql.VarChar(10));
  });

  it('UC 2.1: createEmployee sends null for a missing salary, commission, hire date and branch', async () => {
    const calls = stubQuery({ recordset: [{ EmployeeID: 42 }] });

    await repo.createEmployee(
      TX,
      { email: 'r@example.test', fullName: 'Le C', phoneNumber: '0987654321', role: 'RECEPTIONIST' },
      'hash',
    );

    const values = valuesOf(calls[0].params);
    assert.equal(values.role, 'Receptionist');
    assert.equal(values.baseSalary, null);
    assert.equal(values.sessionCommission, null);
    assert.equal(values.hireDate, null);
    assert.equal(values.branchId, null);
  });

  it('UC 2.1: createEmployee passes a duplicate email or phone as 409 DUPLICATE_VALUE', async () => {
    failQuery(dbError(2627));

    await rejectsWith(
      repo.createEmployee(TX, { email: 'x@example.test', role: 'PT' }, 'hash'),
      409,
      'DUPLICATE_VALUE',
    );
  });

  it('UC 2.1: createEmployee passes a THROW of the procedure as 409 BUSINESS_RULE_VIOLATION', async () => {
    failQuery(dbError(50000));

    await rejectsWith(
      repo.createEmployee(TX, { email: 'x@example.test', role: 'PT' }, 'hash'),
      409,
      'BUSINESS_RULE_VIOLATION',
    );
  });
});

describe('updateEmployee', () => {
  it('UC 2.25: updateEmployee saves the final values with the database role', async () => {
    const calls = stubQuery({ recordset: [], rowsAffected: [1] });

    const result = await repo.updateEmployee(TX, 12, {
      fullName: 'Nguyen Van A',
      phoneNumber: '0901234567',
      role: 'INSTRUCTOR',
      sessionCommission: 200000,
    });

    assert.equal(result, undefined);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(valuesOf(calls[0].params), {
      id: 12,
      fullName: 'Nguyen Van A',
      phone: '0901234567',
      role: 'Instructor',
      sessionCommission: 200000,
    });
  });

  it('UC 2.25: updateEmployee sends null for a missing session commission', async () => {
    const calls = stubQuery({ recordset: [], rowsAffected: [1] });

    await repo.updateEmployee(null, 12, { fullName: 'A', phoneNumber: '0900000000', role: 'PT' });

    assert.equal(calls[0].params.sessionCommission[1], null);
  });

  it('UC 2.25: updateEmployee passes the second Branch Manager trigger error as 409 BUSINESS_RULE_VIOLATION', async () => {
    failQuery(dbError(50000));

    await rejectsWith(
      repo.updateEmployee(TX, 12, { fullName: 'A', phoneNumber: '0900000000', role: 'BRANCH_MANAGER' }),
      409,
      'BUSINESS_RULE_VIOLATION',
    );
  });

  it('UC 2.25: updateEmployee passes a duplicate phone number as 409 DUPLICATE_VALUE', async () => {
    failQuery(dbError(2601));

    await rejectsWith(
      repo.updateEmployee(TX, 12, { fullName: 'A', phoneNumber: '0900000000', role: 'PT' }),
      409,
      'DUPLICATE_VALUE',
    );
  });
});

describe('findBranch', () => {
  it('UC 2.1, 2.25: findBranch returns the branch with its manager (BRA-03)', async () => {
    const calls = stubQuery({
      recordset: [{ BranchID: 2, BranchName: 'District 1', ManagerID: 8, ManagerName: 'Pham D' }],
    });

    const branch = await repo.findBranch(TX, 2);

    assert.deepEqual(branch, { branchId: 2, branchName: 'District 1', managerId: 8, managerName: 'Pham D' });
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(valuesOf(calls[0].params), { id: 2 });
  });

  it('UC 2.1, 2.25: findBranch returns a null manager for a branch without one', async () => {
    stubQuery({ recordset: [{ BranchID: 4, BranchName: 'Thu Duc', ManagerID: null, ManagerName: null }] });

    const branch = await repo.findBranch(null, 4);

    assert.equal(branch.managerId, null);
    assert.equal(branch.managerName, null);
  });

  it('UC 2.1, 2.25: findBranch returns null for an unknown branch', async () => {
    stubQuery({ recordset: [] });

    assert.equal(await repo.findBranch(null, 99), null);
  });

  it('UC 2.1, 2.25: findBranch passes a database error on', async () => {
    failQuery(dbError(1205));

    await rejectsWith(repo.findBranch(null, 2), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('listBranchAssignments', () => {
  it('UC 2.25: listBranchAssignments maps every assignment of the employee', async () => {
    const calls = stubQuery({
      recordset: [
        {
          BranchAssignmentID: 9,
          BranchID: 3,
          BranchName: 'District 3',
          StartDate: at('2026-11-01 00:00'),
          EndDate: null,
        },
        {
          BranchAssignmentID: 5,
          BranchID: 2,
          BranchName: 'District 1',
          StartDate: at('2026-03-01 00:00'),
          EndDate: at('2026-11-01 00:00'),
        },
      ],
    });

    const history = await repo.listBranchAssignments(TX, 12);

    assert.equal(calls[0].executor, TX);
    assert.deepEqual(valuesOf(calls[0].params), { id: 12 });
    assert.deepEqual(history, [
      {
        branchAssignmentId: 9,
        branch: { branchId: 3, branchName: 'District 3' },
        startDate: '2026-11-01',
        endDate: null,
      },
      {
        branchAssignmentId: 5,
        branch: { branchId: 2, branchName: 'District 1' },
        startDate: '2026-03-01',
        endDate: '2026-11-01',
      },
    ]);
  });

  it('UC 2.25: listBranchAssignments returns an empty list for an employee without assignments', async () => {
    stubQuery({ recordset: [] });

    assert.deepEqual(await repo.listBranchAssignments(null, 12), []);
  });

  it('UC 2.25: listBranchAssignments passes a database error on', async () => {
    failQuery(dbError(547));

    await rejectsWith(repo.listBranchAssignments(null, 12), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('findOpenAssignment', () => {
  it('UC 2.25, 2.37: findOpenAssignment returns the open assignment', async () => {
    const calls = stubQuery({
      recordset: [
        {
          BranchAssignmentID: 9,
          BranchID: 3,
          BranchName: 'District 3',
          StartDate: at('2026-11-01 00:00'),
          EndDate: null,
        },
      ],
    });

    const assignment = await repo.findOpenAssignment(TX, 12);

    assert.equal(calls[0].executor, TX);
    assert.deepEqual(valuesOf(calls[0].params), { id: 12 });
    assert.deepEqual(assignment, {
      branchAssignmentId: 9,
      branch: { branchId: 3, branchName: 'District 3' },
      startDate: '2026-11-01',
      endDate: null,
    });
  });

  it('UC 2.25, 2.37: findOpenAssignment returns null when no assignment is open', async () => {
    stubQuery({ recordset: [] });

    assert.equal(await repo.findOpenAssignment(null, 12), null);
  });

  it('UC 2.25, 2.37: findOpenAssignment passes a database error on', async () => {
    failQuery(dbError(1205));

    await rejectsWith(repo.findOpenAssignment(null, 12), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('countWorkFrom', () => {
  it('UC 2.25, 2.37: countWorkFrom returns the schedules and booked appointments from the date', async () => {
    const calls = stubQuery({ recordset: [{ Schedules: 6, Appointments: 2 }] });

    const counts = await repo.countWorkFrom(TX, 12, '2026-12-20');

    assert.deepEqual(counts, { schedules: 6, appointments: 2 });
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(valuesOf(calls[0].params), { id: 12, d: '2026-12-20' });
    assert.deepEqual(calls[0].params.d[0], sql.VarChar(10));
  });

  it('UC 2.25, 2.37: countWorkFrom returns zero counts when nothing is planned', async () => {
    stubQuery({ recordset: [{ Schedules: 0, Appointments: 0 }] });

    assert.deepEqual(await repo.countWorkFrom(null, 12, '2026-12-20'), { schedules: 0, appointments: 0 });
  });

  it('UC 2.25, 2.37: countWorkFrom passes a database error on', async () => {
    failQuery(dbError(1205));

    await rejectsWith(repo.countWorkFrom(null, 12, '2026-12-20'), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('listGroupSessionIdsFrom', () => {
  it('UC 2.25, 2.37: listGroupSessionIdsFrom returns the session ids in the order of the rows (GRP-06)', async () => {
    const calls = stubQuery({ recordset: [{ GroupSessionID: 31 }, { GroupSessionID: 17 }, { GroupSessionID: 40 }] });

    const ids = await repo.listGroupSessionIdsFrom(TX, 12, '2026-12-20');

    assert.deepEqual(ids, [31, 17, 40]);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(valuesOf(calls[0].params), { id: 12, d: '2026-12-20' });
  });

  it('UC 2.25, 2.37: listGroupSessionIdsFrom returns an empty list when no session is scheduled', async () => {
    stubQuery({ recordset: [] });

    assert.deepEqual(await repo.listGroupSessionIdsFrom(null, 12, '2026-12-20'), []);
  });

  it('UC 2.25, 2.37: listGroupSessionIdsFrom passes a database error on', async () => {
    failQuery(dbError(547));

    await rejectsWith(repo.listGroupSessionIdsFrom(null, 12, '2026-12-20'), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('transferEmployee', () => {
  it('UC 2.25: transferEmployee calls sp_TransferEmployee with the employee, branch and date (ASG-04)', async () => {
    const calls = stubQuery({ recordset: [] });

    const result = await repo.transferEmployee(TX, 12, 3, '2026-12-20');

    assert.equal(result, undefined);
    assert.equal(calls[0].executor, TX);
    assert.match(calls[0].text, /sp_TransferEmployee/);
    assert.deepEqual(valuesOf(calls[0].params), { id: 12, branchId: 3, d: '2026-12-20' });
  });

  it('UC 2.25: transferEmployee sends a null date when none is given', async () => {
    const calls = stubQuery({ recordset: [] });

    await repo.transferEmployee(TX, 12, 3, '');

    assert.equal(calls[0].params.d[1], null);
  });

  it('UC 2.25: transferEmployee passes a THROW of the procedure as 409 BUSINESS_RULE_VIOLATION', async () => {
    failQuery(dbError(50010));

    await rejectsWith(repo.transferEmployee(TX, 12, 3, '2026-12-20'), 409, 'BUSINESS_RULE_VIOLATION');
  });

  it('UC 2.25: transferEmployee passes a second open assignment as 409 DUPLICATE_VALUE', async () => {
    failQuery(dbError(2601));

    await rejectsWith(repo.transferEmployee(TX, 12, 3, '2026-12-20'), 409, 'DUPLICATE_VALUE');
  });
});

describe('terminateEmployee', () => {
  it('UC 2.37: terminateEmployee calls sp_EmployeeLeave with the employee and date (EMP-03, EMP-04)', async () => {
    const calls = stubQuery({ recordset: [] });

    const result = await repo.terminateEmployee(TX, 12, '2026-12-31');

    assert.equal(result, undefined);
    assert.equal(calls[0].executor, TX);
    assert.match(calls[0].text, /sp_EmployeeLeave/);
    assert.deepEqual(valuesOf(calls[0].params), { id: 12, d: '2026-12-31' });
  });

  it('UC 2.37: terminateEmployee passes a THROW of the procedure as 409 BUSINESS_RULE_VIOLATION', async () => {
    failQuery(dbError(50020));

    await rejectsWith(repo.terminateEmployee(TX, 12, '2026-12-31'), 409, 'BUSINESS_RULE_VIOLATION');
  });

  it('UC 2.37: terminateEmployee passes a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    failQuery(dbError(1205));

    await rejectsWith(repo.terminateEmployee(TX, 12, '2026-12-31'), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('updateSalary', () => {
  it('UC 2.27: updateSalary saves the base salary and the session commission (EMP-02)', async () => {
    const calls = stubQuery({ recordset: [], rowsAffected: [1] });

    const result = await repo.updateSalary(TX, 12, 9000000, 180000);

    assert.equal(result, undefined);
    assert.equal(calls[0].executor, TX);
    assert.deepEqual(valuesOf(calls[0].params), { id: 12, baseSalary: 9000000, sessionCommission: 180000 });
    assert.equal(calls[0].params.baseSalary[0], sql.BigInt);
    assert.equal(calls[0].params.sessionCommission[0], sql.BigInt);
  });

  it('UC 2.27: updateSalary keeps a zero commission and sends null for a missing one', async () => {
    const calls = stubQuery({ recordset: [], rowsAffected: [1] });

    await repo.updateSalary(null, 12, 0, undefined);

    assert.equal(calls[0].params.baseSalary[1], 0);
    assert.equal(calls[0].params.sessionCommission[1], null);
  });

  it('UC 2.27: updateSalary passes a CHECK violation as 409 BUSINESS_RULE_VIOLATION', async () => {
    failQuery(dbError(547));

    await rejectsWith(repo.updateSalary(TX, 12, -1, 0), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('listEmployeesForMonth', () => {
  it('UC 2.29: listEmployeesForMonth maps the employees of the month with API enums and numeric salary', async () => {
    const calls = stubQuery({
      recordset: [
        { EmployeeID: 12, FullName: 'Nguyen Van A', Role: 'PT', Status: 'Working', BaseSalary: '8000000' },
        { EmployeeID: 15, FullName: 'Le C', Role: 'Receptionist', Status: 'Left', BaseSalary: null },
      ],
    });

    const employees = await repo.listEmployeesForMonth(TX, { year: 2026, month: 11, branchId: 2 });

    assert.equal(calls[0].executor, TX);
    assert.deepEqual(valuesOf(calls[0].params), { year: 2026, month: 11, branchId: 2 });
    assert.deepEqual(employees, [
      { employeeId: 12, fullName: 'Nguyen Van A', role: 'PT', status: 'WORKING', baseSalary: 8000000 },
      { employeeId: 15, fullName: 'Le C', role: 'RECEPTIONIST', status: 'LEFT', baseSalary: null },
    ]);
  });

  it('UC 2.29: listEmployeesForMonth sends a null branch to include every branch', async () => {
    const calls = stubQuery({ recordset: [] });

    const employees = await repo.listEmployeesForMonth(null, { year: 2026, month: 2 });

    assert.deepEqual(employees, []);
    assert.deepEqual(valuesOf(calls[0].params), { year: 2026, month: 2, branchId: null });
  });

  it('UC 2.29: listEmployeesForMonth passes a database error on', async () => {
    failQuery(dbError(1205));

    await rejectsWith(repo.listEmployeesForMonth(null, { year: 2026, month: 11 }), 503, 'SERVICE_UNAVAILABLE');
  });
});
