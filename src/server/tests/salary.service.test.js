'use strict';
// Base salary, session commission and the monthly salary report (UC 2.27, 2.29; EMP-02, SAL-04).
// No database is needed: the staff repository, the booking commission data and the transaction are replaced
// by fake functions (see beforeEach).
const { assert, fakeTransaction, rejectsWith, useFakes, restoreFakes } = require('./helpers');
const { describe, it, beforeEach } = require('node:test');
const unitOfWork = require('../src/db/unitOfWork');
const bookingService = require('../src/modules/booking/booking.service');
const staffService = require('../src/modules/staff/staff.service');
const staffRepository = require('../src/modules/staff/staff.repository');

describe('Salary and the monthly salary report (UC 2.27, 2.29)', () => {
  // ---- Test data ----
  // Employees as staff.repository.findEmployee returns them (only the fields the service reads).
  let receptionist;
  let trainer;
  let employeeWhoLeft;
  // Employees of the month as staff.repository.listEmployeesForMonth returns them.
  let employeesOfMonth;
  // Commission data of the month as booking.service.getCommission returns it.
  let commissionOfMonth;

  // What the fakes received.
  let savedSalary;
  let monthFilters;
  let commissionFilters;

  async function fakeFindEmployee(tx, employeeId) {
    for (const employee of [receptionist, trainer, employeeWhoLeft]) {
      if (employee.employeeId === employeeId) {
        return employee;
      }
    }
    return null;
  }

  async function fakeUpdateSalary(tx, employeeId, baseSalary, sessionCommission) {
    savedSalary = { employeeId: employeeId, baseSalary: baseSalary, sessionCommission: sessionCommission };
  }

  async function fakeListEmployeesForMonth(tx, filters) {
    monthFilters = filters;
    return employeesOfMonth;
  }

  async function fakeGetCommission(filters) {
    commissionFilters = filters;
    return commissionOfMonth;
  }

  // Runs before every test, so each test starts clean.
  beforeEach(() => {
    receptionist = { employeeId: 2, role: 'RECEPTIONIST', status: 'WORKING', baseSalary: 8000000, sessionCommission: null };
    trainer = { employeeId: 3, role: 'PT', status: 'WORKING', baseSalary: 10000000, sessionCommission: 200000 };
    employeeWhoLeft = { employeeId: 8, role: 'PT', status: 'LEFT', baseSalary: 8500000, sessionCommission: 180000 };

    // In November, James (3) completed 2 sessions at branch 1 and 1 session at branch 2 (he changed branch),
    // and Nora (13) has no base salary yet.
    employeesOfMonth = [
      { employeeId: 2, fullName: 'Emily Carter', role: 'RECEPTIONIST', status: 'WORKING', baseSalary: 8000000 },
      { employeeId: 3, fullName: 'James Parker', role: 'PT', status: 'WORKING', baseSalary: 10000000 },
      { employeeId: 13, fullName: 'Nora Diaz', role: 'PT', status: 'WORKING', baseSalary: null },
    ];
    commissionOfMonth = {
      month: '2026-11',
      totalsByBranch: [
        { trainer: { trainerId: 3 }, branch: { branchId: 1, branchName: 'District 1' }, sessions: 2, total: 400000 },
        { trainer: { trainerId: 3 }, branch: { branchId: 2, branchName: 'Thu Duc' }, sessions: 1, total: 200000 },
        { trainer: { trainerId: 13 }, branch: { branchId: 2, branchName: 'Thu Duc' }, sessions: 1, total: 150000 },
      ],
    };

    savedSalary = undefined;
    monthFilters = undefined;
    commissionFilters = undefined;

    restoreFakes();
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    useFakes(bookingService, { getCommission: fakeGetCommission });
    useFakes(staffRepository, {
      findEmployee: fakeFindEmployee,
      updateSalary: fakeUpdateSalary,
      listEmployeesForMonth: fakeListEmployeesForMonth,
    });
  });

  // ---- UC 2.27: base salary and session commission ----

  it('TC-SAL-01 the Admin sets the base salary and the session commission of a PT', async () => {
    const result = await staffService.updateSalary(3, { baseSalary: 11000000, sessionCommission: 250000 });

    assert.deepEqual(savedSalary, { employeeId: 3, baseSalary: 11000000, sessionCommission: 250000 });
    assert.equal(result.baseSalary, 11000000);
    assert.equal(result.sessionCommission, 250000);
  });

  it('TC-SAL-02 a session commission for an employee who is not a PT is refused (422, alt. flow 2)', async () => {
    const promise = staffService.updateSalary(2, { sessionCommission: 100000 });

    await rejectsWith(promise, 422, 'VALIDATION_ERROR');
    assert.equal(savedSalary, undefined);
  });

  it('TC-SAL-03 changing only the base salary keeps the session commission', async () => {
    await staffService.updateSalary(3, { baseSalary: 12000000 });

    assert.equal(savedSalary.baseSalary, 12000000);
    assert.equal(savedSalary.sessionCommission, 200000);
  });

  it('TC-SAL-04 the salary of an employee who has left cannot change (409 EMPLOYEE_LEFT)', async () => {
    const promise = staffService.updateSalary(8, { baseSalary: 9000000 });

    await rejectsWith(promise, 409, 'EMPLOYEE_LEFT');
    assert.equal(savedSalary, undefined);
  });

  it('TC-SAL-05 an unknown employee is 404', async () => {
    const promise = staffService.updateSalary(99, { baseSalary: 9000000 });

    await rejectsWith(promise, 404, 'NOT_FOUND');
  });

  // ---- UC 2.29: monthly salary report ----

  it('TC-SAL-06 gross pay = base salary + PT commission, with the commission of each branch (SAL-04)', async () => {
    const report = await staffService.getSalaryReport({ month: '2026-11' });
    const james = report[1];

    assert.equal(james.employee.fullName, 'James Parker');
    assert.equal(james.baseSalary, 10000000);
    assert.equal(james.commissionsByBranch.length, 2);
    assert.equal(james.commissionsByBranch[0].total, 400000);
    assert.equal(james.commissionsByBranch[1].total, 200000);
    assert.equal(james.ptCommission, 600000);
    assert.equal(james.grossPay, 10600000);
    assert.equal(james.isSalaryMissing, false);
  });

  it('TC-SAL-07 an employee without PT sessions gets the base salary as gross pay', async () => {
    const report = await staffService.getSalaryReport({ month: '2026-11' });
    const emily = report[0];

    assert.deepEqual(emily.commissionsByBranch, []);
    assert.equal(emily.ptCommission, 0);
    assert.equal(emily.grossPay, 8000000);
  });

  it('TC-SAL-08 an employee without a base salary is marked for the Admin (alt. flow 1)', async () => {
    const report = await staffService.getSalaryReport({ month: '2026-11' });
    const nora = report[2];

    assert.equal(nora.baseSalary, null);
    assert.equal(nora.isSalaryMissing, true);
    assert.equal(nora.grossPay, 150000, 'only the commission');
  });

  it('TC-SAL-09 the month and the branch are passed on to the employee list', async () => {
    await staffService.getSalaryReport({ month: '2026-11', branchId: 2 });

    assert.deepEqual(monthFilters, { year: 2026, month: 11, branchId: 2 });
  });

  it('TC-SAL-10 a month without employees gives an empty report (alt. flow 2)', async () => {
    employeesOfMonth = [];

    const report = await staffService.getSalaryReport({ month: '2020-01' });

    assert.deepEqual(report, []);
  });

  // ---- UC 2.28: PT commissions ----

  it('TC-SAL-11 a PT reads their own commission of a month', async () => {
    const trainerUser = { accountId: 3, role: 'PT', personId: 3, branchId: 2 };

    await staffService.getPtCommissions({ month: '2026-11' }, trainerUser);

    assert.equal(commissionFilters.trainerId, 3);
    assert.equal(commissionFilters.month, '2026-11');
  });

  it('TC-SAL-12 a PT asking for the commission of another PT gets 403', async () => {
    const trainerUser = { accountId: 3, role: 'PT', personId: 3, branchId: 2 };

    const promise = staffService.getPtCommissions({ month: '2026-11', trainerId: 4 }, trainerUser);

    await rejectsWith(promise, 403, 'FORBIDDEN');
  });

  it('TC-SAL-13 the Admin reads the commission of any PT', async () => {
    const admin = { accountId: 6, role: 'ADMIN', personId: 6, branchId: null };

    await staffService.getPtCommissions({ month: '2026-11', trainerId: 4 }, admin);

    assert.equal(commissionFilters.trainerId, 4);
  });
});
