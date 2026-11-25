'use strict';
// Exercise library (UC 2.52, 2.53; EXE-01 to EXE-03).
// The Admin adds, changes and removes exercises (name, category, level, optional description); logged-in Members
// browse them. Exercises are reference data with no link to appointments or plans, so removing one is safe.
// Each change is one SQL statement, so no transaction is needed.
const { offsetOf, buildMeta } = require('../../shared/pagination');
const { AppError, msg, notFound } = require('../../shared/errors');
const { ExerciseCategory, ExerciseLevel } = require('../../shared/enums');
const exerciseRepository = require('./exercise.repository');

// EXE-01: the name of an exercise is unique.
function nameUsed() {
  return new AppError(409, 'DUPLICATE_VALUE', msg('Tên bài tập đã tồn tại.', 'The exercise name is already used.'), [
    { field: 'exerciseName', code: 'DUPLICATE_VALUE' },
  ]);
}

async function findExerciseOr404(exerciseId) {
  const exercise = await exerciseRepository.findExercise(null, exerciseId);
  if (!exercise) {
    throw notFound('exercise');
  }
  return exercise;
}

// GET /exercises: filter by category or level, search by name (UC 2.53). An empty list means "No exercises found".
async function listExercises(query) {
  const filters = {
    category: ExerciseCategory.toDb(query.category),
    level: ExerciseLevel.toDb(query.level),
    q: query.q,
  };
  const page = await exerciseRepository.listExercises(null, filters, offsetOf(query));
  return { data: page.items, meta: buildMeta(query, page.totalItems) };
}

// GET /exercises/{exerciseId}
async function getExercise(exerciseId) {
  return findExerciseOr404(exerciseId);
}

// POST /exercises
async function createExercise(body) {
  const used = await exerciseRepository.isNameUsed(null, body.exerciseName, null);
  if (used) {
    throw nameUsed();
  }
  const exerciseId = await exerciseRepository.insertExercise(null, body);
  return exerciseRepository.findExercise(null, exerciseId);
}

// PATCH /exercises/{exerciseId}. description: null removes it.
async function updateExercise(exerciseId, body) {
  const exercise = await findExerciseOr404(exerciseId);

  const changed = {
    exerciseName: exercise.exerciseName,
    category: exercise.category,
    level: exercise.level,
    description: exercise.description,
  };
  if (body.exerciseName !== undefined) {
    changed.exerciseName = body.exerciseName;
    const used = await exerciseRepository.isNameUsed(null, body.exerciseName, exerciseId);
    if (used) {
      throw nameUsed();
    }
  }
  if (body.category !== undefined) {
    changed.category = body.category;
  }
  if (body.level !== undefined) {
    changed.level = body.level;
  }
  if (body.description !== undefined) {
    changed.description = body.description;
  }

  await exerciseRepository.updateExercise(null, exerciseId, changed);
  return exerciseRepository.findExercise(null, exerciseId);
}

// DELETE /exercises/{exerciseId}
async function deleteExercise(exerciseId) {
  await findExerciseOr404(exerciseId);
  await exerciseRepository.deleteExercise(null, exerciseId);
}

module.exports = { listExercises, getExercise, createExercise, updateExercise, deleteExercise };
