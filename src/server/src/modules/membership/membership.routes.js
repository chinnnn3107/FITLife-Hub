'use strict';
/**
 * Purchased packages (API Contract v1.2, Table 15). Two routers because the paths live under
 * /members and /purchased-packages; routes.js mounts both. Member profile endpoints (UC 2.5) are not part of S3-16.
 */
const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { pageQuery } = require('../../shared/pagination');
const { PackageType, PackageState } = require('../../shared/enums');
const controller = require('./membership.controller');

const filters = pageQuery.extend({
  state: z.enum(PackageState.values).optional(),
  packageType: z.enum(PackageType.values).optional(),
});

// ---- /members/{memberId}/purchased-packages ----
const members = Router();
members.get(
  '/:memberId/purchased-packages',
  authenticate,
  authorize('MEMBER', 'RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN'),
  validate({ params: z.object({ memberId: z.union([z.literal('me'), z.coerce.number().int().positive()]) }), query: filters }),
  controller.listMemberPackages,
);

// ---- /purchased-packages ----
const purchasedPackages = Router();
purchasedPackages.get(
  '/',
  authenticate,
  authorize('BRANCH_MANAGER', 'ADMIN'),
  validate({
    query: filters.extend({
      trainerId: z.coerce.number().int().positive().optional(),
      branchId: z.coerce.number().int().positive().optional(),
    }),
  }),
  controller.listPurchasedPackages,
);
purchasedPackages.get(
  '/:purchasedPackageId',
  authenticate,
  authorize('MEMBER', 'PT', 'RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN'),
  validate({ params: z.object({ purchasedPackageId: z.coerce.number().int().positive() }) }),
  controller.getPurchasedPackage,
);

module.exports = { members, purchasedPackages };
