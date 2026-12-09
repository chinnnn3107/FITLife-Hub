'use strict';
// Staff & Payroll: employees, branch assignments, transfer, termination, salary and the monthly salary report
// (UC 2.1, 2.25, 2.27, 2.29, 2.37; ACC-07, BRA-03, ASG-01, ASG-04, EMP-02 to EMP-05, GRP-06, SAL-04).
//
// Only the Admin creates, changes, transfers and terminates employees, and enters salaries (the routes check the role).
// The Branch Manager reads the employees of their branch; every employee reads their own profile.
// The service checks each rule first and throws the error code of the API Contract (Table 19); the database
// triggers and procedures are the safety net, and translateDbError() turns their errors into the same codes.
//
// An Instructor is an employee with role INSTRUCTOR: nothing else is needed here. The database refuses
// a work schedule for an Instructor (trigger 50034), and their group sessions block a transfer or a termination.
const { randomBytes } = require('node:crypto');
const unitOfWork = require('../../db/unitOfWork');
const passwordHasher = require('../identity/passwordHasher');
const { resolveBranchScope } = require('../../middleware/auth');
const { offsetOf, buildMeta } = require('../../shared/pagination');
const { today } = require('../../shared/dates');
const { AppError, msg, notFound, conflict, forbidden, validation } = require('../../shared/errors');
const { Role, EmployeeStatus } = require('../../shared/enums');
const bookingService = require('../booking/booking.service');
const staffRepository = require('./staff.repository');

// ---------- Error codes of the API Contract (Table 19) ----------

// Messages of each error code: [Vietnamese, English].
const ERROR_MESSAGES = {
  BRANCH_ALREADY_HAS_MANAGER: ['Chi nhánh đã có Quản lý chi nhánh.', 'The branch already has a Branch Manager.'],
  ASSIGNMENT_OVERLAP: [
    'Phân công mới phải bắt đầu sau phân công hiện tại, tại một chi nhánh khác.',
    'The new assignment must start after the current one, at another branch.',
  ],
  EMPLOYEE_LEFT: ['Nhân viên đã nghỉ việc.', 'The employee has left.'],
  GROUP_SESSIONS_NOT_RESOLVED: [
    'Hãy giao các buổi lớp nhóm sắp tới cho HLV lớp nhóm khác hoặc hủy chúng trước.',
    'Give the upcoming group sessions of this instructor to another instructor or cancel them first.',
  ],
  WORK_SCHEDULES_NOT_CANCELLED: [
    'Nhân viên còn lịch làm việc sắp tới. Hãy hủy các lịch này trước khi đổi vai trò.',
    'The employee still has upcoming work schedules. Cancel them before changing the role.',
  ],
  ALREADY_TERMINATED: ['Nhân viên đã nghỉ việc trước đó.', 'The employee is already terminated.'],
  CANNOT_DISABLE_OWN_ACCOUNT: ['Bạn không thể tự cho mình nghỉ việc.', 'You cannot terminate your own employment.'],
  CANNOT_CHANGE_OWN_ROLE: ['Bạn không thể tự đổi vai trò của mình.', 'You cannot change your own role.'],
};

// Makes the 409 error of a code, for example staffError('EMPLOYEE_LEFT').
function staffError(code) {
  const messages = ERROR_MESSAGES[code];
  return conflict(code, msg(messages[0], messages[1]));
}

// UC 2.1 alt. flow 4 and UC 2.25 alt. flow 1: the error shows the current Branch Manager.
function branchHasManager(branch) {
  return conflict(
    'BRANCH_ALREADY_HAS_MANAGER',
    msg(
      'Chi nhánh ' + branch.branchName + ' đã có Quản lý chi nhánh: ' + branch.managerName + '.',
      'Branch ' + branch.branchName + ' already has a Branch Manager: ' + branch.managerName + '.',
    ),
  );
}

// 409 DUPLICATE_VALUE with the fields that are already used.
function duplicateValue(fields) {
  const details = [];
  for (const field of fields) {
    details.push({ field: field, code: 'DUPLICATE_VALUE' });
  }
  return new AppError(409, 'DUPLICATE_VALUE', msg('Giá trị đã được sử dụng.', 'The value is already used.'), details);
}

// SQL Server error numbers (triggers of 03-integrity-triggers.sql, procedures of 05-business-procedures.sql) -> error codes.
const DB_ERROR_CODES = {
  50005: 'EMPLOYEE_LEFT',
  50010: 'BRANCH_ALREADY_HAS_MANAGER',
  50011: 'ASSIGNMENT_OVERLAP',
  50091: 'GROUP_SESSIONS_NOT_RESOLVED',
  50120: 'ASSIGNMENT_OVERLAP',
  50122: 'ALREADY_TERMINATED',
};

// Turns a database error into the matching contract error. Other errors are returned unchanged.
function translateDbError(err) {
  const code = err ? DB_ERROR_CODES[err.dbNumber] : undefined;
  if (code) {
    return staffError(code);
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

// ---------- Who may see what ----------

// Salary data is for the Admin only (API Contract, Table 11).
function hideSalaryFor(employee, user) {
  if (user.role !== 'ADMIN') {
    delete employee.baseSalary;
    delete employee.sessionCommission;
  }
}

// The Admin reads everyone, the Branch Manager the employees of their branch, every employee themself.
function canRead(employee, user) {
  if (user.role === 'ADMIN') {
    return true;
  }
  if (employee.employeeId === user.personId) {
    return true;
  }
  if (user.role === 'BRANCH_MANAGER' && employee.branch && employee.branch.branchId === user.branchId) {
    return true;
  }
  return false;
}

// ---------- Checks ----------

async function findEmployeeOr404(tx, employeeId) {
  const employee = await staffRepository.findEmployee(tx, employeeId);
  if (!employee) {
    throw notFound('employee');
  }
  return employee;
}

async function findBranchOr404(tx, branchId) {
  const branch = await staffRepository.findBranch(tx, branchId);
  if (!branch) {
    throw notFound('branch');
  }
  return branch;
}

// ACC-01, ACC-05: the email of every account and the phone number of every employee are unique.
async function checkUsedValues(tx, values, excludeEmployeeId) {
  const used = await staffRepository.findUsedValues(tx, values, excludeEmployeeId);
  const fields = [];
  if (used.email) {
    fields.push('email');
  }
  if (used.phoneNumber) {
    fields.push('phoneNumber');
  }
  if (fields.length > 0) {
    throw duplicateValue(fields);
  }
}

// BRA-03: a branch has at most one Branch Manager. employeeId is the employee who becomes the manager.
function checkNoOtherManager(branch, employeeId) {
  if (branch.managerId && branch.managerId !== employeeId) {
    throw branchHasManager(branch);
  }
}

// GRP-06: the Scheduled group sessions of an instructor from this date must first be given to another
// instructor or cancelled (UC 2.10). The error lists them, as in the API Contract example.
async function checkNoGroupSessionsFrom(tx, employeeId, fromDate) {
  const sessionIds = await staffRepository.listGroupSessionIdsFrom(tx, employeeId, fromDate);
  if (sessionIds.length === 0) {
    return;
  }
  const details = [];
  for (const sessionId of sessionIds) {
    details.push({ field: 'groupSessionId', code: 'NOT_RESOLVED', message: String(sessionId) });
  }
  const messages = ERROR_MESSAGES.GROUP_SESSIONS_NOT_RESOLVED;
  throw new AppError(409, 'GROUP_SESSIONS_NOT_RESOLVED', msg(messages[0], messages[1]), details);
}

// A transfer or a termination cannot change the past: the date is today or later.
// (Dates are "yyyy-MM-dd" strings, so comparing the strings compares the days.)
function checkNotPast(field, value) {
  if (value < today()) {
    throw validation([{ field: field, code: 'OUT_OF_RANGE', message: msg('Ngày phải là hôm nay hoặc sau hôm nay.', 'The date must be today or later.') }]);
  }
}

// ---------- UC 2.1: create an employee ----------

// POST /employees: the account, the employee profile and the first branch assignment, in one transaction.
async function createEmployee(data) {
  // The first password is random and never shown: the employee sets their own with "Forgot password" (UC 2.3).
  const randomPassword = randomBytes(32).toString('base64url');
  const passwordHash = await passwordHasher.hash(randomPassword);

  return runInTransaction(async function (tx) {
    const branch = await findBranchOr404(tx, data.branchId);
    if (data.role === 'BRANCH_MANAGER') {
      checkNoOtherManager(branch, null);
    }
    await checkUsedValues(tx, { email: data.email, phoneNumber: data.phoneNumber }, null);

    const employeeId = await staffRepository.createEmployee(tx, data, passwordHash);
    return staffRepository.findEmployee(tx, employeeId);
  });
}

// ---------- UC 2.25: read and change employees ----------

// GET /employees (BM: their branch, 403 for another branch; ADM: every branch)
async function listEmployees(query, user) {
  const filters = {
    branchId: resolveBranchScope(user, query.branchId),
    role: Role.toDb(query.role),
    status: EmployeeStatus.toDb(query.status),
    isSalaryMissing: false,
    q: query.q,
  };
  // Only the Admin may filter on salary data.
  if (user.role === 'ADMIN' && query.isSalaryMissing === 'true') {
    filters.isSalaryMissing = true;
  }

  const page = await staffRepository.listEmployees(null, filters, offsetOf(query));
  for (const employee of page.items) {
    hideSalaryFor(employee, user);
  }
  return { data: page.items, meta: buildMeta(query, page.totalItems) };
}

// GET /employees/{employeeId or me}. An employee outside the caller's scope is 404, so it is not revealed.
async function getEmployee(employeeIdOrMe, user) {
  let employeeId = employeeIdOrMe;
  if (employeeIdOrMe === 'me') {
    employeeId = user.personId;
  }
  const employee = await findEmployeeOr404(null, employeeId);
  if (!canRead(employee, user)) {
    throw notFound('employee');
  }
  hideSalaryFor(employee, user);
  return employee;
}

// PATCH /employees/{employeeId}: full name, phone number and role. A role change also changes the role of the
// account (the database trigger does it, ACC-03), so the employee's open sessions end at the next request.
async function updateEmployee(employeeId, body, admin) {
  return runInTransaction(async function (tx) {
    const employee = await findEmployeeOr404(tx, employeeId);

    let role = employee.role;
    if (body.role !== undefined) {
      role = body.role;
    }
    const roleChanges = role !== employee.role;

    // An Admin who changed their own role would lose the Admin portal at once.
    if (roleChanges && employeeId === admin.personId) {
      throw staffError('CANNOT_CHANGE_OWN_ROLE');
    }

    // EMP-02: only a PT has a session commission, and a new PT needs one.
    let sessionCommission = null;
    if (role === 'PT') {
      sessionCommission = employee.sessionCommission;
      if (body.sessionCommission !== undefined) {
        sessionCommission = body.sessionCommission;
      }
      if (sessionCommission === null) {
        throw validation([
          { field: 'sessionCommission', code: 'REQUIRED', message: msg('PT cần có hoa hồng mỗi buổi (từ 0 trở lên).', 'A PT needs a session commission (0 or more).') },
        ]);
      }
    }

    // BRA-03: the branch of a new Branch Manager has no other manager.
    if (roleChanges && role === 'BRANCH_MANAGER') {
      const assignment = await staffRepository.findOpenAssignment(tx, employeeId);
      if (assignment) {
        const branch = await findBranchOr404(tx, assignment.branch.branchId);
        checkNoOtherManager(branch, employeeId);
      }
    }

    let fullName = employee.fullName;
    if (body.fullName !== undefined) {
      fullName = body.fullName;
    }
    let phoneNumber = employee.phoneNumber;
    if (body.phoneNumber !== undefined) {
      phoneNumber = body.phoneNumber;
      await checkUsedValues(tx, { phoneNumber: phoneNumber }, employeeId);
    }

    // Only a Receptionist and a PT have work schedules (UC 2.26, trigger 50034). A role change to another role
    // (Instructor, Branch Manager, Admin) is refused while the employee still has upcoming Scheduled work schedules.
    // The Booked appointments on those schedules are not touched: cancel the schedules first.
    if (roleChanges && role !== 'RECEPTIONIST' && role !== 'PT') {
      const work = await staffRepository.countWorkFrom(tx, employeeId, today());
      if (work.schedules > 0) {
        throw staffError('WORK_SCHEDULES_NOT_CANCELLED');
      }
    }

    // shortcut: a role change keeps the upcoming group sessions of the employee.
    await staffRepository.updateEmployee(tx, employeeId, {
      fullName: fullName,
      phoneNumber: phoneNumber,
      role: role,
      sessionCommission: sessionCommission,
    });
    return staffRepository.findEmployee(tx, employeeId);
  });
}

// GET /employees/{employeeId}/branch-assignments: the branch history, newest first.
async function listBranchAssignments(employeeId) {
  await findEmployeeOr404(null, employeeId);
  return staffRepository.listBranchAssignments(null, employeeId);
}

// ---------- UC 2.25: transfer ----------

// POST /employees/{employeeId}/branch-assignments: from startDate the employee works at another branch (ASG-04).
// In one transaction the procedure cancels the work schedules and Booked appointments from that day (the sessions
// are returned), ends the current assignment and opens the new one.
// The cancelled slots are not sent to the freed-slot job: the PT has no work schedule left in them.
async function transferEmployee(employeeId, body) {
  checkNotPast('startDate', body.startDate);

  return runInTransaction(async function (tx) {
    const employee = await findEmployeeOr404(tx, employeeId);
    if (employee.status === 'LEFT') {
      throw staffError('EMPLOYEE_LEFT');
    }

    // ASG-01: the new assignment starts after the current one, at another branch.
    const current = await staffRepository.findOpenAssignment(tx, employeeId);
    if (!current || current.branch.branchId === body.branchId || body.startDate <= current.startDate) {
      throw staffError('ASSIGNMENT_OVERLAP');
    }

    const branch = await findBranchOr404(tx, body.branchId);
    if (employee.role === 'BRANCH_MANAGER') {
      checkNoOtherManager(branch, employeeId);
    }
    await checkNoGroupSessionsFrom(tx, employeeId, body.startDate);

    const work = await staffRepository.countWorkFrom(tx, employeeId, body.startDate);
    await staffRepository.transferEmployee(tx, employeeId, body.branchId, body.startDate);
    const newAssignment = await staffRepository.findOpenAssignment(tx, employeeId);

    return {
      branchAssignment: newAssignment,
      cancelledSchedules: work.schedules,
      cancelledAppointments: work.appointments,
      returnedSessions: work.appointments, // each cancelled Booked appointment gives its session back (PT-06)
    };
  });
}

// ---------- UC 2.37: terminate ----------

// POST /employees/{employeeId}/terminate: terminationDate is the first day the employee no longer works.
// In one transaction the procedure cancels the work schedules and Booked appointments from that day (the sessions
// are returned), ends the assignment, disables the account and sets the status Left (EMP-03, EMP-04).
// The account is Disabled, so authenticate ends the employee's sessions at the next request (401 SESSION_REVOKED).
async function terminateEmployee(employeeId, terminationDate, admin) {
  // The same rule as locking an account: an Admin cannot lock themself out.
  if (employeeId === admin.personId) {
    throw staffError('CANNOT_DISABLE_OWN_ACCOUNT');
  }
  checkNotPast('terminationDate', terminationDate);

  return runInTransaction(async function (tx) {
    const employee = await findEmployeeOr404(tx, employeeId);
    if (employee.status === 'LEFT') {
      throw staffError('ALREADY_TERMINATED');
    }

    // The open assignment ends on the termination date, so it must have started before that day (ASG-01).
    const assignment = await staffRepository.findOpenAssignment(tx, employeeId);
    if (assignment && terminationDate <= assignment.startDate) {
      throw validation([
        {
          field: 'terminationDate',
          code: 'OUT_OF_RANGE',
          message: msg(
            'Ngày nghỉ việc phải sau ' + assignment.startDate + ', ngày bắt đầu của phân công chi nhánh hiện tại.',
            'The termination date must be after ' + assignment.startDate + ', the start of the current branch assignment.',
          ),
        },
      ]);
    }
    await checkNoGroupSessionsFrom(tx, employeeId, terminationDate);

    const work = await staffRepository.countWorkFrom(tx, employeeId, terminationDate);
    await staffRepository.terminateEmployee(tx, employeeId, terminationDate);

    let endedAssignment = null;
    if (assignment) {
      endedAssignment = { branchAssignmentId: assignment.branchAssignmentId, endDate: terminationDate };
    }
    return {
      employeeId: employeeId,
      status: 'LEFT',
      terminationDate: terminationDate,
      accountStatus: 'DISABLED',
      endedAssignment: endedAssignment,
      cancelledSchedules: work.schedules,
      cancelledAppointments: work.appointments,
      returnedSessions: work.appointments,
    };
  });
}

// ---------- UC 2.27: base salary and session commission ----------

// PATCH /employees/{employeeId}/salary: both values are updated in place, without history (EMP-02).
// The new base salary counts from the next report; a new commission only for sessions completed afterwards,
// because each completed appointment keeps the commission copied at completion (PT-07).
async function updateSalary(employeeId, body) {
  return runInTransaction(async function (tx) {
    const employee = await findEmployeeOr404(tx, employeeId);
    if (employee.status === 'LEFT') {
      throw staffError('EMPLOYEE_LEFT');
    }
    // UC 2.27 alt. flow 2: only a PT has a session commission.
    if (body.sessionCommission !== undefined && employee.role !== 'PT') {
      throw validation([
        { field: 'sessionCommission', code: 'INVALID_VALUE', message: msg('Chỉ PT mới có hoa hồng mỗi buổi.', 'Only a PT has a session commission.') },
      ]);
    }

    let baseSalary = employee.baseSalary;
    if (body.baseSalary !== undefined) {
      baseSalary = body.baseSalary;
    }
    let sessionCommission = employee.sessionCommission;
    if (body.sessionCommission !== undefined) {
      sessionCommission = body.sessionCommission;
    }

    await staffRepository.updateSalary(tx, employeeId, baseSalary, sessionCommission);
    return { employeeId: employeeId, baseSalary: baseSalary, sessionCommission: sessionCommission };
  });
}

// ---------- UC 2.29: monthly salary report ----------

// GET /salary-report?month=yyyy-MM&branchId=: for each employee of the month, the base salary, the PT commission
// at each branch (the sum of the commissions of the sessions completed there) and the gross pay (SAL-04):
//   grossPay = baseSalary + PT commission of the month
// Nothing is stored. An employee without a base salary is marked isSalaryMissing (alt. flow 1); their gross pay
// is then the commission only. With branchId, the report keeps the employees who worked at that branch during
// the month, and still shows their commissions at every branch, so the gross pay stays the employee's total.
async function getSalaryReport(query) {
  const parts = query.month.split('-');
  const employees = await staffRepository.listEmployeesForMonth(null, {
    year: Number(parts[0]),
    month: Number(parts[1]),
    branchId: query.branchId,
  });
  // One entry per PT and branch: { trainer, branch, sessions, total } (booking service, PT-08).
  const commission = await bookingService.getCommission({ month: query.month });

  const report = [];
  for (const employee of employees) {
    const commissionsByBranch = [];
    let ptCommission = 0;
    for (const entry of commission.totalsByBranch) {
      if (entry.trainer.trainerId === employee.employeeId) {
        commissionsByBranch.push({ branch: entry.branch, sessions: entry.sessions, total: entry.total });
        ptCommission = ptCommission + entry.total;
      }
    }

    let baseSalaryForPay = 0;
    if (employee.baseSalary !== null) {
      baseSalaryForPay = employee.baseSalary;
    }

    report.push({
      employee: {
        employeeId: employee.employeeId,
        fullName: employee.fullName,
        role: employee.role,
        status: employee.status,
      },
      baseSalary: employee.baseSalary,
      commissionsByBranch: commissionsByBranch,
      ptCommission: ptCommission,
      grossPay: baseSalaryForPay + ptCommission,
      isSalaryMissing: employee.baseSalary === null,
    });
  }
  return report;
}

// ---------- UC 2.28: PT commissions ----------

// GET /pt-commissions: the commission lines of a month and the totals by branch (booking service, PT-08).
// A PT sees only their own commission (403 for another PT); the Admin any PT or branch.
async function getPtCommissions(query, user) {
  let trainerId = query.trainerId;
  if (user.role === 'PT') {
    if (trainerId !== undefined && trainerId !== user.personId) {
      throw forbidden();
    }
    trainerId = user.personId;
  }
  return bookingService.getCommission({ month: query.month, trainerId: trainerId, branchId: query.branchId });
}

module.exports = {
  getPtCommissions,
  createEmployee,
  listEmployees,
  getEmployee,
  updateEmployee,
  listBranchAssignments,
  transferEmployee,
  terminateEmployee,
  updateSalary,
  getSalaryReport,
};
