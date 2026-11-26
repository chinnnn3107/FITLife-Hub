'use strict';
const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { requireRole, ROLES } = require('../../middleware/auth');
const { Gender } = require('../../shared/enums');
const controller = require('./member.controller');

/**
 * Member profile (API Contract v1.2, Section 4.3; UC 2.5): GET and PATCH /members/{memberId}, `me` allowed.
 * A Member reaches only their own profile; staff (Receptionist, Branch Manager, Admin) reach any member.
 * The member search GET /members (the desk) and the purchased packages live in other modules.
 */
const router = Router();
const { MEMBER, RECEPTIONIST, BRANCH_MANAGER, ADMIN } = ROLES;

const id = z.coerce.number().int().positive();
const memberParams = z.object({ memberId: z.union([z.literal('me'), id]) });

// The same formats as the new member of the checkout (shared/salesSchemas.js).
const today = () => new Date().toISOString().slice(0, 10);
const profileBody = z
  .object({
    phoneNumber: z.string().trim().regex(/^\+?\d{9,15}$/, 'Phone number must have 9-15 digits, with an optional +.'),
    email: z.string().trim().max(100).pipe(z.email()),
    // Staff only: a Member who sends one of them gets 403 from the service.
    fullName: z.string().trim().min(1).max(100),
    nationalId: z.string().trim().regex(/^\d{12}$/, 'National ID (CCCD) must have 12 digits.'),
    gender: z.enum(Gender.values),
    dateOfBirth: z.iso.date().refine((d) => d >= '1900-01-01' && d <= today(), 'Date of birth must be a past date.'),
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, { message: 'Send at least one field.' });

const ALL = requireRole(MEMBER, RECEPTIONIST, BRANCH_MANAGER, ADMIN);

router.get('/:memberId', ALL, validate({ params: memberParams }), controller.getMember);
router.patch('/:memberId', ALL, validate({ params: memberParams, body: profileBody }), controller.updateMember);

module.exports = router;
