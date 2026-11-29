'use strict';
const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { requireRole, ROLES } = require('../../middleware/auth');
const { pageQuery } = require('../../shared/pagination');
const controller = require('./check-in.controller');

/**
 * Membership & Check-in - check-in, check-out and live occupancy
 * (API Contract v1.2, Section 4.4 and 5.4; UC 2.20, UC 2.22).
 * UC 2.21 (automatic check-out) has no endpoint: the Scheduler runs it (jobs/auto-check-out.job.js).
 */
const router = Router();
const { MEMBER, RECEPTIONIST, BRANCH_MANAGER, ADMIN } = ROLES;

const id = z.coerce.number().int().positive();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.');
const phone = z
  .string()
  .trim()
  .regex(/^[0-9]{9,15}$/, 'Phone number must have 9-15 digits.');

const eligibilityQuery = z
  .object({ memberId: id.optional(), phone: phone.optional() })
  .refine((q) => q.memberId != null || q.phone != null, {
    message: 'Send memberId (QR code) or phone.',
    path: ['memberId'],
  });

const listQuery = pageQuery
  .extend({
    memberId: id.optional(),
    branchId: id.optional(),
    timeSlotId: id.optional(),
    date: date.optional(),
    from: date.optional(),
    to: date.optional(),
    status: z.enum(['IN_GYM', 'CHECKED_OUT']).optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: '"from" must not be after "to".', path: ['to'] });

router.get(
  '/check-ins/eligibility',
  requireRole(RECEPTIONIST),
  validate({ query: eligibilityQuery }),
  controller.getEligibility,
);
router.post(
  '/check-ins',
  requireRole(RECEPTIONIST),
  validate({ body: z.object({ memberId: id }) }),
  controller.checkIn,
);
router.post(
  '/check-ins/check-out',
  requireRole(RECEPTIONIST, MEMBER),
  validate({ body: z.object({ memberId: id.optional() }) }),
  controller.checkOut,
);
router.get(
  '/check-ins',
  requireRole(RECEPTIONIST, BRANCH_MANAGER, ADMIN),
  validate({ query: listQuery }),
  controller.listCheckIns,
);

router.get('/branches/:branchId/occupancy', validate({ params: z.object({ branchId: id }) }), controller.getOccupancy);

module.exports = router;
