'use strict';
// Staff & Payroll: employees, branch assignments, termination, salary and the monthly salary report
// (API Contract v1.2, Table 19; UC 2.1, 2.25, 2.27, 2.29, 2.37).
// Two routers because the paths live under /employees and /salary-report; routes.js mounts both.
// req.user comes from attachUser in app.js, so requireRole answers 401 without a login.
const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { requireRole } = require('../../middleware/auth');
const { pageQuery } = require('../../shared/pagination');
const { EmployeeStatus } = require('../../shared/enums');
const { email } = require('../identity/identity.schemas');
const controller = require('./staff.controller');

// The roles an employee can have (MEMBER is not an employee role).
const EMPLOYEE_ROLES = ['RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN'];

const id = z.coerce.number().int().positive();
const isoDate = z.iso.date(); // yyyy-MM-dd, and a real day (not 2026-02-31)
// Digits only: EMPLOYEE.PhoneNumber holds at most 15 characters.
const phone = z.string().trim().regex(/^[0-9]{9,15}$/, 'Phone number must have 9-15 digits.');
const fullName = z.string().trim().min(1).max(100);
const money = z.number().int(); // whole VND

const employeeParams = z.object({ employeeId: id });

// EMP-02: a PT needs a session commission (0 or more).
// The database refuses a PT without one (CK_Employee_Commission).
function ptHasCommission(body) {
  if (body.role === 'PT') {
    return body.sessionCommission !== undefined;
  }
  return true;
}

// EMP-02: other roles have no session commission.
function onlyPtHasCommission(body) {
  if (body.role !== 'PT') {
    return body.sessionCommission === undefined;
  }
  return true;
}

// POST /employees
const createEmployeeBody = z
  .object({
    fullName: fullName,
    phoneNumber: phone,
    email: email,
    role: z.enum(EMPLOYEE_ROLES),
    hireDate: isoDate,
    branchId: id,
    baseSalary: money.positive().optional(),
    sessionCommission: money.min(0).optional(),
  })
  .refine(ptHasCommission, {
    message: 'A PT needs a session commission (0 or more).',
    path: ['sessionCommission'],
  })
  .refine(onlyPtHasCommission, {
    message: 'Only a PT has a session commission.',
    path: ['sessionCommission'],
  });

// PATCH /employees/{id}: sessionCommission is accepted only together with role PT
// (the service asks for it when the employee becomes a PT).
function commissionOnlyWithRolePt(body) {
  if (body.sessionCommission !== undefined) {
    return body.role === 'PT';
  }
  return true;
}

const updateEmployeeBody = z
  .object({
    fullName: fullName.optional(),
    phoneNumber: phone.optional(),
    role: z.enum(EMPLOYEE_ROLES).optional(),
    sessionCommission: money.min(0).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'Send at least one field.' })
  .refine(commissionOnlyWithRolePt, {
    message: 'Send sessionCommission only with role PT.',
    path: ['sessionCommission'],
  });

// PATCH /employees/{id}/salary (UC 2.27). The service refuses a session commission for an employee who is not a PT.
const salaryBody = z
  .object({
    baseSalary: money.positive().optional(), // EMP-02: above 0
    sessionCommission: money.min(0).optional(), // EMP-02: 0 or more
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'Send at least one field.' });

// GET /salary-report?month=yyyy-MM&branchId= (UC 2.29)
const salaryReportQuery = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use the format yyyy-MM.'),
  branchId: id.optional(),
});

// GET /employees
const listQuery = pageQuery.extend({
  branchId: id.optional(),
  role: z.enum(EMPLOYEE_ROLES).optional(),
  status: z.enum(EmployeeStatus.values).optional(),
  isSalaryMissing: z.enum(['true', 'false']).optional(),
  q: z.string().trim().min(3).max(100).optional(), // name or phone, at least 3 characters (API Contract 2.6)
});

const router = Router();

router.post('/', requireRole('ADMIN'), validate({ body: createEmployeeBody }), controller.createEmployee);

// The Branch Manager sees the employees of their branch (requireRole also lets the Admin in).
router.get('/', requireRole('BRANCH_MANAGER'), validate({ query: listQuery }), controller.listEmployees);

// Every employee may read their own profile with "me"; the service limits the others (404).
router.get(
  '/:employeeId',
  requireRole('RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN'),
  validate({ params: z.object({ employeeId: z.union([z.literal('me'), id]) }) }),
  controller.getEmployee,
);

router.patch(
  '/:employeeId',
  requireRole('ADMIN'),
  validate({ params: employeeParams, body: updateEmployeeBody }),
  controller.updateEmployee,
);

router.get(
  '/:employeeId/branch-assignments',
  requireRole('ADMIN'),
  validate({ params: employeeParams }),
  controller.listBranchAssignments,
);

// Transfer to another branch (UC 2.25, ASG-04).
router.post(
  '/:employeeId/branch-assignments',
  requireRole('ADMIN'),
  validate({ params: employeeParams, body: z.object({ branchId: id, startDate: isoDate }) }),
  controller.transferEmployee,
);

// Terminate the employment (UC 2.37, EMP-04).
router.post(
  '/:employeeId/terminate',
  requireRole('ADMIN'),
  validate({ params: employeeParams, body: z.object({ terminationDate: isoDate }) }),
  controller.terminateEmployee,
);

// Base salary and, for a PT, the session commission (UC 2.27, EMP-02).
router.patch(
  '/:employeeId/salary',
  requireRole('ADMIN'),
  validate({ params: employeeParams, body: salaryBody }),
  controller.updateSalary,
);

// ---- /salary-report (UC 2.29): the Admin only ----
const salaryReport = Router();
salaryReport.get('/', requireRole('ADMIN'), validate({ query: salaryReportQuery }), controller.getSalaryReport);

// ---- /pt-commissions (UC 2.28): a PT reads their own, the Admin any PT or branch ----
const ptCommissionsQuery = salaryReportQuery.extend({ trainerId: id.optional() });
const ptCommissions = Router();
ptCommissions.get('/', requireRole('PT', 'ADMIN'), validate({ query: ptCommissionsQuery }), controller.getPtCommissions);

module.exports = { employees: router, salaryReport: salaryReport, ptCommissions: ptCommissions };
