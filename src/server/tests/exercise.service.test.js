'use strict';
// Exercise library (UC 2.52, 2.53; EXE-01 to EXE-03).
// No database is needed: the exercise repository is replaced by fake functions (see beforeEach).
const { assert, rejectsWith, useFakes, restoreFakes } = require('./helpers');
const { describe, it, beforeEach } = require('node:test');
const exerciseService = require('../src/modules/exercise/exercise.service');
const exerciseRepository = require('../src/modules/exercise/exercise.repository');

describe('Exercise library (UC 2.52, 2.53)', () => {
  // ---- Test data ----
  // Exercises as the repository returns them (API values). They are created again before every test.
  let squat;
  let downwardDog;
  let allExercises;

  // What the fakes received.
  let listFilters;
  let insertedExercise;
  let updatedExercise;
  let deletedExerciseId;

  async function fakeFindExercise(executor, exerciseId) {
    for (const exercise of allExercises) {
      if (exercise.exerciseId === exerciseId) {
        return exercise;
      }
    }
    return null;
  }

  // A name is used when another exercise has it.
  async function fakeIsNameUsed(executor, exerciseName, excludeExerciseId) {
    for (const exercise of allExercises) {
      if (exercise.exerciseName === exerciseName && exercise.exerciseId !== excludeExerciseId) {
        return true;
      }
    }
    return false;
  }

  async function fakeListExercises(executor, filters) {
    listFilters = filters;
    return { items: allExercises, totalItems: allExercises.length };
  }

  async function fakeInsertExercise(executor, exercise) {
    insertedExercise = exercise;
    allExercises.push({
      exerciseId: 7,
      exerciseName: exercise.exerciseName,
      category: exercise.category,
      level: exercise.level,
      description: exercise.description,
    });
    return 7;
  }

  async function fakeUpdateExercise(executor, exerciseId, exercise) {
    updatedExercise = exercise;
  }

  async function fakeDeleteExercise(executor, exerciseId) {
    deletedExerciseId = exerciseId;
  }

  // Runs before every test, so each test starts clean.
  beforeEach(() => {
    squat = { exerciseId: 1, exerciseName: 'Barbell Back Squat', category: 'GYM', level: 'INTERMEDIATE', description: 'Bar on upper back.' };
    downwardDog = { exerciseId: 4, exerciseName: 'Downward Dog', category: 'YOGA', level: 'BEGINNER', description: null };
    allExercises = [squat, downwardDog];

    listFilters = undefined;
    insertedExercise = undefined;
    updatedExercise = undefined;
    deletedExerciseId = undefined;

    restoreFakes();
    useFakes(exerciseRepository, {
      findExercise: fakeFindExercise,
      isNameUsed: fakeIsNameUsed,
      listExercises: fakeListExercises,
      insertExercise: fakeInsertExercise,
      updateExercise: fakeUpdateExercise,
      deleteExercise: fakeDeleteExercise,
    });
  });

  // ---- UC 2.52: manage the library ----

  it('TC-EXE-01 the Admin adds an exercise', async () => {
    const body = { exerciseName: 'Plank', category: 'GYM', level: 'BEGINNER', description: 'Hold a straight line.' };

    const exercise = await exerciseService.createExercise(body);

    assert.equal(insertedExercise, body);
    assert.equal(exercise.exerciseId, 7);
    assert.equal(exercise.exerciseName, 'Plank');
  });

  it('TC-EXE-02 a name that is already used is refused (409 DUPLICATE_VALUE, EXE-01)', async () => {
    let error = null;
    try {
      await exerciseService.createExercise({ exerciseName: 'Downward Dog', category: 'YOGA', level: 'BEGINNER' });
    } catch (err) {
      error = err;
    }

    assert.equal(error.status, 409);
    assert.equal(error.code, 'DUPLICATE_VALUE');
    assert.equal(error.details[0].field, 'exerciseName');
    assert.equal(insertedExercise, undefined);
  });

  it('TC-EXE-03 changing only the level keeps the other fields', async () => {
    await exerciseService.updateExercise(1, { level: 'ADVANCED' });

    assert.deepEqual(updatedExercise, {
      exerciseName: 'Barbell Back Squat',
      category: 'GYM',
      level: 'ADVANCED',
      description: 'Bar on upper back.',
    });
  });

  it('TC-EXE-04 renaming an exercise to the name of another one is refused (409)', async () => {
    const promise = exerciseService.updateExercise(1, { exerciseName: 'Downward Dog' });

    await rejectsWith(promise, 409, 'DUPLICATE_VALUE');
    assert.equal(updatedExercise, undefined);
  });

  it('TC-EXE-05 an exercise may keep its own name', async () => {
    await exerciseService.updateExercise(1, { exerciseName: 'Barbell Back Squat', category: 'GYM' });

    assert.equal(updatedExercise.exerciseName, 'Barbell Back Squat');
  });

  it('TC-EXE-06 description null removes the description', async () => {
    await exerciseService.updateExercise(1, { description: null });

    assert.equal(updatedExercise.description, null);
  });

  it('TC-EXE-07 the Admin removes an exercise', async () => {
    await exerciseService.deleteExercise(4);

    assert.equal(deletedExerciseId, 4);
  });

  it('TC-EXE-08 an unknown exercise is 404', async () => {
    const promise = exerciseService.deleteExercise(99);

    await rejectsWith(promise, 404, 'NOT_FOUND');
    assert.equal(deletedExerciseId, undefined);
  });

  // ---- UC 2.53: browse the library ----

  it('TC-EXE-09 the list filters by category and level and searches by name (database values)', async () => {
    const page = await exerciseService.listExercises({ page: 1, pageSize: 20, category: 'YOGA', level: 'BEGINNER', q: 'dog' });

    assert.deepEqual(listFilters, { category: 'Yoga', level: 'Beginner', q: 'dog' });
    assert.equal(page.meta.totalItems, 2);
  });

  it('TC-EXE-10 a member opens one exercise and reads its description', async () => {
    const exercise = await exerciseService.getExercise(1);

    assert.equal(exercise.description, 'Bar on upper back.');
  });
});
