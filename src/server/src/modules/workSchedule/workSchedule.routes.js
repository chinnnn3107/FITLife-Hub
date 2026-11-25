'use strict';
// Work shifts (API Contract v1.2, Table 14; UC 2.24) and work schedules (Table 18; UC 2.16, 2.26).
// Two routers because the paths live under /work-shifts and /work-schedules; routes.js mounts both.
// req.user comes from attachUser in app.js, so requireRole answers 401 without a login.
const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { requireRole } = require('../../middleware/auth');
const { pageQuery } = require('../../shared/pagination');
const { WorkScheduleStatus } = require('../../shared/enums');
const controller = require('./workSchedule.controller');

const id = z.coerce.number().int().positive();
const isoDate = z.iso.date(); // yyyy-MM-dd, and a real day
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use the format HH:mm.');
const shiftName = z.string().trim().min(1).max(50);

// The start time is before the end time (when both are sent).
function startBeforeEnd(body) {
  if (body.startTime !== undefined && body.endTime !== undefined) {
    return body.startTime < body.endTime;
  }
  return true;
}
const startBeforeEndIssue = { message: 'The start time must be before the end time.', path: ['endTime'] };

function hasAtLeastOneField(body) {
  return Object.keys(body).length > 0;
}

// "from" is not after "to" (when both are sent).
function fromNotAfterTo(query) {
  if (query.from !== undefined && query.to !== undefined) {
    return query.from <= query.to;
  }
  return true;
}

const createShiftBody = z
  .object({ shiftName: shiftName, startTime: time, endTime: time })
  .refine(startBeforeEnd, startBeforeEndIssue);

const updateShiftBody = z
  .object({ shiftName: shiftName.optional(), startTime: time.optional(), endTime: time.optional() })
  .refine(hasAtLeastOneField, { message: 'Send at least one field.' })
  .refine(startBeforeEnd, startBeforeEndIssue);

const scheduleListQuery = pageQuery
  .extend({
    employeeId: id.optional(),
    branchId: id.optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    status: z.enum(WorkScheduleStatus.values).optional(),
  })
  .refine(fromNotAfterTo, { message: '"from" must not be after "to".', path: ['to'] });

const createSchedulesBody = z.object({
  employeeId: id,
  workDate: isoDate,
  shiftIds: z.array(id).min(1).max(10),
});

// ---- /work-shifts ----
const shifts = Router();

// Every employee reads the shifts (EMP); only the Admin changes them.
shifts.get('/', requireRole('RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN'), controller.listShifts);
shifts.post('/', requireRole('ADMIN'), validate({ body: createShiftBody }), controller.createShift);
shifts.patch(
  '/:shiftId',
  requireRole('ADMIN'),
  validate({ params: z.object({ shiftId: id }), body: updateShiftBody }),
  controller.updateShift,
);
shifts.delete('/:shiftId', requireRole('ADMIN'), validate({ params: z.object({ shiftId: id }) }), controller.deleteShift);

// ---- /work-schedules ----
const schedules = Router();

// Receptionists and PTs read their own schedules; the Branch Manager the branch (requireRole also lets the Admin in).
schedules.get(
  '/',
  requireRole('RECEPTIONIST', 'PT', 'BRANCH_MANAGER'),
  validate({ query: scheduleListQuery }),
  controller.listSchedules,
);
schedules.post('/', requireRole('BRANCH_MANAGER'), validate({ body: createSchedulesBody }), controller.createSchedules);
schedules.post(
  '/:workScheduleId/cancel',
  requireRole('BRANCH_MANAGER'),
  validate({ params: z.object({ workScheduleId: id }) }),
  controller.cancelSchedule,
);

module.exports = { shifts, schedules };
