'use strict';
const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { requireRole, ROLES } = require('../../middleware/rbac');
const controller = require('./branch.controller');

/**
 * Branch & Catalogue - branches and amenities (API Contract v1.2, Section 4.2; UC 2.6, UC 2.23).
 * Reading is public (PUB); every change is Admin only (ADM).
 * The live occupancy endpoint GET /branches/{id}/occupancy is in membership/check-in.routes.js.
 */
const router = Router();

const id = z.coerce.number().int().positive();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use the format HH:mm.');
const phone = z
  .string()
  .trim()
  .regex(/^[0-9 +().-]{8,15}$/, 'Phone number must have 8-15 digits or the characters + ( ) . - and spaces.');
const amenityIds = z.array(id).max(50);

const branchFields = {
  branchName: z.string().trim().min(1).max(100),
  phoneNumber: phone,
  address: z.string().trim().min(1).max(255),
  openTime: time,
  closeTime: time,
  maxCapacity: z.coerce.number().int().min(1).max(100000), // BRA-02: above 0
};

const openBeforeClose = (b) => !b.openTime || !b.closeTime || b.openTime < b.closeTime;
const openBeforeCloseIssue = { message: 'Opening time must be before closing time (BRA-02).', path: ['closeTime'] };

const createBranchBody = z
  .object({ ...branchFields, amenityIds: amenityIds.default([]) })
  .refine(openBeforeClose, openBeforeCloseIssue);

const updateBranchBody = z
  .object({
    ...Object.fromEntries(Object.entries(branchFields).map(([k, v]) => [k, v.optional()])),
    amenityIds: amenityIds.optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'Send at least one field.' })
  .refine(openBeforeClose, openBeforeCloseIssue);

const amenityBody = z.object({
  amenityName: z.string().trim().min(1).max(100),
  description: z.string().trim().max(255).nullable().optional(),
});

const ADMIN = requireRole(ROLES.ADMIN);

router.get('/branches', controller.listBranches);
router.get('/branches/:branchId', validate({ params: z.object({ branchId: id }) }), controller.getBranch);
router.post('/branches', ADMIN, validate({ body: createBranchBody }), controller.createBranch);
router.patch(
  '/branches/:branchId',
  ADMIN,
  validate({ params: z.object({ branchId: id }), body: updateBranchBody }),
  controller.updateBranch,
);
router.put(
  '/branches/:branchId/amenities',
  ADMIN,
  validate({ params: z.object({ branchId: id }), body: z.object({ amenityIds }) }),
  controller.setBranchAmenities,
);

router.get('/amenities', controller.listAmenities);
router.post('/amenities', ADMIN, validate({ body: amenityBody }), controller.createAmenity);
router.patch(
  '/amenities/:amenityId',
  ADMIN,
  validate({
    params: z.object({ amenityId: id }),
    body: amenityBody.partial().refine((b) => Object.keys(b).length > 0, { message: 'Send at least one field.' }),
  }),
  controller.updateAmenity,
);

module.exports = router;
