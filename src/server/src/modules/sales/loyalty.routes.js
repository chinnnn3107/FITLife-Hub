'use strict';
const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { requireAuth, requireRole, ROLES } = require('../../middleware/auth');
const controller = require('./loyalty.controller');

/**
 * Sales, Inventory & Loyalty - member tiers and the loyalty view of a member
 * (API Contract v1.2, Section 4.9; UC 2.8, UC 2.40). There is no endpoint that changes points:
 * points are added by the invoice transaction (S3-17) and reset by the year-end job (UC 2.41).
 */
const router = Router();
const { MEMBER, RECEPTIONIST, BRANCH_MANAGER, ADMIN } = ROLES;

const id = z.coerce.number().int().positive();
const tierFields = {
  tierName: z.string().trim().min(1).max(50),
  tierRank: z.coerce.number().int().min(1).max(100),
  minYearlyPoints: z.coerce.number().int().min(0).max(1000000),
  discountPercent: z.coerce.number().int().min(0).max(100), // CK_MemberTier_Discount
};
const createBody = z.object(tierFields);
const updateBody = createBody
  .partial()
  .refine((b) => Object.keys(b).length > 0, { message: 'Send at least one field.' });

router.get('/member-tiers', requireAuth, controller.listTiers);
router.post('/member-tiers', requireRole(ADMIN), validate({ body: createBody }), controller.createTier);
router.patch(
  '/member-tiers/:tierId',
  requireRole(ADMIN),
  validate({ params: z.object({ tierId: id }), body: updateBody }),
  controller.updateTier,
);
router.delete(
  '/member-tiers/:tierId',
  requireRole(ADMIN),
  validate({ params: z.object({ tierId: id }) }),
  controller.deleteTier,
);

router.get(
  '/members/:memberId/loyalty',
  requireRole(MEMBER, RECEPTIONIST, BRANCH_MANAGER, ADMIN),
  validate({ params: z.object({ memberId: z.union([z.literal('me'), id]) }) }), // "me" = the member of the token
  controller.getMemberLoyalty,
);

module.exports = router;
