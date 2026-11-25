'use strict';
// Exercise library (API Contract v1.2, Table 26; UC 2.52, 2.53). Mounted at /api/v1/exercises in routes.js.
// Only logged-in Members browse it (visitors cannot, EXE-03); only the Admin changes it.
// req.user comes from attachUser in app.js, so requireRole answers 401 without a login.
const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { requireRole } = require('../../middleware/auth');
const { pageQuery } = require('../../shared/pagination');
const { ExerciseCategory, ExerciseLevel } = require('../../shared/enums');
const controller = require('./exercise.controller');

const id = z.coerce.number().int().positive();
const exerciseName = z.string().trim().min(1).max(100);
const category = z.enum(ExerciseCategory.values); // EXE-02
const level = z.enum(ExerciseLevel.values); // EXE-02
const description = z.string().trim().max(1000).nullable().optional(); // optional; null removes it

function hasAtLeastOneField(body) {
  return Object.keys(body).length > 0;
}

const createBody = z.object({
  exerciseName: exerciseName,
  category: category,
  level: level,
  description: description,
});

const updateBody = z
  .object({
    exerciseName: exerciseName.optional(),
    category: category.optional(),
    level: level.optional(),
    description: description,
  })
  .refine(hasAtLeastOneField, { message: 'Send at least one field.' });

const listQuery = pageQuery.extend({
  category: category.optional(),
  level: level.optional(),
  q: z.string().trim().min(3).max(100).optional(), // part of the name, at least 3 characters (API Contract 2.6)
});

const exerciseParams = z.object({ exerciseId: id });

const router = Router();

router.get('/', requireRole('MEMBER', 'ADMIN'), validate({ query: listQuery }), controller.listExercises);
router.get('/:exerciseId', requireRole('MEMBER', 'ADMIN'), validate({ params: exerciseParams }), controller.getExercise);
router.post('/', requireRole('ADMIN'), validate({ body: createBody }), controller.createExercise);
router.patch(
  '/:exerciseId',
  requireRole('ADMIN'),
  validate({ params: exerciseParams, body: updateBody }),
  controller.updateExercise,
);
router.delete('/:exerciseId', requireRole('ADMIN'), validate({ params: exerciseParams }), controller.deleteExercise);

module.exports = router;
