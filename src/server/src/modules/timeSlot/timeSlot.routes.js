'use strict';
const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { requireRole, ROLES } = require('../../middleware/auth');
const controller = require('./timeSlot.controller');

/**
 * Time slots: create, change and delete (API Contract v1.2, Section 4.2; UC 2.24). Admin only (ADM).
 * Mounted at /time-slots in routes.js BEFORE the booking router. It has no GET handler, so GET /time-slots
 * (any logged-in user, with isUsed) still falls through to the booking module.
 */
const router = Router();

const id = z.coerce.number().int().positive();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use the format HH:mm.');

const createBody = z.object({ startTime: time, endTime: time });
const updateBody = createBody.partial().refine((b) => Object.keys(b).length > 0, { message: 'Send at least one field.' });
const params = z.object({ timeSlotId: id });

const ADMIN = requireRole(ROLES.ADMIN);

router.post('/', ADMIN, validate({ body: createBody }), controller.createTimeSlot);
router.patch('/:timeSlotId', ADMIN, validate({ params, body: updateBody }), controller.updateTimeSlot);
router.delete('/:timeSlotId', ADMIN, validate({ params }), controller.deleteTimeSlot);

module.exports = router;
