'use strict';
/** /packages (API Contract v1.2, Table 14). GET is public; POST and PATCH are Admin only. */
const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authenticate, optionalAuthenticate, authorize } = require('../../middleware/auth');
const { PackageType } = require('../../shared/enums');
const controller = require('./catalogue.controller');

const id = z.object({ packageId: z.coerce.number().int().positive() });
const money = z.number().int().positive();
const boolQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

const router = Router();

router.get(
  '/',
  optionalAuthenticate,
  validate({ query: z.object({ packageType: z.enum(PackageType.values).optional(), includeOffSale: boolQuery.optional() }) }),
  controller.listPackages,
);
router.get('/:packageId', optionalAuthenticate, validate({ params: id }), controller.getPackage);

router.post(
  '/',
  authenticate,
  authorize('ADMIN'),
  validate({
    body: z.object({
      packageName: z.string().trim().min(1).max(100),
      packageType: z.enum(PackageType.values),
      durationDays: z.number().int().positive(),
      totalSessions: z.number().int().positive().nullable().optional(),
      price: money,
      isOnSale: z.boolean().optional(),
    }),
  }),
  controller.createPackage,
);

router.patch(
  '/:packageId',
  authenticate,
  authorize('ADMIN'),
  validate({
    params: id,
    body: z
      .object({
        packageName: z.string().trim().min(1).max(100).optional(),
        price: money.optional(),
        isOnSale: z.boolean().optional(),
        durationDays: z.number().int().positive().optional(),
        totalSessions: z.number().int().positive().nullable().optional(),
      })
      .refine((b) => Object.keys(b).length > 0, { message: 'Send at least one field.' }),
  }),
  controller.updatePackage,
);

module.exports = router;
