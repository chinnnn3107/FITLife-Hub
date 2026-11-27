'use strict';
// Express handlers of /employees: read the request, call the service, send the answer.
const staffService = require('./staff.service');
const { ok, created } = require('../../shared/response');

// POST /employees
async function createEmployee(req, res) {
  const employee = await staffService.createEmployee(req.body);
  req.log.info({ employeeId: employee.employeeId, role: employee.role, by: req.user.accountId }, 'Employee created');
  created(res, employee, '/api/v1/employees/' + employee.employeeId);
}

// GET /employees
async function listEmployees(req, res) {
  const page = await staffService.listEmployees(req.validatedQuery, req.user);
  ok(res, page.data, page.meta);
}

// GET /employees/{employeeId or me}
async function getEmployee(req, res) {
  const employee = await staffService.getEmployee(req.params.employeeId, req.user);
  ok(res, employee);
}

// PATCH /employees/{employeeId}
async function updateEmployee(req, res) {
  const employee = await staffService.updateEmployee(req.params.employeeId, req.body, req.user);
  req.log.info({ employeeId: employee.employeeId, by: req.user.accountId }, 'Employee updated');
  ok(res, employee);
}

// GET /employees/{employeeId}/branch-assignments
async function listBranchAssignments(req, res) {
  const assignments = await staffService.listBranchAssignments(req.params.employeeId);
  ok(res, assignments);
}

// POST /employees/{employeeId}/branch-assignments
async function transferEmployee(req, res) {
  const result = await staffService.transferEmployee(req.params.employeeId, req.body);
  req.log.info({ employeeId: req.params.employeeId, branchId: req.body.branchId, by: req.user.accountId }, 'Employee transferred');
  created(res, result);
}

// POST /employees/{employeeId}/terminate
async function terminateEmployee(req, res) {
  const result = await staffService.terminateEmployee(req.params.employeeId, req.body.terminationDate, req.user);
  req.log.info({ employeeId: result.employeeId, by: req.user.accountId }, 'Employee terminated');
  ok(res, result);
}

// PATCH /employees/{employeeId}/salary
async function updateSalary(req, res) {
  const result = await staffService.updateSalary(req.params.employeeId, req.body);
  req.log.info({ employeeId: result.employeeId, by: req.user.accountId }, 'Salary changed');
  ok(res, result);
}

// GET /salary-report?month=yyyy-MM&branchId=
async function getSalaryReport(req, res) {
  ok(res, await staffService.getSalaryReport(req.validatedQuery));
}

// GET /pt-commissions?month=yyyy-MM&trainerId=&branchId=
async function getPtCommissions(req, res) {
  ok(res, await staffService.getPtCommissions(req.validatedQuery, req.user));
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
