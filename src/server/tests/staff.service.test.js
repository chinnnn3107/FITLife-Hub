'use strict';
// Employees, transfer and termination (UC 2.1, 2.25, 2.37; ACC-07, BRA-03, ASG-01, ASG-04, EMP-02 to EMP-05, GRP-06).
// No database is needed: the staff repository, the transaction and the password hasher are replaced by fake
// functions (see beforeEach).
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('./helpers');
const { describe, it, beforeEach } = require('node:test');
const unitOfWork = require('../src/db/unitOfWork');
const passwordHasher = require('../src/modules/identity/passwordHasher');
const staffService = require('../src/modules/staff/staff.service');
const staffRepository = require('../src/modules/staff/staff.repository');

// The callers (req.user). For an employee, personId is the employee id.
const admin = { accountId: 6, role: 'ADMIN', personId: 6, branchId: null };
const managerOfBranch1 = { accountId: 1, role: 'BRANCH_MANAGER', personId: 1, branchId: 1 };
const receptionistUser = { accountId: 2, role: 'RECEPTIONIST', personId: 2, branchId: 1 };

// Days far from today, so the tests do not depend on the date they run.
const FUTURE = '2099-01-10';
const PAST = '2020-01-01';

describe('Employees, transfer and termination (UC 2.1, 2.25, 2.37)', () => {
  // ---- Test data ----
  // Employees as staff.repository returns them (API values). They are created again before every test.
  let adminEmployee;
  let manager;
  let receptionist;
  let trainer;
  let instructor;
  let receptionistOfBranch2;
  let employeeWhoLeft;
  let futureHire;
  let allEmployees;

  // Branch 1 already has a Branch Manager, branch 2 has none.
  const branch1 = { branchId: 1, branchName: 'District 1', managerId: 1, managerName: 'Michael Turner' };
  const branch2 = { branchId: 2, branchName: 'District 3', managerId: null, managerName: null };

  // What the fakes received.
  let usedEmails;
  let usedPhones;
  let hashedPassword;
  let createdData;
  let createdHash;
  let listFilters;
  let updatedFields;
  let transferCalls;
  let terminateCalls;

  // One working employee with a branch assignment since 2025-01-06.
  function makeEmployee(employeeId, fullName, role, branchId) {
    return {
      employeeId: employeeId,
      accountId: employeeId,
      fullName: fullName,
      phoneNumber: '09081110' + String(employeeId).padStart(2, '0'),
      email: 'employee' + employeeId + '@gmail.com',
      role: role,
      status: 'WORKING',
      accountStatus: 'ACTIVE',
      hireDate: '2025-01-06',
      terminationDate: null,
      branch: { branchId: branchId, branchName: 'Branch ' + branchId },
      branchAssignment: { branchAssignmentId: employeeId, startDate: '2025-01-06', endDate: null },
      baseSalary: 8000000,
      sessionCommission: null,
    };
  }

  // ---- Fakes of staff.repository ----

  // A copy, because the service removes the salary fields before answering.
  async function fakeFindEmployee(tx, employeeId) {
    for (const employee of allEmployees) {
      if (employee.employeeId === employeeId) {
        return Object.assign({}, employee);
      }
    }
    return null;
  }

  async function fakeFindBranch(tx, branchId) {
    if (branchId === 1) {
      return branch1;
    }
    if (branchId === 2) {
      return branch2;
    }
    return null;
  }

  async function fakeFindUsedValues(tx, values) {
    return { email: usedEmails.includes(values.email), phoneNumber: usedPhones.includes(values.phoneNumber) };
  }

  async function fakeCreateEmployee(tx, data, passwordHash) {
    createdData = data;
    createdHash = passwordHash;
    allEmployees.push(makeEmployee(20, data.fullName, data.role, data.branchId));
    return 20;
  }

  async function fakeListEmployees(tx, filters) {
    listFilters = filters;
    const items = [];
    for (const employee of allEmployees) {
      items.push(Object.assign({}, employee));
    }
    return { items: items, totalItems: items.length };
  }

  async function fakeUpdateEmployee(tx, employeeId, fields) {
    updatedFields = fields;
  }

  // The open assignment: the new one after a transfer, otherwise the employee's current one.
  async function fakeFindOpenAssignment(tx, employeeId) {
    for (const call of transferCalls) {
      if (call.employeeId === employeeId) {
        return {
          branchAssignmentId: 99,
          branch: { branchId: call.branchId, branchName: 'Branch ' + call.branchId },
          startDate: call.startDate,
          endDate: null,
        };
      }
    }
    for (const employee of allEmployees) {
      if (employee.employeeId === employeeId && employee.branchAssignment) {
        return {
          branchAssignmentId: employee.branchAssignment.branchAssignmentId,
          branch: employee.branch,
          startDate: employee.branchAssignment.startDate,
          endDate: null,
        };
      }
    }
    return null;
  }

  // The PT has 2 upcoming work schedules with 3 Booked appointments; nobody else has any.
  async function fakeCountWorkFrom(tx, employeeId) {
    if (employeeId === trainer.employeeId) {
      return { schedules: 2, appointments: 3 };
    }
    return { schedules: 0, appointments: 0 };
  }

  // The instructor still teaches the Scheduled group sessions 21 and 22.
  async function fakeListGroupSessionIdsFrom(tx, employeeId) {
    if (employeeId === instructor.employeeId) {
      return [21, 22];
    }
    return [];
  }

  async function fakeTransferEmployee(tx, employeeId, branchId, startDate) {
    transferCalls.push({ employeeId: employeeId, branchId: branchId, startDate: startDate });
  }

  async function fakeTerminateEmployee(tx, employeeId, terminationDate) {
    terminateCalls.push({ employeeId: employeeId, terminationDate: terminationDate });
  }

  async function fakeHash(password) {
    hashedPassword = password;
    return 'hash-of-the-random-password';
  }

  // Runs before every test, so each test starts clean.
  beforeEach(() => {
    adminEmployee = makeEmployee(6, 'William Hayes', 'ADMIN', 1);
    manager = makeEmployee(1, 'Michael Turner', 'BRANCH_MANAGER', 1);
    receptionist = makeEmployee(2, 'Emily Carter', 'RECEPTIONIST', 1);
    trainer = makeEmployee(3, 'James Parker', 'PT', 1);
    trainer.sessionCommission = 200000;
    instructor = makeEmployee(11, 'Sophia Ramirez', 'INSTRUCTOR', 1);
    receptionistOfBranch2 = makeEmployee(7, 'Grace Mitchell', 'RECEPTIONIST', 2);
    employeeWhoLeft = makeEmployee(8, 'Andrew Collins', 'PT', 2);
    employeeWhoLeft.status = 'LEFT';
    employeeWhoLeft.accountStatus = 'DISABLED';
    employeeWhoLeft.branch = null;
    employeeWhoLeft.branchAssignment = null;
    futureHire = makeEmployee(12, 'Ken Ito', 'RECEPTIONIST', 2);
    futureHire.branchAssignment.startDate = '2099-01-01';
    allEmployees = [adminEmployee, manager, receptionist, trainer, instructor, receptionistOfBranch2, employeeWhoLeft, futureHire];

    usedEmails = ['employee2@gmail.com'];
    usedPhones = [trainer.phoneNumber];
    hashedPassword = undefined;
    createdData = undefined;
    createdHash = undefined;
    listFilters = undefined;
    updatedFields = undefined;
    transferCalls = [];
    terminateCalls = [];

    restoreFakes();
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    useFakes(passwordHasher, { hash: fakeHash });
    useFakes(staffRepository, {
      findEmployee: fakeFindEmployee,
      findBranch: fakeFindBranch,
      findUsedValues: fakeFindUsedValues,
      createEmployee: fakeCreateEmployee,
      listEmployees: fakeListEmployees,
      updateEmployee: fakeUpdateEmployee,
      findOpenAssignment: fakeFindOpenAssignment,
      countWorkFrom: fakeCountWorkFrom,
      listGroupSessionIdsFrom: fakeListGroupSessionIdsFrom,
      transferEmployee: fakeTransferEmployee,
      terminateEmployee: fakeTerminateEmployee,
    });
  });

  // ---- UC 2.1: create an employee ----

  it('TC-EMP-01 the Admin creates a Receptionist with an account and a first branch assignment', async () => {
    const data = {
      fullName: 'Nora Diaz',
      phoneNumber: '0908111020',
      email: 'nora.diaz@gmail.com',
      role: 'RECEPTIONIST',
      hireDate: '2026-12-01',
      branchId: 2,
    };

    const employee = await staffService.createEmployee(data);

    assert.equal(createdData, data);
    assert.equal(employee.employeeId, 20);
    assert.equal(employee.role, 'RECEPTIONIST');
    assert.equal(employee.branch.branchId, 2);
  });

  it('TC-EMP-02 the Admin creates an Instructor (UC 2.10)', async () => {
    const data = {
      fullName: 'Lily Tran',
      phoneNumber: '0908111021',
      email: 'lily.tran@gmail.com',
      role: 'INSTRUCTOR',
      hireDate: '2026-12-01',
      branchId: 1,
    };

    const employee = await staffService.createEmployee(data);

    assert.equal(createdData.role, 'INSTRUCTOR');
    assert.equal(employee.role, 'INSTRUCTOR');
  });

  it('TC-EMP-03 a second Branch Manager for a branch is refused and the current manager is shown (409, BRA-03)', async () => {
    const data = {
      fullName: 'Paul Grant',
      phoneNumber: '0908111022',
      email: 'paul.grant@gmail.com',
      role: 'BRANCH_MANAGER',
      hireDate: '2026-12-01',
      branchId: 1,
    };

    let error = null;
    try {
      await staffService.createEmployee(data);
    } catch (err) {
      error = err;
    }

    assert.equal(error.status, 409);
    assert.equal(error.code, 'BRANCH_ALREADY_HAS_MANAGER');
    assert.match(error.i18n.en, /Michael Turner/);
    assert.equal(createdData, undefined);
  });

  it('TC-EMP-04 an email used by another account is refused (409 DUPLICATE_VALUE, ACC-01)', async () => {
    const data = {
      fullName: 'Nora Diaz',
      phoneNumber: '0908111020',
      email: 'employee2@gmail.com',
      role: 'RECEPTIONIST',
      hireDate: '2026-12-01',
      branchId: 2,
    };

    let error = null;
    try {
      await staffService.createEmployee(data);
    } catch (err) {
      error = err;
    }

    assert.equal(error.code, 'DUPLICATE_VALUE');
    assert.equal(error.details[0].field, 'email');
    assert.equal(createdData, undefined);
  });

  it('TC-EMP-05 an unknown branch is 404', async () => {
    const data = {
      fullName: 'Nora Diaz',
      phoneNumber: '0908111020',
      email: 'nora.diaz@gmail.com',
      role: 'RECEPTIONIST',
      hireDate: '2026-12-01',
      branchId: 99,
    };

    const promise = staffService.createEmployee(data);

    await rejectsWith(promise, 404, 'NOT_FOUND');
  });

  it('TC-EMP-06 the first password is random and only its hash is stored', async () => {
    const data = {
      fullName: 'Nora Diaz',
      phoneNumber: '0908111020',
      email: 'nora.diaz@gmail.com',
      role: 'RECEPTIONIST',
      hireDate: '2026-12-01',
      branchId: 2,
    };

    const employee = await staffService.createEmployee(data);

    assert.ok(hashedPassword.length >= 40, 'a long random password');
    assert.equal(createdHash, 'hash-of-the-random-password');
    assert.equal(employee.password, undefined);
    assert.equal(employee.passwordHash, undefined);
  });

  it('TC-EMP-07 the database trigger 50010 also becomes BRANCH_ALREADY_HAS_MANAGER', async () => {
    async function fakeCreateEmployeeHitsTrigger() {
      throw dbError(50010);
    }
    useFakes(staffRepository, { createEmployee: fakeCreateEmployeeHitsTrigger });
    const data = {
      fullName: 'Paul Grant',
      phoneNumber: '0908111022',
      email: 'paul.grant@gmail.com',
      role: 'BRANCH_MANAGER',
      hireDate: '2026-12-01',
      branchId: 2,
    };

    const promise = staffService.createEmployee(data);

    await rejectsWith(promise, 409, 'BRANCH_ALREADY_HAS_MANAGER');
  });

  // ---- UC 2.25: read employees ----

  it('TC-EMP-08 the Branch Manager lists only the employees of their branch', async () => {
    await staffService.listEmployees({ page: 1, pageSize: 20 }, managerOfBranch1);

    assert.equal(listFilters.branchId, 1);
  });

  it('TC-EMP-09 the Branch Manager asking for another branch gets 403 BRANCH_SCOPE_VIOLATION', async () => {
    const promise = staffService.listEmployees({ page: 1, pageSize: 20, branchId: 2 }, managerOfBranch1);

    await rejectsWith(promise, 403, 'BRANCH_SCOPE_VIOLATION');
  });

  it('TC-EMP-10 the Branch Manager does not see base salaries or session commissions', async () => {
    const page = await staffService.listEmployees({ page: 1, pageSize: 20 }, managerOfBranch1);

    assert.equal(page.data[0].baseSalary, undefined);
    assert.equal(page.data[0].sessionCommission, undefined);
  });

  it('TC-EMP-11 only the Admin can filter on a missing salary', async () => {
    await staffService.listEmployees({ page: 1, pageSize: 20, isSalaryMissing: 'true' }, managerOfBranch1);

    assert.equal(listFilters.isSalaryMissing, false);
  });

  it('TC-EMP-12 a Receptionist reads their own profile with "me", without salary', async () => {
    const employee = await staffService.getEmployee('me', receptionistUser);

    assert.equal(employee.employeeId, 2);
    assert.equal(employee.baseSalary, undefined);
  });

  it('TC-EMP-13 a Receptionist reading another employee gets 404', async () => {
    const promise = staffService.getEmployee(3, receptionistUser);

    await rejectsWith(promise, 404, 'NOT_FOUND');
  });

  it('TC-EMP-14 the Branch Manager reading an employee of another branch gets 404', async () => {
    const promise = staffService.getEmployee(receptionistOfBranch2.employeeId, managerOfBranch1);

    await rejectsWith(promise, 404, 'NOT_FOUND');
  });

  // ---- UC 2.25: change an employee ----

  it('TC-EMP-15 a Receptionist cannot become Branch Manager of a branch that has one (409, BRA-03)', async () => {
    const promise = staffService.updateEmployee(2, { role: 'BRANCH_MANAGER' }, admin);

    await rejectsWith(promise, 409, 'BRANCH_ALREADY_HAS_MANAGER');
    assert.equal(updatedFields, undefined);
  });

  it('TC-EMP-16 a Receptionist who becomes a PT needs a session commission (422, EMP-02)', async () => {
    const promise = staffService.updateEmployee(2, { role: 'PT' }, admin);

    await rejectsWith(promise, 422, 'VALIDATION_ERROR');
    assert.equal(updatedFields, undefined);
  });

  it('TC-EMP-17 a Receptionist becomes a PT with a session commission', async () => {
    await staffService.updateEmployee(2, { role: 'PT', sessionCommission: 150000 }, admin);

    assert.equal(updatedFields.role, 'PT');
    assert.equal(updatedFields.sessionCommission, 150000);
    assert.equal(updatedFields.fullName, 'Emily Carter');
  });

  it('TC-EMP-18 a PT who becomes a Receptionist loses the session commission (EMP-02)', async () => {
    await staffService.updateEmployee(3, { role: 'RECEPTIONIST' }, admin);

    assert.equal(updatedFields.role, 'RECEPTIONIST');
    assert.equal(updatedFields.sessionCommission, null);
  });

  it('TC-EMP-18a a PT with upcoming work schedules cannot become an Instructor (409)', async () => {
    const promise = staffService.updateEmployee(3, { role: 'INSTRUCTOR' }, admin);

    await rejectsWith(promise, 409, 'WORK_SCHEDULES_NOT_CANCELLED');
    assert.equal(updatedFields, undefined);
  });

  it('TC-EMP-18b a Receptionist without work schedules becomes an Instructor', async () => {
    await staffService.updateEmployee(2, { role: 'INSTRUCTOR' }, admin);

    assert.equal(updatedFields.role, 'INSTRUCTOR');
  });

  it('TC-EMP-19 the Admin cannot change their own role (409)', async () => {
    const promise = staffService.updateEmployee(6, { role: 'RECEPTIONIST' }, admin);

    await rejectsWith(promise, 409, 'CANNOT_CHANGE_OWN_ROLE');
    assert.equal(updatedFields, undefined);
  });

  it('TC-EMP-20 a phone number used by another employee is refused (409 DUPLICATE_VALUE, ACC-05)', async () => {
    const promise = staffService.updateEmployee(2, { phoneNumber: trainer.phoneNumber }, admin);

    await rejectsWith(promise, 409, 'DUPLICATE_VALUE');
    assert.equal(updatedFields, undefined);
  });

  // ---- UC 2.25: transfer ----

  it('TC-EMP-21 a PT is transferred: new assignment, cancelled schedules and appointments, returned sessions', async () => {
    const result = await staffService.transferEmployee(3, { branchId: 2, startDate: FUTURE });

    assert.equal(transferCalls.length, 1);
    assert.equal(result.branchAssignment.branch.branchId, 2);
    assert.equal(result.branchAssignment.startDate, FUTURE);
    assert.equal(result.cancelledSchedules, 2);
    assert.equal(result.cancelledAppointments, 3);
    assert.equal(result.returnedSessions, 3);
  });

  it('TC-EMP-22 a transfer to the same branch is refused (409 ASSIGNMENT_OVERLAP)', async () => {
    const promise = staffService.transferEmployee(3, { branchId: 1, startDate: FUTURE });

    await rejectsWith(promise, 409, 'ASSIGNMENT_OVERLAP');
    assert.equal(transferCalls.length, 0);
  });

  it('TC-EMP-23 a transfer date in the past is refused (422)', async () => {
    const promise = staffService.transferEmployee(3, { branchId: 2, startDate: PAST });

    await rejectsWith(promise, 422, 'VALIDATION_ERROR');
    assert.equal(transferCalls.length, 0);
  });

  it('TC-EMP-24 an Instructor with upcoming group sessions cannot be transferred (409, GRP-06)', async () => {
    let error = null;
    try {
      await staffService.transferEmployee(11, { branchId: 2, startDate: FUTURE });
    } catch (err) {
      error = err;
    }

    assert.equal(error.code, 'GROUP_SESSIONS_NOT_RESOLVED');
    assert.equal(error.details.length, 2);
    assert.equal(error.details[0].message, '21');
    assert.equal(transferCalls.length, 0);
  });

  it('TC-EMP-25 an employee who has left cannot be transferred (409 EMPLOYEE_LEFT, EMP-05)', async () => {
    const promise = staffService.transferEmployee(8, { branchId: 1, startDate: FUTURE });

    await rejectsWith(promise, 409, 'EMPLOYEE_LEFT');
  });

  // ---- UC 2.37: terminate ----

  it('TC-EMP-26 a PT is terminated: status Left, account Disabled, assignment ended, sessions returned', async () => {
    const result = await staffService.terminateEmployee(3, FUTURE, admin);

    assert.equal(terminateCalls.length, 1);
    assert.equal(terminateCalls[0].terminationDate, FUTURE);
    assert.equal(result.status, 'LEFT');
    assert.equal(result.accountStatus, 'DISABLED');
    assert.equal(result.endedAssignment.branchAssignmentId, 3);
    assert.equal(result.endedAssignment.endDate, FUTURE);
    assert.equal(result.cancelledSchedules, 2);
    assert.equal(result.cancelledAppointments, 3);
    assert.equal(result.returnedSessions, 3);
  });

  it('TC-EMP-27 an employee who is already terminated is refused (409 ALREADY_TERMINATED)', async () => {
    const promise = staffService.terminateEmployee(8, FUTURE, admin);

    await rejectsWith(promise, 409, 'ALREADY_TERMINATED');
    assert.equal(terminateCalls.length, 0);
  });

  it('TC-EMP-28 an Instructor with upcoming group sessions cannot be terminated (409, GRP-06)', async () => {
    const promise = staffService.terminateEmployee(11, FUTURE, admin);

    await rejectsWith(promise, 409, 'GROUP_SESSIONS_NOT_RESOLVED');
    assert.equal(terminateCalls.length, 0);
  });

  it('TC-EMP-29 a termination date in the past is refused (422)', async () => {
    const promise = staffService.terminateEmployee(3, PAST, admin);

    await rejectsWith(promise, 422, 'VALIDATION_ERROR');
    assert.equal(terminateCalls.length, 0);
  });

  it('TC-EMP-30 a termination date on the first day of the current assignment is refused (422)', async () => {
    const promise = staffService.terminateEmployee(12, '2099-01-01', admin);

    await rejectsWith(promise, 422, 'VALIDATION_ERROR');
    assert.equal(terminateCalls.length, 0);
  });

  it('TC-EMP-31 the Admin cannot terminate their own employment (409)', async () => {
    const promise = staffService.terminateEmployee(6, FUTURE, admin);

    await rejectsWith(promise, 409, 'CANNOT_DISABLE_OWN_ACCOUNT');
    assert.equal(terminateCalls.length, 0);
  });
});
