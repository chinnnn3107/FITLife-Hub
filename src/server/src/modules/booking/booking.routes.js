'use strict';
/**
 * PT Booking endpoints (API Contract v1.2, Table 17). Separate routers per base path; routes.js mounts them.
 *   /pt-trainers, /pt-appointments, /pt-ratings,
 *   /purchased-packages/{id}/available-slots | reassignment-preview | reassign-trainer
 */
const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { pageQuery } = require('../../shared/pagination');
const { AppointmentStatus } = require('../../shared/enums');
const c = require('./booking.controller');

const posInt = z.coerce.number().int().positive();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use yyyy-MM-dd.');
const appointmentParams = z.object({ appointmentId: posInt });
const packageParams = z.object({ purchasedPackageId: posInt });
const trainerBody = z.object({ trainerId: z.number().int().positive() });

// ---- /pt-trainers ----
const trainers = Router();
trainers.get(
  '/',
  authenticate,
  authorize('RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN'),
  validate({ query: z.object({ branchId: posInt.optional() }) }),
  c.listTrainers,
);

// ---- /purchased-packages/{id}/... (booking actions on a purchased package) ----
const purchasedPackages = Router();
purchasedPackages.get(
  '/:purchasedPackageId/available-slots',
  authenticate,
  authorize('MEMBER'),
  validate({ params: packageParams, query: z.object({ date: isoDate }) }),
  c.availableSlots,
);
purchasedPackages.post(
  '/:purchasedPackageId/reassignment-preview',
  authenticate,
  authorize('BRANCH_MANAGER', 'ADMIN'),
  validate({ params: packageParams, body: trainerBody }),
  c.previewReassignment,
);
purchasedPackages.post(
  '/:purchasedPackageId/reassign-trainer',
  authenticate,
  authorize('BRANCH_MANAGER', 'ADMIN'),
  validate({ params: packageParams, body: trainerBody }),
  c.reassignTrainer,
);

// ---- /pt-appointments ----
const appointments = Router();
appointments.post(
  '/',
  authenticate,
  authorize('MEMBER'),
  validate({
    body: z.object({
      purchasedPackageId: z.number().int().positive(),
      workScheduleId: z.number().int().positive(),
      timeSlotId: z.number().int().positive(),
    }),
  }),
  c.book,
);
appointments.get(
  '/',
  authenticate,
  authorize('MEMBER', 'PT', 'RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN'),
  validate({
    query: pageQuery.extend({
      memberId: posInt.optional(),
      trainerId: posInt.optional(),
      branchId: posInt.optional(),
      purchasedPackageId: posInt.optional(),
      status: z.enum(AppointmentStatus.values).optional(),
      from: isoDate.optional(),
      to: isoDate.optional(),
      sort: z.enum(['date', '-date']).optional(),
    }),
  }),
  c.list,
);
appointments.get(
  '/:appointmentId',
  authenticate,
  authorize('MEMBER', 'PT', 'RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN'),
  validate({ params: appointmentParams }),
  c.get,
);
appointments.post('/:appointmentId/cancel', authenticate, authorize('MEMBER', 'PT'), validate({ params: appointmentParams }), c.cancel);
appointments.post(
  '/:appointmentId/no-show',
  authenticate,
  authorize('RECEPTIONIST'),
  validate({ params: appointmentParams, body: z.object({ absentParty: z.enum(['MEMBER', 'PT']) }) }),
  c.noShow,
);
appointments.post('/:appointmentId/complete', authenticate, authorize('PT'), validate({ params: appointmentParams }), c.complete);
appointments.post(
  '/:appointmentId/rating',
  authenticate,
  authorize('MEMBER'),
  validate({ params: appointmentParams, body: z.object({ rating: z.number().int().min(1).max(5) }) }),
  c.rate,
);

// ---- /pt-ratings ----
const ratings = Router();
ratings.get(
  '/',
  authenticate,
  authorize('PT', 'BRANCH_MANAGER', 'ADMIN'),
  validate({
    query: pageQuery.extend({
      trainerId: posInt.optional(),
      branchId: posInt.optional(),
      from: isoDate.optional(),
      to: isoDate.optional(),
    }),
  }),
  c.listRatings,
);

module.exports = { trainers, purchasedPackages, appointments, ratings };
