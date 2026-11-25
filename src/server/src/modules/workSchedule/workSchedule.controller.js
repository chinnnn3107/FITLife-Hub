'use strict';
// Express handlers of /work-shifts and /work-schedules: read the request, call the service, send the answer.
const workScheduleService = require('./workSchedule.service');
const { ok, created, noContent } = require('../../shared/response');

// GET /work-shifts. A short list, returned whole without meta.
async function listShifts(req, res) {
  ok(res, await workScheduleService.listShifts());
}

// POST /work-shifts
async function createShift(req, res) {
  const shift = await workScheduleService.createShift(req.body);
  created(res, shift, '/api/v1/work-shifts/' + shift.shiftId);
}

// PATCH /work-shifts/{shiftId}
async function updateShift(req, res) {
  ok(res, await workScheduleService.updateShift(req.params.shiftId, req.body));
}

// DELETE /work-shifts/{shiftId}
async function deleteShift(req, res) {
  await workScheduleService.deleteShift(req.params.shiftId);
  noContent(res);
}

// GET /work-schedules
async function listSchedules(req, res) {
  const page = await workScheduleService.listSchedules(req.validatedQuery, req.user);
  ok(res, page.data, page.meta);
}

// POST /work-schedules
async function createSchedules(req, res) {
  const list = await workScheduleService.createSchedules(req.body, req.user);
  req.log.info({ employeeId: req.body.employeeId, workDate: req.body.workDate, by: req.user.accountId }, 'Work schedules created');
  created(res, list);
}

// POST /work-schedules/{workScheduleId}/cancel
async function cancelSchedule(req, res) {
  const result = await workScheduleService.cancelSchedule(req.params.workScheduleId, req.user);
  req.log.info({ workScheduleId: result.workScheduleId, by: req.user.accountId }, 'Work schedule cancelled');
  ok(res, result);
}

module.exports = { listShifts, createShift, updateShift, deleteShift, listSchedules, createSchedules, cancelSchedule };
