'use strict';
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');
const { describe, it, afterEach, after } = require('node:test');

// today() is destructured by the service when it loads, so it is replaced on the exports of shared/dates first.
// A fixed day keeps the tests independent of the real date.
const dates = require('../../../src/shared/dates');
const realToday = dates.today;
const TODAY = '2030-01-10';
dates.today = function () {
  return TODAY;
};

const unitOfWork = require('../../../src/db/unitOfWork');
const passwordHasher = require('../../../src/modules/identity/passwordHasher');
const bookingService = require('../../../src/modules/booking/booking.service');
const staffRepository = require('../../../src/modules/staff/staff.repository');
const staffService = require('../../../src/modules/staff/staff.service');

const TX = { fake: 'tx' };
const ADMIN = { role: 'ADMIN', personId: 1 };

function employee(over) {
  return Object.assign(
    {
      employeeId: 5,
      fullName: 'Nguyen Van A',
      phoneNumber: '0900000001',
      role: 'RECEPTIONIST',
      status: 'WORKING',
      baseSalary: 8000000,
      sessionCommission: null,
      branch: { branchId: 1, branchName: 'Branch 1' },
    },
    over,
  );
}

function branch(over) {
  return Object.assign({ branchId: 2, branchName: 'Branch 2', managerId: null, managerName: null }, over);
}

function openAssignment(over) {
  return Object.assign({ branchAssignmentId: 7, branch: { branchId: 1 }, startDate: '2029-01-01', endDate: null }, over);
}

function defaultRepo() {
  return {
    findEmployee: async () => employee(),
    findBranch: async () => branch(),
    findUsedValues: async () => ({}),
    createEmployee: async () => 100,
    updateEmployee: async () => undefined,
    findOpenAssignment: async () => openAssignment(),
    countWorkFrom: async () => ({ schedules: 0, appointments: 0 }),
    listGroupSessionIdsFrom: async () => [],
    transferEmployee: async () => undefined,
    terminateEmployee: async () => undefined,
    updateSalary: async () => undefined,
    listEmployees: async () => ({ items: [], totalItems: 0 }),
    listBranchAssignments: async () => [],
    listEmployeesForMonth: async () => [],
  };
}

// Installs fakes for every dependency of the service; repo and extra override the defaults of one test.
function setup(repo, extra) {
  const options = extra || {};
  useFakes(unitOfWork, { withTransaction: fakeTransaction });
  useFakes(passwordHasher, { hash: async () => 'hashed-password' });
  useFakes(bookingService, { getCommission: options.getCommission || (async () => ({ totalsByBranch: [] })) });
  useFakes(staffRepository, Object.assign(defaultRepo(), repo || {}));
}

function argsOf(fn) {
  return fn.mock.calls.map((call) => call.arguments);
}

async function errorOf(promise) {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  assert.fail('expected the promise to reject');
}

afterEach(() => {
  restoreFakes();
});

after(() => {
  dates.today = realToday;
});

// ---------- createEmployee ----------

describe('createEmployee', () => {
  const data = {
    fullName: 'Tran Thi B',
    email: 'b@example.com',
    phoneNumber: '0900000002',
    role: 'RECEPTIONIST',
    branchId: 2,
  };

  it('UC 2.1: createEmployee uses a different random password each time', async () => {
    setup();
    await staffService.createEmployee(data);
    await staffService.createEmployee(data);
    const hashArgs = argsOf(passwordHasher.hash);
    assert.notEqual(hashArgs[0][0], hashArgs[1][0]);
  });

  it('UC 2.1: a new Branch Manager is accepted at a branch without a manager', async () => {
    setup();
    await staffService.createEmployee(Object.assign({}, data, { role: 'BRANCH_MANAGER' }));
    assert.equal(staffRepository.createEmployee.mock.callCount(), 1);
  });

  it('UC 2.1: another role is accepted at a branch that has a manager', async () => {
    setup({ findBranch: async () => branch({ managerId: 9, managerName: 'Le Van C' }) });
    await staffService.createEmployee(data);
    assert.equal(staffRepository.createEmployee.mock.callCount(), 1);
  });

  it('UC 2.1: createEmployee returns 409 DUPLICATE_VALUE when the email and phone are used (ACC-01, ACC-05)', async () => {
    setup({ findUsedValues: async () => ({ email: true, phoneNumber: true }) });
    await rejectsWith(staffService.createEmployee(data), 409, 'DUPLICATE_VALUE');
    assert.equal(staffRepository.createEmployee.mock.callCount(), 0);
  });

  it('UC 2.1: the duplicate error lists every used field', async () => {
    setup({ findUsedValues: async () => ({ email: true, phoneNumber: true }) });
    const err = await errorOf(staffService.createEmployee(data));
    assert.deepEqual(err.details, [
      { field: 'email', code: 'DUPLICATE_VALUE' },
      { field: 'phoneNumber', code: 'DUPLICATE_VALUE' },
    ]);
  });

  it('UC 2.1: the duplicate error lists only the phone number when only it is used', async () => {
    setup({ findUsedValues: async () => ({ phoneNumber: true }) });
    const err = await errorOf(staffService.createEmployee(data));
    assert.equal(err.code, 'DUPLICATE_VALUE');
    assert.deepEqual(err.details, [{ field: 'phoneNumber', code: 'DUPLICATE_VALUE' }]);
  });

});

// ---------- listEmployees ----------

describe('listEmployees', () => {
  it('UC 2.25: the Admin lists any branch with every filter and sees the salary', async () => {
    const items = [employee({ baseSalary: 9000000, sessionCommission: 150000, role: 'PT' })];
    setup({ listEmployees: async () => ({ items: items, totalItems: 41 }) });

    const query = { page: 3, pageSize: 20, branchId: '4', role: 'RECEPTIONIST', status: 'WORKING', isSalaryMissing: 'true', q: 'nguyen' };
    const result = await staffService.listEmployees(query, ADMIN);

    assert.deepEqual(argsOf(staffRepository.listEmployees), [
      [null, { branchId: 4, role: 'Receptionist', status: 'Working', isSalaryMissing: true, q: 'nguyen' }, { offset: 40, limit: 20 }],
    ]);
    assert.equal(result.data[0].baseSalary, 9000000);
    assert.equal(result.data[0].sessionCommission, 150000);
    assert.deepEqual(result.meta, { page: 3, pageSize: 20, totalItems: 41, totalPages: 3 });
  });

  it('UC 2.25: listEmployees leaves the optional filters undefined', async () => {
    setup();
    const result = await staffService.listEmployees({ page: 1, pageSize: 20 }, ADMIN);
    assert.deepEqual(argsOf(staffRepository.listEmployees)[0][1], {
      branchId: undefined,
      role: undefined,
      status: undefined,
      isSalaryMissing: false,
      q: undefined,
    });
    assert.deepEqual(result, { data: [], meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 } });
  });

  it('UC 2.25: the Admin filter isSalaryMissing is false unless it is "true"', async () => {
    setup();
    await staffService.listEmployees({ page: 1, pageSize: 20, isSalaryMissing: 'false' }, ADMIN);
    assert.equal(argsOf(staffRepository.listEmployees)[0][1].isSalaryMissing, false);
  });

  it('UC 2.25: a Branch Manager without a branch assignment gets 403 FORBIDDEN', async () => {
    setup();
    const manager = { role: 'BRANCH_MANAGER', personId: 3, branchId: null };
    await rejectsWith(staffService.listEmployees({ page: 1, pageSize: 20 }, manager), 403, 'FORBIDDEN');
  });
});

// ---------- getEmployee ----------

describe('getEmployee', () => {
  it('UC 2.25: the Admin reads any employee with the salary', async () => {
    setup({ findEmployee: async () => employee({ employeeId: 8, branch: { branchId: 3 } }) });
    const result = await staffService.getEmployee(8, ADMIN);
    assert.equal(result.employeeId, 8);
    assert.equal(result.baseSalary, 8000000);
    assert.equal(result.sessionCommission, null);
  });

  it('UC 2.25: the Branch Manager reads an employee of their branch without salary data', async () => {
    setup({ findEmployee: async () => employee({ employeeId: 8, branch: { branchId: 1 } }) });
    const result = await staffService.getEmployee(8, { role: 'BRANCH_MANAGER', personId: 3, branchId: 1 });
    assert.equal(result.employeeId, 8);
    assert.equal('baseSalary' in result, false);
  });

  it('UC 2.25: the Branch Manager gets 404 for an employee without a branch', async () => {
    setup({ findEmployee: async () => employee({ employeeId: 8, branch: null }) });
    await rejectsWith(staffService.getEmployee(8, { role: 'BRANCH_MANAGER', personId: 3, branchId: 1 }), 404, 'NOT_FOUND');
  });

  it('UC 2.25: getEmployee returns 404 when the employee does not exist', async () => {
    setup({ findEmployee: async () => null });
    await rejectsWith(staffService.getEmployee(99, ADMIN), 404, 'NOT_FOUND');
  });
});

// ---------- updateEmployee ----------

describe('updateEmployee', () => {
  it('UC 2.25: changes the full name and keeps the other values', async () => {
    const updated = employee({ fullName: 'New Name' });
    let reads = 0;
    setup({
      findEmployee: async () => {
        reads = reads + 1;
        return reads === 1 ? employee() : updated;
      },
    });

    const result = await staffService.updateEmployee(5, { fullName: 'New Name' }, ADMIN);

    assert.deepEqual(result, updated);
    assert.deepEqual(argsOf(staffRepository.updateEmployee), [
      [TX, 5, { fullName: 'New Name', phoneNumber: '0900000001', role: 'RECEPTIONIST', sessionCommission: null }],
    ]);
    assert.equal(staffRepository.findUsedValues.mock.callCount(), 0);
    assert.equal(staffRepository.countWorkFrom.mock.callCount(), 0);
    assert.equal(unitOfWork.withTransaction.mock.callCount(), 1);
  });

  it('UC 2.25: updateEmployee returns 404 when the employee does not exist', async () => {
    setup({ findEmployee: async () => null });
    await rejectsWith(staffService.updateEmployee(99, { fullName: 'X' }, ADMIN), 404, 'NOT_FOUND');
  });

  it('UC 2.25: an Admin can change their own name when the role stays the same', async () => {
    setup({ findEmployee: async () => employee({ employeeId: 1, role: 'ADMIN' }) });
    await staffService.updateEmployee(1, { fullName: 'Admin', role: 'ADMIN' }, ADMIN);
    assert.equal(staffRepository.updateEmployee.mock.callCount(), 1);
  });

  it('UC 2.25: sending the same role is not a role change', async () => {
    setup({ findEmployee: async () => employee({ role: 'INSTRUCTOR' }) });
    await staffService.updateEmployee(5, { role: 'INSTRUCTOR' }, ADMIN);
    assert.equal(staffRepository.countWorkFrom.mock.callCount(), 0);
    assert.equal(staffRepository.updateEmployee.mock.callCount(), 1);
  });

  it('UC 2.25: a new PT with a session commission of 0 is accepted', async () => {
    setup();
    await staffService.updateEmployee(5, { role: 'PT', sessionCommission: 0 }, ADMIN);
    assert.deepEqual(argsOf(staffRepository.updateEmployee)[0][2], {
      fullName: 'Nguyen Van A',
      phoneNumber: '0900000001',
      role: 'PT',
      sessionCommission: 0,
    });
    // A Receptionist becoming a PT keeps work schedules, so they are not counted.
    assert.equal(staffRepository.countWorkFrom.mock.callCount(), 0);
  });

  it('UC 2.25: a PT keeps the current session commission when none is sent', async () => {
    setup({ findEmployee: async () => employee({ role: 'PT', sessionCommission: 120000 }) });
    await staffService.updateEmployee(5, { fullName: 'PT Name' }, ADMIN);
    assert.equal(argsOf(staffRepository.updateEmployee)[0][2].sessionCommission, 120000);
  });

  it('UC 2.25: a PT gets the new session commission when one is sent', async () => {
    setup({ findEmployee: async () => employee({ role: 'PT', sessionCommission: 120000 }) });
    await staffService.updateEmployee(5, { sessionCommission: 200000 }, ADMIN);
    assert.equal(argsOf(staffRepository.updateEmployee)[0][2].sessionCommission, 200000);
  });

  it('UC 2.25: a new Branch Manager is accepted when their branch has no manager', async () => {
    setup({ findBranch: async () => branch({ branchId: 1 }) });
    await staffService.updateEmployee(5, { role: 'BRANCH_MANAGER' }, ADMIN);
    assert.equal(argsOf(staffRepository.updateEmployee)[0][2].role, 'BRANCH_MANAGER');
  });

  it('UC 2.25: a new Branch Manager is accepted when the branch manager is already this employee', async () => {
    setup({ findBranch: async () => branch({ branchId: 1, managerId: 5, managerName: 'Nguyen Van A' }) });
    await staffService.updateEmployee(5, { role: 'BRANCH_MANAGER' }, ADMIN);
    assert.equal(staffRepository.updateEmployee.mock.callCount(), 1);
  });

  it('UC 2.25: a new Branch Manager without an open assignment skips the branch check', async () => {
    setup({ findOpenAssignment: async () => null });
    await staffService.updateEmployee(5, { role: 'BRANCH_MANAGER' }, ADMIN);
    assert.equal(staffRepository.findBranch.mock.callCount(), 0);
    assert.equal(staffRepository.updateEmployee.mock.callCount(), 1);
  });

  it('UC 2.25: updateEmployee returns 404 when the branch of the open assignment is missing', async () => {
    setup({ findBranch: async () => null });
    await rejectsWith(staffService.updateEmployee(5, { role: 'BRANCH_MANAGER' }, ADMIN), 404, 'NOT_FOUND');
  });

  it('UC 2.25: a new phone number is checked against the other employees', async () => {
    setup();
    await staffService.updateEmployee(5, { phoneNumber: '0911111111' }, ADMIN);
    assert.deepEqual(argsOf(staffRepository.findUsedValues), [[TX, { phoneNumber: '0911111111' }, 5]]);
    assert.equal(argsOf(staffRepository.updateEmployee)[0][2].phoneNumber, '0911111111');
  });

  it('UC 2.25: a new Branch Manager with upcoming schedules is refused', async () => {
    setup({ countWorkFrom: async () => ({ schedules: 1, appointments: 0 }) });
    await rejectsWith(staffService.updateEmployee(5, { role: 'BRANCH_MANAGER' }, ADMIN), 409, 'WORK_SCHEDULES_NOT_CANCELLED');
  });

  it('UC 2.25: a PT becoming a Receptionist keeps the schedules, so they are not counted', async () => {
    setup({ findEmployee: async () => employee({ role: 'PT', sessionCommission: 100000 }) });
    await staffService.updateEmployee(5, { role: 'RECEPTIONIST' }, ADMIN);
    assert.equal(staffRepository.countWorkFrom.mock.callCount(), 0);
  });

  it('UC 2.25: updateEmployee turns database error 50005 into EMPLOYEE_LEFT', async () => {
    setup({
      updateEmployee: async () => {
        throw dbError(50005);
      },
    });
    await rejectsWith(staffService.updateEmployee(5, { fullName: 'X' }, ADMIN), 409, 'EMPLOYEE_LEFT');
  });
});

// ---------- listBranchAssignments ----------

describe('listBranchAssignments', () => {
  it('UC 2.25: returns the branch history of the employee', async () => {
    const history = [openAssignment(), openAssignment({ branchAssignmentId: 6, endDate: '2029-01-01' })];
    setup({ listBranchAssignments: async () => history });
    const result = await staffService.listBranchAssignments(5);
    assert.deepEqual(result, history);
    assert.deepEqual(argsOf(staffRepository.findEmployee), [[null, 5]]);
    assert.deepEqual(argsOf(staffRepository.listBranchAssignments), [[null, 5]]);
  });

  it('UC 2.25: listBranchAssignments returns 404 when the employee does not exist', async () => {
    setup({ findEmployee: async () => null });
    await rejectsWith(staffService.listBranchAssignments(99), 404, 'NOT_FOUND');
    assert.equal(staffRepository.listBranchAssignments.mock.callCount(), 0);
  });
});

// ---------- transferEmployee ----------

describe('transferEmployee', () => {
  const body = { branchId: 2, startDate: '2030-02-01' };

  it('UC 2.25: a transfer starting today is accepted', async () => {
    setup();
    await staffService.transferEmployee(5, { branchId: 2, startDate: TODAY });
    assert.equal(staffRepository.transferEmployee.mock.callCount(), 1);
  });

  it('UC 2.25: transferEmployee returns 404 when the employee does not exist', async () => {
    setup({ findEmployee: async () => null });
    await rejectsWith(staffService.transferEmployee(99, body), 404, 'NOT_FOUND');
  });

  it('UC 2.25: a transfer without a current assignment gets ASSIGNMENT_OVERLAP (ASG-01)', async () => {
    setup({ findOpenAssignment: async () => null });
    await rejectsWith(staffService.transferEmployee(5, body), 409, 'ASSIGNMENT_OVERLAP');
  });

  it('UC 2.25: a transfer that starts on the start day of the current assignment gets ASSIGNMENT_OVERLAP', async () => {
    setup({ findOpenAssignment: async () => openAssignment({ startDate: '2030-02-01' }) });
    await rejectsWith(staffService.transferEmployee(5, body), 409, 'ASSIGNMENT_OVERLAP');
  });

  it('UC 2.25: a transfer that starts before the current assignment gets ASSIGNMENT_OVERLAP', async () => {
    setup({ findOpenAssignment: async () => openAssignment({ startDate: '2030-03-01' }) });
    await rejectsWith(staffService.transferEmployee(5, body), 409, 'ASSIGNMENT_OVERLAP');
  });

  it('UC 2.25: transferEmployee returns 404 when the new branch does not exist', async () => {
    setup({ findBranch: async () => null });
    await rejectsWith(staffService.transferEmployee(5, body), 404, 'NOT_FOUND');
  });

  it('UC 2.25: a Branch Manager cannot move to a branch that has another manager (BRA-03)', async () => {
    setup({
      findEmployee: async () => employee({ role: 'BRANCH_MANAGER' }),
      findBranch: async () => branch({ managerId: 9, managerName: 'Le Van C' }),
    });
    await rejectsWith(staffService.transferEmployee(5, body), 409, 'BRANCH_ALREADY_HAS_MANAGER');
    assert.equal(staffRepository.transferEmployee.mock.callCount(), 0);
  });

  it('UC 2.25: a Branch Manager can move to a branch without a manager', async () => {
    setup({ findEmployee: async () => employee({ role: 'BRANCH_MANAGER' }) });
    await staffService.transferEmployee(5, body);
    assert.equal(staffRepository.transferEmployee.mock.callCount(), 1);
  });

  it('UC 2.25: another role can move to a branch that has a manager', async () => {
    setup({ findBranch: async () => branch({ managerId: 9, managerName: 'Le Van C' }) });
    await staffService.transferEmployee(5, body);
    assert.equal(staffRepository.transferEmployee.mock.callCount(), 1);
  });

  it('UC 2.25: transferEmployee turns database error 50120 into ASSIGNMENT_OVERLAP', async () => {
    setup({
      transferEmployee: async () => {
        throw dbError(50120);
      },
    });
    await rejectsWith(staffService.transferEmployee(5, body), 409, 'ASSIGNMENT_OVERLAP');
  });

  it('UC 2.25: transferEmployee turns database error 50091 into GROUP_SESSIONS_NOT_RESOLVED', async () => {
    setup({
      transferEmployee: async () => {
        throw dbError(50091);
      },
    });
    await rejectsWith(staffService.transferEmployee(5, body), 409, 'GROUP_SESSIONS_NOT_RESOLVED');
  });
});

// ---------- terminateEmployee ----------

describe('terminateEmployee', () => {
  it('UC 2.37: terminateEmployee without an open assignment has no ended assignment', async () => {
    setup({ findOpenAssignment: async () => null });
    const result = await staffService.terminateEmployee(5, '2030-02-01', ADMIN);
    assert.equal(result.endedAssignment, null);
    assert.equal(staffRepository.terminateEmployee.mock.callCount(), 1);
  });

  it('UC 2.37: a termination today is accepted', async () => {
    setup();
    const result = await staffService.terminateEmployee(5, TODAY, ADMIN);
    assert.equal(result.terminationDate, TODAY);
  });

  it('UC 2.37: an Admin cannot terminate themself', async () => {
    setup();
    await rejectsWith(staffService.terminateEmployee(1, '2030-02-01', ADMIN), 409, 'CANNOT_DISABLE_OWN_ACCOUNT');
    assert.equal(unitOfWork.withTransaction.mock.callCount(), 0);
  });

  it('UC 2.37: a termination in the past gets 422 OUT_OF_RANGE before any database work', async () => {
    setup();
    const err = await errorOf(staffService.terminateEmployee(5, '2030-01-09', ADMIN));
    assert.equal(err.status, 422);
    assert.equal(err.code, 'VALIDATION_ERROR');
    assert.equal(err.details[0].field, 'terminationDate');
    assert.equal(err.details[0].code, 'OUT_OF_RANGE');
    assert.equal(unitOfWork.withTransaction.mock.callCount(), 0);
  });

  it('UC 2.37: terminateEmployee returns 404 when the employee does not exist', async () => {
    setup({ findEmployee: async () => null });
    await rejectsWith(staffService.terminateEmployee(99, '2030-02-01', ADMIN), 404, 'NOT_FOUND');
  });

  it('UC 2.37: the termination date must be after the start of the current assignment (ASG-01)', async () => {
    setup({ findOpenAssignment: async () => openAssignment({ startDate: '2030-02-01' }) });
    const err = await errorOf(staffService.terminateEmployee(5, '2030-02-01', ADMIN));
    assert.equal(err.status, 422);
    assert.equal(err.code, 'VALIDATION_ERROR');
    assert.equal(err.details[0].field, 'terminationDate');
    assert.equal(err.details[0].code, 'OUT_OF_RANGE');
    assert.match(err.details[0].message.en, /2030-02-01/);
    assert.equal(staffRepository.terminateEmployee.mock.callCount(), 0);
  });

  it('UC 2.37: terminateEmployee turns database error 50122 into ALREADY_TERMINATED', async () => {
    setup({
      terminateEmployee: async () => {
        throw dbError(50122);
      },
    });
    await rejectsWith(staffService.terminateEmployee(5, '2030-02-01', ADMIN), 409, 'ALREADY_TERMINATED');
  });
});

// ---------- updateSalary ----------

describe('updateSalary', () => {
  it('UC 2.27: updateSalary keeps the base salary when only the commission is sent', async () => {
    setup({ findEmployee: async () => employee({ role: 'PT', baseSalary: 7000000, sessionCommission: 100000 }) });
    const result = await staffService.updateSalary(5, { sessionCommission: 0 });
    assert.deepEqual(result, { employeeId: 5, baseSalary: 7000000, sessionCommission: 0 });
  });

  it('UC 2.27: updateSalary sets the base salary of another role', async () => {
    setup();
    const result = await staffService.updateSalary(5, { baseSalary: 6500000 });
    assert.deepEqual(result, { employeeId: 5, baseSalary: 6500000, sessionCommission: null });
  });

  it('UC 2.27: every staff database error number becomes its contract code', async () => {
    const expected = {
      50005: 'EMPLOYEE_LEFT',
      50010: 'BRANCH_ALREADY_HAS_MANAGER',
      50011: 'ASSIGNMENT_OVERLAP',
      50091: 'GROUP_SESSIONS_NOT_RESOLVED',
      50120: 'ASSIGNMENT_OVERLAP',
      50122: 'ALREADY_TERMINATED',
    };
    for (const number of Object.keys(expected)) {
      setup({
        updateSalary: async () => {
          throw dbError(Number(number));
        },
      });
      await rejectsWith(staffService.updateSalary(5, { baseSalary: 1 }), 409, expected[number]);
      restoreFakes();
    }
  });

  it('UC 2.27: other database errors are passed on unchanged', async () => {
    setup({
      updateSalary: async () => {
        throw dbError(2627);
      },
    });
    await rejectsWith(staffService.updateSalary(5, { baseSalary: 1 }), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.27: an error that is not from the database is passed on unchanged', async () => {
    const failure = new Error('boom');
    setup({
      updateSalary: async () => {
        throw failure;
      },
    });
    await assert.rejects(staffService.updateSalary(5, { baseSalary: 1 }), (err) => err === failure);
  });
});

// ---------- getSalaryReport ----------

describe('getSalaryReport', () => {
});

// ---------- getPtCommissions ----------

describe('getPtCommissions', () => {
  it('UC 2.28: a PT may name themself as the trainer', async () => {
    setup();
    await staffService.getPtCommissions({ month: '2030-01', trainerId: 5 }, { role: 'PT', personId: 5 });
    assert.deepEqual(argsOf(bookingService.getCommission), [[{ month: '2030-01', trainerId: 5, branchId: undefined }]]);
  });

  it('UC 2.28: the Admin reads every PT when no trainer is given', async () => {
    setup();
    await staffService.getPtCommissions({ month: '2030-01' }, ADMIN);
    assert.deepEqual(argsOf(bookingService.getCommission), [[{ month: '2030-01', trainerId: undefined, branchId: undefined }]]);
  });
});
