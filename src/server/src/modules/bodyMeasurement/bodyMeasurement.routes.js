'use strict';
const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { requireRole, ROLES } = require('../../middleware/auth');
const controller = require('./bodyMeasurement.controller');

/**
 * Body measurements of a member (API Contract v1.2, Section 4.14; UC 2.50, 2.51; BOD-01 to BOD-05).
 *   GET   /members/{memberId}/body-measurements                 MEM (me, own), REC, PT (members with an appointment)
 *   POST  /members/{memberId}/body-measurements                 REC: the measurement of today
 *   PATCH /members/{memberId}/body-measurements/{measureDate}   REC: correct the values, never the date or the member
 * Only a Receptionist records a measurement. Mounted at /members, next to the profile router.
 */
const router = Router();
const { MEMBER, RECEPTIONIST, PT } = ROLES;

const id = z.coerce.number().int().positive();
const isoDate = z.iso.date();
const readParams = z.object({ memberId: z.union([z.literal('me'), id]) });
const writeParams = z.object({ memberId: id });
const dateParams = z.object({ memberId: id, measureDate: isoDate });

// Each value alone; DECIMAL(5,2) holds up to 999.99. The muscle mass below the weight is checked by the service.
const size = z.number().positive().max(999.99);
const values = {
  weight: size,
  height: size,
  waistSize: size.nullable(),
  bodyFatPercent: z.number().min(0).max(100).nullable(),
  muscleMass: size.nullable(),
};

const recordBody = z.object({ ...values, waistSize: values.waistSize.optional(), bodyFatPercent: values.bodyFatPercent.optional(), muscleMass: values.muscleMass.optional() });
// A correction sends only values. strict(): a body that names the date or the member is refused with 422, so a
// measurement can never be moved to another date or member (BOD-05).
const correctBody = z
  .strictObject(Object.fromEntries(Object.entries(values).map(([key, schema]) => [key, schema.optional()])))
  .refine((b) => Object.keys(b).length > 0, { message: 'Send at least one value.' });

const periodQuery = z
  .object({ from: isoDate.optional(), to: isoDate.optional() })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: 'from must not be after to.', path: ['to'] });

const REC = requireRole(RECEPTIONIST);

router.get('/:memberId/body-measurements', requireRole(MEMBER, RECEPTIONIST, PT), validate({ params: readParams, query: periodQuery }), controller.listMeasurements);
router.post('/:memberId/body-measurements', REC, validate({ params: writeParams, body: recordBody }), controller.recordToday);
router.patch('/:memberId/body-measurements/:measureDate', REC, validate({ params: dateParams, body: correctBody }), controller.correct);

module.exports = router;
