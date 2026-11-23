'use strict';
// PT booking endpoints (API Contract v1.2, Table 17) and the time slot list (Table 14).
// One router per base path; routes.js mounts them:
//   /pt-trainers, /time-slots, /pt-appointments, /pt-ratings, /pt-booking-requests,
//   /purchased-packages/{id}/available-slots | training-plan | training-plan/file
const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { pageQuery } = require('../../shared/pagination');
const { AppointmentStatus, BookingRequestStatus } = require('../../shared/enums');
const controller = require('./booking.controller');
const trainingPlans = require('./trainingPlans');

const id = z.coerce.number().int().positive();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use yyyy-MM-dd.');
const appointmentParams = z.object({ appointmentId: id });
const packageParams = z.object({ purchasedPackageId: id });
const requestParams = z.object({ requestId: id });

const ALL_STAFF_AND_MEMBERS = ['MEMBER', 'PT', 'RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN'];

// ---- /pt-trainers ----
const trainers = Router();
trainers.get('/', authenticate, authorize('MEMBER', 'RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN'), validate({ query: z.object({ branchId: id.optional() }) }), controller.listTrainers);

// ---- /time-slots ----
const timeSlots = Router();
timeSlots.get('/', authenticate, controller.listTimeSlots);

// ---- /purchased-packages/{id}/... ----
const purchasedPackages = Router();
purchasedPackages.get(
  '/:purchasedPackageId/available-slots',
  authenticate,
  authorize('MEMBER'),
  validate({ params: packageParams, query: z.object({ date: isoDate, branchId: id.optional(), trainerId: id.optional() }) }),
  controller.availableSlots,
);
// The training plan and session notes: the member, a PT of the package and the Admin. Not the Branch Manager.
purchasedPackages.get('/:purchasedPackageId/training-plan', authenticate, authorize('MEMBER', 'PT', 'ADMIN'), validate({ params: packageParams }), controller.getTrainingPlan);
purchasedPackages.get('/:purchasedPackageId/training-plan/file', authenticate, authorize('MEMBER', 'PT', 'ADMIN'), validate({ params: packageParams }), controller.downloadTrainingPlan);
purchasedPackages.put('/:purchasedPackageId/training-plan', authenticate, authorize('PT'), validate({ params: packageParams }), trainingPlans.receive, controller.uploadTrainingPlan);

// ---- /pt-appointments ----
const appointments = Router();
appointments.post(
  '/',
  authenticate,
  authorize('MEMBER'),
  validate({ body: z.object({ purchasedPackageId: id, workScheduleId: id, timeSlotId: id }) }),
  controller.book,
);
appointments.get(
  '/',
  authenticate,
  authorize(...ALL_STAFF_AND_MEMBERS),
  validate({
    query: pageQuery.extend({
      memberId: id.optional(),
      trainerId: id.optional(),
      branchId: id.optional(),
      purchasedPackageId: id.optional(),
      status: z.enum(AppointmentStatus.values).optional(),
      from: isoDate.optional(),
      to: isoDate.optional(),
      sort: z.enum(['date', '-date']).optional(),
    }),
  }),
  controller.list,
);
appointments.get('/:appointmentId', authenticate, authorize(...ALL_STAFF_AND_MEMBERS), validate({ params: appointmentParams }), controller.get);
appointments.post('/:appointmentId/cancel', authenticate, authorize('MEMBER', 'PT'), validate({ params: appointmentParams }), controller.cancel);
appointments.post(
  '/:appointmentId/absence',
  authenticate,
  authorize('RECEPTIONIST'),
  validate({ params: appointmentParams, body: z.object({ absentParty: z.enum(['MEMBER', 'PT']) }) }),
  controller.recordAbsence,
);
appointments.post(
  '/:appointmentId/complete',
  authenticate,
  authorize('PT'),
  validate({ params: appointmentParams, body: z.object({ note: z.string().trim().max(1000).optional() }) }),
  controller.complete,
);
appointments.post(
  '/:appointmentId/rating',
  authenticate,
  authorize('MEMBER'),
  validate({ params: appointmentParams, body: z.object({ rating: z.number().int().min(1).max(5) }) }),
  controller.rate,
);

// ---- /pt-ratings ----
const ratings = Router();
ratings.get(
  '/',
  authenticate,
  authorize('PT', 'BRANCH_MANAGER', 'ADMIN'),
  validate({ query: pageQuery.extend({ trainerId: id.optional(), branchId: id.optional(), from: isoDate.optional(), to: isoDate.optional() }) }),
  controller.listRatings,
);

// ---- /pt-booking-requests ----
const requests = Router();
requests.post(
  '/',
  authenticate,
  authorize('MEMBER'),
  validate({ body: z.object({ purchasedPackageId: id, requestedDate: isoDate, timeSlotId: id, branchId: id.optional() }) }),
  controller.createRequest,
);
requests.get(
  '/',
  authenticate,
  authorize('MEMBER', 'BRANCH_MANAGER', 'ADMIN'),
  validate({
    query: pageQuery.extend({
      purchasedPackageId: id.optional(),
      branchId: id.optional(),
      date: isoDate.optional(),
      from: isoDate.optional(),
      to: isoDate.optional(),
      status: z.enum(BookingRequestStatus.values).optional(),
    }),
  }),
  controller.listRequests,
);
requests.post('/:requestId/close', authenticate, authorize('MEMBER', 'BRANCH_MANAGER', 'ADMIN'), validate({ params: requestParams }), controller.closeRequest);

module.exports = { trainers, timeSlots, purchasedPackages, appointments, ratings, requests };
