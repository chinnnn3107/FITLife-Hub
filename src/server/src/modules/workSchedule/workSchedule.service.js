'use strict';
// Work shifts and work schedules (UC 2.16, 2.24, 2.26; ASG-02, ASG-03, EMP-05, GRP-03, REQ-05).
//
// The Admin manages the work shifts (for example Morning 06:00-12:00). The Branch Manager schedules the employees
// of their branch in shifts on a date, and cancels schedules. Only Receptionists and PTs work in shifts: the
// Branch Manager, the Admin and Instructors have no work schedules (UC 2.26).
// The service checks each rule first and throws the error code of the API Contract (Tables 14 and 18); the
// database triggers are the safety net, and translateDbError() turns their errors into the same codes.
const unitOfWork = require('../../db/unitOfWork');
const { resolveBranchScope } = require('../../middleware/auth');
const { offsetOf, buildMeta } = require('../../shared/pagination');
const { AppError, msg, notFound, forbidden, validation, branchScopeViolation } = require('../../shared/errors');
const { WorkScheduleStatus } = require('../../shared/enums');
const freedSlots = require('../booking/freedSlots');
const workScheduleRepository = require('./workSchedule.repository');

// The roles that work in scheduled shifts.
const SCHEDULABLE_ROLES = ['RECEPTIONIST', 'PT'];

// ---------- Error codes of the API Contract (Tables 14 and 18) ----------

// Messages of each error code: [HTTP status, Vietnamese, English].
const ERROR_MESSAGES = {
  SHIFT_OVERLAP: [409, 'Ca làm trùng giờ với một ca khác.', 'The shift overlaps another shift.'],
  SHIFT_NOT_ON_SLOT_BOUNDARY: [
    422,
    'Giờ bắt đầu và kết thúc của ca phải trùng mốc khung giờ.',
    'The start and end times of a shift must be time-slot boundaries.',
  ],
  IN_USE: [409, 'Ca làm đã được dùng trong lịch làm, không sửa hoặc xóa được.', 'The shift is used by a work schedule.'],
  SCHEDULE_CONFLICT: [409, 'Nhân viên đã có lịch làm ca này trong ngày.', 'The employee already works this shift on that day.'],
  NO_BRANCH_ASSIGNMENT: [409, 'Nhân viên không được phân công chi nhánh vào ngày này.', 'The employee has no branch assignment on that day.'],
  SHIFT_OUTSIDE_HOURS: [409, 'Ca làm nằm ngoài giờ mở cửa của chi nhánh.', 'The shift is outside the opening hours of the branch.'],
  EMPLOYEE_LEFT: [409, 'Nhân viên đã nghỉ việc.', 'The employee has left.'],
  EMPLOYEE_NOT_SCHEDULABLE: [
    422,
    'Chỉ Lễ tân và PT có lịch làm; Quản lý chi nhánh, Admin và HLV lớp nhóm thì không.',
    'Only Receptionists and PTs have work schedules; Branch Managers, Admins and Instructors do not.',
  ],
  SCHEDULE_STATE_INVALID: [409, 'Lịch làm đã bị hủy trước đó.', 'The work schedule is already cancelled.'],
};

// Makes the error of a code, for example scheduleError('SHIFT_OVERLAP').
function scheduleError(code) {
  const messages = ERROR_MESSAGES[code];
  return new AppError(messages[0], code, msg(messages[1], messages[2]));
}

function shiftNameUsed() {
  return new AppError(409, 'DUPLICATE_VALUE', msg('Tên ca làm đã tồn tại.', 'The shift name is already used.'), [
    { field: 'shiftName', code: 'DUPLICATE_VALUE' },
  ]);
}

// SQL Server error numbers (unique index, triggers of 03-integrity-triggers.sql) -> error codes.
const DB_ERROR_CODES = {
  2601: 'SCHEDULE_CONFLICT', // UQ_WS_Scheduled: the same employee, day and shift twice
  50005: 'EMPLOYEE_LEFT',
  50020: 'IN_USE',
  50021: 'SHIFT_OVERLAP',
  50022: 'SHIFT_NOT_ON_SLOT_BOUNDARY',
  50030: 'NO_BRANCH_ASSIGNMENT',
  50031: 'SHIFT_OUTSIDE_HOURS',
  50032: 'SCHEDULE_STATE_INVALID',
  50034: 'EMPLOYEE_NOT_SCHEDULABLE',
};

// Turns a database error into the matching contract error. Other errors are returned unchanged.
function translateDbError(err) {
  const code = err ? DB_ERROR_CODES[err.dbNumber] : undefined;
  if (code) {
    return scheduleError(code);
  }
  return err;
}

// Runs work(tx) in a transaction and translates the database errors.
async function runInTransaction(work) {
  try {
    return await unitOfWork.withTransaction(work);
  } catch (err) {
    throw translateDbError(err);
  }
}

async function findShiftOr404(tx, shiftId) {
  const shift = await workScheduleRepository.findShift(tx, shiftId);
  if (!shift) {
    throw notFound('workShift');
  }
  return shift;
}

// ---------- UC 2.24: work shifts ----------

// ASG-02: the times are time-slot boundaries, the name is unique and the shift does not overlap another one.
async function checkShiftRules(tx, shift, excludeShiftId) {
  const check = await workScheduleRepository.checkShift(tx, shift, excludeShiftId);
  if (!check.onSlotBoundaries) {
    throw scheduleError('SHIFT_NOT_ON_SLOT_BOUNDARY');
  }
  if (check.nameUsed) {
    throw shiftNameUsed();
  }
  if (check.overlaps) {
    throw scheduleError('SHIFT_OVERLAP');
  }
}

// GET /work-shifts
async function listShifts() {
  return workScheduleRepository.listShifts(null);
}

// POST /work-shifts
async function createShift(body) {
  return runInTransaction(async function (tx) {
    await checkShiftRules(tx, body, null);
    const shiftId = await workScheduleRepository.insertShift(tx, body);
    return workScheduleRepository.findShift(tx, shiftId);
  });
}

// PATCH /work-shifts/{shiftId}: only a shift that no work schedule uses.
async function updateShift(shiftId, body) {
  return runInTransaction(async function (tx) {
    const shift = await findShiftOr404(tx, shiftId);
    if (shift.isUsed) {
      throw scheduleError('IN_USE');
    }

    const changed = { shiftName: shift.shiftName, startTime: shift.startTime, endTime: shift.endTime };
    if (body.shiftName !== undefined) {
      changed.shiftName = body.shiftName;
    }
    if (body.startTime !== undefined) {
      changed.startTime = body.startTime;
    }
    if (body.endTime !== undefined) {
      changed.endTime = body.endTime;
    }
    // Only one of the two times may have been sent, so check them again together.
    if (changed.startTime >= changed.endTime) {
      throw validation([{ field: 'endTime', code: 'OUT_OF_RANGE', message: msg('Giờ bắt đầu phải trước giờ kết thúc.', 'The start time must be before the end time.') }]);
    }

    await checkShiftRules(tx, changed, shiftId);
    await workScheduleRepository.updateShift(tx, shiftId, changed);
    return workScheduleRepository.findShift(tx, shiftId);
  });
}

// DELETE /work-shifts/{shiftId}: only a shift that no work schedule uses.
async function deleteShift(shiftId) {
  return runInTransaction(async function (tx) {
    const shift = await findShiftOr404(tx, shiftId);
    if (shift.isUsed) {
      throw scheduleError('IN_USE');
    }
    await workScheduleRepository.deleteShift(tx, shiftId);
  });
}

// ---------- UC 2.16, 2.26: work schedules ----------

// GET /work-schedules. Receptionists and PTs see only their own schedules (UC 2.16); the Branch Manager the
// schedules of their branch (403 for another branch); the Admin every branch.
async function listSchedules(query, user) {
  const filters = {
    employeeId: query.employeeId,
    branchId: query.branchId,
    from: query.from,
    to: query.to,
    status: WorkScheduleStatus.toDb(query.status),
  };
  if (user.role === 'RECEPTIONIST' || user.role === 'PT') {
    if (query.employeeId !== undefined && query.employeeId !== user.personId) {
      throw forbidden();
    }
    filters.employeeId = user.personId;
  }
  if (user.role === 'BRANCH_MANAGER') {
    filters.branchId = resolveBranchScope(user, query.branchId);
  }

  const page = await workScheduleRepository.listSchedules(null, filters, offsetOf(query));
  return { data: page.items, meta: buildMeta(query, page.totalItems) };
}

// POST /work-schedules: one Scheduled schedule per shift, for one employee on one day, in one transaction.
// After the commit, every time slot of a new PT schedule is sent to the freed-slot job, so the members with a
// matching Pending booking request are told (UC 2.26 step 10, REQ-05).
async function createSchedules(body, user) {
  const result = await runInTransaction(async function (tx) {
    const employee = await workScheduleRepository.findEmployeeOn(tx, body.employeeId, body.workDate);
    if (!employee) {
      throw notFound('employee');
    }
    if (employee.status === 'LEFT') {
      throw scheduleError('EMPLOYEE_LEFT');
    }
    if (!SCHEDULABLE_ROLES.includes(employee.role)) {
      throw scheduleError('EMPLOYEE_NOT_SCHEDULABLE');
    }
    // ASG-03: the work date lies within a branch assignment, at the Branch Manager's own branch.
    if (!employee.branchId) {
      throw scheduleError('NO_BRANCH_ASSIGNMENT');
    }
    if (user.role === 'BRANCH_MANAGER' && employee.branchId !== user.branchId) {
      throw branchScopeViolation();
    }

    const schedules = [];
    for (const shiftId of body.shiftIds) {
      const shift = await findShiftOr404(tx, shiftId);
      if (shift.startTime < employee.openTime || shift.endTime > employee.closeTime) {
        throw scheduleError('SHIFT_OUTSIDE_HOURS');
      }
      const alreadyScheduled = await workScheduleRepository.hasScheduled(tx, employee.employeeId, body.workDate, shiftId);
      if (alreadyScheduled) {
        throw scheduleError('SCHEDULE_CONFLICT');
      }
      const workScheduleId = await workScheduleRepository.insertSchedule(tx, employee.employeeId, shiftId, body.workDate);
      schedules.push(await workScheduleRepository.findSchedule(tx, workScheduleId));
    }
    return { employee: employee, schedules: schedules };
  });

  if (result.employee.role === 'PT') {
    for (const schedule of result.schedules) {
      const timeSlotIds = await workScheduleRepository.listTimeSlotIdsInShift(null, schedule.shift.shiftId);
      for (const timeSlotId of timeSlotIds) {
        freedSlots.queueFreedSlot({
          date: schedule.workDate,
          timeSlotId: timeSlotId,
          branchId: schedule.branch.branchId,
          trainerName: schedule.employee.fullName,
          branchName: schedule.branch.branchName,
        });
      }
    }
  }
  return result.schedules;
}

// POST /work-schedules/{workScheduleId}/cancel: Cancelled is final (ASG-03). The trigger cancels the Booked PT
// appointments of the schedule (CancelledBy System) and returns their sessions, in the same transaction.
// The slots are not sent to the freed-slot job: with the schedule cancelled, nobody can book them.
async function cancelSchedule(workScheduleId, user) {
  return runInTransaction(async function (tx) {
    const schedule = await workScheduleRepository.findSchedule(tx, workScheduleId);
    if (!schedule) {
      throw notFound('workSchedule');
    }
    if (user.role === 'BRANCH_MANAGER' && (!schedule.branch || schedule.branch.branchId !== user.branchId)) {
      throw branchScopeViolation();
    }
    if (schedule.status !== 'SCHEDULED') {
      throw scheduleError('SCHEDULE_STATE_INVALID');
    }

    const bookedCount = await workScheduleRepository.countBookedAppointments(tx, workScheduleId);
    const done = await workScheduleRepository.cancelSchedule(tx, workScheduleId);
    if (!done) {
      throw scheduleError('SCHEDULE_STATE_INVALID'); // cancelled meanwhile by another request
    }
    return {
      workScheduleId: workScheduleId,
      status: 'CANCELLED',
      cancelledAppointments: bookedCount,
      returnedSessions: bookedCount, // each cancelled Booked appointment gives its session back (PT-06)
    };
  });
}

module.exports = {
  listShifts,
  createShift,
  updateShift,
  deleteShift,
  listSchedules,
  createSchedules,
  cancelSchedule,
};
