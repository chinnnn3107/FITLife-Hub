'use strict';
// Work shifts and work schedules (UC 2.16, 2.24, 2.26; ASG-02, ASG-03, EMP-05, GRP-03, REQ-05).
// No database is needed: the repository, the transaction and the freed-slot queue are replaced by fake
// functions (see beforeEach).
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('./helpers');
const { describe, it, beforeEach } = require('node:test');
const unitOfWork = require('../src/db/unitOfWork');
const freedSlots = require('../src/modules/booking/freedSlots');
const workScheduleService = require('../src/modules/workSchedule/workSchedule.service');
const workScheduleRepository = require('../src/modules/workSchedule/workSchedule.repository');

// The callers (req.user). For an employee, personId is the employee id.
const admin = { accountId: 6, role: 'ADMIN', personId: 6, branchId: null };
const managerOfBranch1 = { accountId: 1, role: 'BRANCH_MANAGER', personId: 1, branchId: 1 };
const receptionistUser = { accountId: 2, role: 'RECEPTIONIST', personId: 2, branchId: 1 };
const trainerUser = { accountId: 3, role: 'PT', personId: 3, branchId: 1 };

const WORK_DATE = '2099-01-05';

describe('Work shifts and work schedules (UC 2.16, 2.24, 2.26)', () => {
  // ---- Test data ----
  // Shifts as the repository returns them. The morning shift is already used by a work schedule.
  let morning;
  let afternoon;
  let evening;
  // What checkShift answers for the next new or changed shift.
  let shiftCheck;

  // Employees on the work date, as findEmployeeOn returns them.
  // Branch 1 opens 06:00-22:00, branch 2 opens 08:00-20:00.
  const receptionist = { employeeId: 2, role: 'RECEPTIONIST', status: 'WORKING', branchId: 1, openTime: '06:00', closeTime: '22:00' };
  const trainer = { employeeId: 3, role: 'PT', status: 'WORKING', branchId: 1, openTime: '06:00', closeTime: '22:00' };
  const instructor = { employeeId: 11, role: 'INSTRUCTOR', status: 'WORKING', branchId: 1, openTime: '06:00', closeTime: '22:00' };
  const receptionistOfBranch2 = { employeeId: 7, role: 'RECEPTIONIST', status: 'WORKING', branchId: 2, openTime: '08:00', closeTime: '20:00' };
  const employeeWhoLeft = { employeeId: 8, role: 'PT', status: 'LEFT', branchId: null, openTime: null, closeTime: null };
  const notAssigned = { employeeId: 12, role: 'RECEPTIONIST', status: 'WORKING', branchId: null, openTime: null, closeTime: null };
  const allEmployees = [receptionist, trainer, instructor, receptionistOfBranch2, employeeWhoLeft, notAssigned];

  // Work schedules as the repository returns them.
  let allSchedules;
  // What the fakes received.
  let listFilters;
  let insertedShift;
  let deletedShiftId;
  let queuedSlots;

  function makeSchedule(workScheduleId, employeeId, branchId, shift, status) {
    return {
      workScheduleId: workScheduleId,
      employee: { employeeId: employeeId, fullName: 'Employee ' + employeeId, role: 'RECEPTIONIST' },
      branch: { branchId: branchId, branchName: 'Branch ' + branchId },
      workDate: WORK_DATE,
      shift: { shiftId: shift.shiftId, shiftName: shift.shiftName, startTime: shift.startTime, endTime: shift.endTime },
      status: status,
    };
  }

  // ---- Fakes of workSchedule.repository ----

  async function fakeFindShift(tx, shiftId) {
    for (const shift of [morning, afternoon, evening]) {
      if (shift.shiftId === shiftId) {
        return shift;
      }
    }
    if (insertedShift && shiftId === 4) {
      return { shiftId: 4, shiftName: insertedShift.shiftName, startTime: insertedShift.startTime, endTime: insertedShift.endTime, isUsed: false };
    }
    return null;
  }

  async function fakeCheckShift() {
    return shiftCheck;
  }

  async function fakeInsertShift(tx, shift) {
    insertedShift = shift;
    return 4;
  }

  async function fakeDeleteShift(tx, shiftId) {
    deletedShiftId = shiftId;
  }

  async function fakeListSchedules(tx, filters) {
    listFilters = filters;
    return { items: [], totalItems: 0 };
  }

  async function fakeFindEmployeeOn(tx, employeeId) {
    for (const employee of allEmployees) {
      if (employee.employeeId === employeeId) {
        return employee;
      }
    }
    return null;
  }

  // Emily (2) already works the morning shift on the work date.
  async function fakeHasScheduled(tx, employeeId, workDate, shiftId) {
    return employeeId === 2 && shiftId === 1;
  }

  // Saves the new schedule in allSchedules and returns its id.
  async function fakeInsertSchedule(tx, employeeId, shiftId) {
    const workScheduleId = 100 + allSchedules.length;
    const shift = await fakeFindShift(tx, shiftId);
    const employee = await fakeFindEmployeeOn(tx, employeeId);
    allSchedules.push(makeSchedule(workScheduleId, employeeId, employee.branchId, shift, 'SCHEDULED'));
    return workScheduleId;
  }

  async function fakeFindSchedule(tx, workScheduleId) {
    for (const schedule of allSchedules) {
      if (schedule.workScheduleId === workScheduleId) {
        return schedule;
      }
    }
    return null;
  }

  // Schedule 15 has 2 Booked PT appointments.
  async function fakeCountBookedAppointments(tx, workScheduleId) {
    if (workScheduleId === 15) {
      return 2;
    }
    return 0;
  }

  async function fakeCancelSchedule(tx, workScheduleId) {
    const schedule = await fakeFindSchedule(tx, workScheduleId);
    schedule.status = 'CANCELLED';
    return true;
  }

  // The evening shift 17:00-22:00 holds the time slots 12 to 16.
  async function fakeListTimeSlotIdsInShift(tx, shiftId) {
    if (shiftId === 3) {
      return [12, 13, 14, 15, 16];
    }
    return [];
  }

  // Fake of freedSlots.queueFreedSlot
  function fakeQueueFreedSlot(slot) {
    queuedSlots.push(slot);
  }

  // Runs before every test, so each test starts clean.
  beforeEach(() => {
    morning = { shiftId: 1, shiftName: 'Morning', startTime: '06:00', endTime: '12:00', isUsed: true };
    afternoon = { shiftId: 2, shiftName: 'Afternoon', startTime: '12:00', endTime: '17:00', isUsed: false };
    evening = { shiftId: 3, shiftName: 'Evening', startTime: '17:00', endTime: '22:00', isUsed: false };
    shiftCheck = { nameUsed: false, overlaps: false, onSlotBoundaries: true };

    allSchedules = [
      makeSchedule(15, 2, 1, morning, 'SCHEDULED'),
      makeSchedule(16, 2, 1, afternoon, 'CANCELLED'),
      makeSchedule(17, 7, 2, afternoon, 'SCHEDULED'),
    ];
    listFilters = undefined;
    insertedShift = undefined;
    deletedShiftId = undefined;
    queuedSlots = [];

    restoreFakes();
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    useFakes(freedSlots, { queueFreedSlot: fakeQueueFreedSlot });
    useFakes(workScheduleRepository, {
      findShift: fakeFindShift,
      checkShift: fakeCheckShift,
      insertShift: fakeInsertShift,
      deleteShift: fakeDeleteShift,
      listSchedules: fakeListSchedules,
      findEmployeeOn: fakeFindEmployeeOn,
      hasScheduled: fakeHasScheduled,
      insertSchedule: fakeInsertSchedule,
      findSchedule: fakeFindSchedule,
      countBookedAppointments: fakeCountBookedAppointments,
      cancelSchedule: fakeCancelSchedule,
      listTimeSlotIdsInShift: fakeListTimeSlotIdsInShift,
    });
  });

  // ---- UC 2.24: work shifts ----

  it('TC-WS-01 the Admin creates a shift whose times are time-slot boundaries', async () => {
    const body = { shiftName: 'Late', startTime: '20:00', endTime: '22:00' };

    const shift = await workScheduleService.createShift(body);

    assert.equal(insertedShift, body);
    assert.equal(shift.shiftId, 4);
    assert.equal(shift.isUsed, false);
  });

  it('TC-WS-02 a shift that does not start or end on a time-slot boundary is refused (422, ASG-02)', async () => {
    shiftCheck.onSlotBoundaries = false;

    const promise = workScheduleService.createShift({ shiftName: 'Late', startTime: '20:30', endTime: '22:00' });

    await rejectsWith(promise, 422, 'SHIFT_NOT_ON_SLOT_BOUNDARY');
    assert.equal(insertedShift, undefined);
  });

  it('TC-WS-03 a shift that overlaps another shift is refused (409 SHIFT_OVERLAP, ASG-02)', async () => {
    shiftCheck.overlaps = true;

    const promise = workScheduleService.createShift({ shiftName: 'Midday', startTime: '11:00', endTime: '13:00' });

    await rejectsWith(promise, 409, 'SHIFT_OVERLAP');
    assert.equal(insertedShift, undefined);
  });

  it('TC-WS-04 a used shift name is refused (409 DUPLICATE_VALUE)', async () => {
    shiftCheck.nameUsed = true;

    const promise = workScheduleService.createShift({ shiftName: 'Evening', startTime: '20:00', endTime: '22:00' });

    await rejectsWith(promise, 409, 'DUPLICATE_VALUE');
  });

  it('TC-WS-05 a shift used by a work schedule cannot be changed (409 IN_USE)', async () => {
    const promise = workScheduleService.updateShift(1, { shiftName: 'Early' });

    await rejectsWith(promise, 409, 'IN_USE');
  });

  it('TC-WS-06 a new start time after the current end time is refused (422)', async () => {
    const promise = workScheduleService.updateShift(2, { startTime: '18:00' });

    await rejectsWith(promise, 422, 'VALIDATION_ERROR');
  });

  it('TC-WS-07 a shift used by a work schedule cannot be deleted (409 IN_USE)', async () => {
    const promise = workScheduleService.deleteShift(1);

    await rejectsWith(promise, 409, 'IN_USE');
    assert.equal(deletedShiftId, undefined);
  });

  it('TC-WS-08 an unused shift is deleted', async () => {
    await workScheduleService.deleteShift(2);

    assert.equal(deletedShiftId, 2);
  });

  // ---- UC 2.16, 2.26: read work schedules ----

  it('TC-WS-09 a Receptionist sees only their own work schedules (UC 2.16)', async () => {
    await workScheduleService.listSchedules({ page: 1, pageSize: 20 }, receptionistUser);

    assert.equal(listFilters.employeeId, 2);
  });

  it('TC-WS-10 a PT asking for the schedules of another employee gets 403', async () => {
    const promise = workScheduleService.listSchedules({ page: 1, pageSize: 20, employeeId: 2 }, trainerUser);

    await rejectsWith(promise, 403, 'FORBIDDEN');
  });

  it('TC-WS-11 the Branch Manager sees the schedules of their own branch', async () => {
    await workScheduleService.listSchedules({ page: 1, pageSize: 20 }, managerOfBranch1);

    assert.equal(listFilters.branchId, 1);
  });

  // ---- UC 2.26: create work schedules ----

  it('TC-WS-12 the Branch Manager schedules a Receptionist in two shifts of one day', async () => {
    const schedules = await workScheduleService.createSchedules(
      { employeeId: 2, workDate: WORK_DATE, shiftIds: [2, 3] },
      managerOfBranch1,
    );

    assert.equal(schedules.length, 2);
    assert.equal(schedules[0].shift.shiftId, 2);
    assert.equal(schedules[1].shift.shiftId, 3);
    assert.equal(schedules[0].status, 'SCHEDULED');
    assert.equal(queuedSlots.length, 0, 'only a PT schedule frees PT slots');
  });

  it('TC-WS-13 a new PT schedule sends every time slot of the shift to the freed-slot job (REQ-05)', async () => {
    await workScheduleService.createSchedules({ employeeId: 3, workDate: WORK_DATE, shiftIds: [3] }, managerOfBranch1);

    assert.equal(queuedSlots.length, 5);
    const { trainerName, branchName, ...slot } = queuedSlots[0];
    assert.deepEqual(slot, { date: WORK_DATE, timeSlotId: 12, branchId: 1 });
    // The email names the PT and the branch of the free slot (UC 2.48 step 3).
    assert.ok(trainerName, 'the PT is named');
    assert.ok(branchName, 'the branch is named');
  });

  it('TC-WS-14 an Instructor cannot get a work schedule (422 EMPLOYEE_NOT_SCHEDULABLE, GRP-03)', async () => {
    const promise = workScheduleService.createSchedules({ employeeId: 11, workDate: WORK_DATE, shiftIds: [3] }, managerOfBranch1);

    await rejectsWith(promise, 422, 'EMPLOYEE_NOT_SCHEDULABLE');
    assert.equal(allSchedules.length, 3);
  });

  it('TC-WS-15 the same shift twice on one day is refused (409 SCHEDULE_CONFLICT, ASG-03)', async () => {
    const promise = workScheduleService.createSchedules({ employeeId: 2, workDate: WORK_DATE, shiftIds: [1] }, managerOfBranch1);

    await rejectsWith(promise, 409, 'SCHEDULE_CONFLICT');
  });

  it('TC-WS-16 a shift outside the opening hours of the branch is refused (409 SHIFT_OUTSIDE_HOURS)', async () => {
    // Branch 2 opens at 08:00, the morning shift starts at 06:00.
    const promise = workScheduleService.createSchedules({ employeeId: 7, workDate: WORK_DATE, shiftIds: [1] }, admin);

    await rejectsWith(promise, 409, 'SHIFT_OUTSIDE_HOURS');
  });

  it('TC-WS-17 an employee with no branch assignment on the day is refused (409 NO_BRANCH_ASSIGNMENT)', async () => {
    const promise = workScheduleService.createSchedules({ employeeId: 12, workDate: WORK_DATE, shiftIds: [2] }, admin);

    await rejectsWith(promise, 409, 'NO_BRANCH_ASSIGNMENT');
  });

  it('TC-WS-18 the Branch Manager cannot schedule an employee of another branch (403)', async () => {
    const promise = workScheduleService.createSchedules({ employeeId: 7, workDate: WORK_DATE, shiftIds: [2] }, managerOfBranch1);

    await rejectsWith(promise, 403, 'BRANCH_SCOPE_VIOLATION');
  });

  it('TC-WS-19 an employee who has left cannot get a work schedule (409 EMPLOYEE_LEFT, EMP-05)', async () => {
    const promise = workScheduleService.createSchedules({ employeeId: 8, workDate: WORK_DATE, shiftIds: [2] }, admin);

    await rejectsWith(promise, 409, 'EMPLOYEE_LEFT');
  });

  it('TC-WS-20 the database trigger 50034 also becomes EMPLOYEE_NOT_SCHEDULABLE', async () => {
    async function fakeInsertScheduleHitsTrigger() {
      throw dbError(50034);
    }
    useFakes(workScheduleRepository, { insertSchedule: fakeInsertScheduleHitsTrigger });

    const promise = workScheduleService.createSchedules({ employeeId: 2, workDate: WORK_DATE, shiftIds: [2] }, admin);

    await rejectsWith(promise, 422, 'EMPLOYEE_NOT_SCHEDULABLE');
  });

  // ---- UC 2.26: cancel a work schedule ----

  it('TC-WS-21 cancelling a schedule cancels its Booked appointments and returns their sessions', async () => {
    const result = await workScheduleService.cancelSchedule(15, managerOfBranch1);

    assert.equal(result.status, 'CANCELLED');
    assert.equal(result.cancelledAppointments, 2);
    assert.equal(result.returnedSessions, 2);
    assert.equal(allSchedules[0].status, 'CANCELLED');
  });

  it('TC-WS-22 a cancelled schedule cannot be cancelled again (409 SCHEDULE_STATE_INVALID)', async () => {
    const promise = workScheduleService.cancelSchedule(16, managerOfBranch1);

    await rejectsWith(promise, 409, 'SCHEDULE_STATE_INVALID');
  });

  it('TC-WS-23 the Branch Manager cannot cancel a schedule of another branch (403)', async () => {
    const promise = workScheduleService.cancelSchedule(17, managerOfBranch1);

    await rejectsWith(promise, 403, 'BRANCH_SCOPE_VIOLATION');
    assert.equal(allSchedules[2].status, 'SCHEDULED');
  });
});
