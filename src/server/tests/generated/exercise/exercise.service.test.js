'use strict';
const { describe, it, afterEach } = require('node:test');
const { assert, rejectsWith, useFakes, restoreFakes } = require('../../helpers');

// Extra safety: query() is destructured by the repository when it loads, so replace it before anything
// of src/ that uses it is required. The tests fake every repository function they call, so this must never run.
const unitOfWork = require('../../../src/db/unitOfWork');
unitOfWork.query = async () => {
  throw new Error('A real database query was attempted in a unit test');
};

const exerciseRepository = require('../../../src/modules/exercise/exercise.repository');
const exerciseService = require('../../../src/modules/exercise/exercise.service');

const SQUAT = {
  exerciseId: 7,
  exerciseName: 'Back Squat',
  category: 'GYM',
  level: 'INTERMEDIATE',
  description: 'Barbell on the upper back.',
};

function callsOf(fn) {
  return fn.mock.calls.map((c) => c.arguments);
}

afterEach(() => {
  restoreFakes();
});

describe('listExercises', () => {
  it('UC 2.53: leaves missing filters empty', async () => {
    useFakes(exerciseRepository, {
      listExercises: async () => ({ items: [SQUAT], totalItems: 1 }),
    });

    await exerciseService.listExercises({ page: 1, pageSize: 20 });

    const [, filters, paging] = callsOf(exerciseRepository.listExercises)[0];
    assert.equal(filters.category, undefined);
    assert.equal(filters.level, undefined);
    assert.equal(filters.q, undefined);
    assert.deepEqual(paging, { offset: 0, limit: 20 });
  });

  it('UC 2.53: returns an empty list with one page when no exercise is found', async () => {
    useFakes(exerciseRepository, {
      listExercises: async () => ({ items: [], totalItems: 0 }),
    });

    const result = await exerciseService.listExercises({ page: 1, pageSize: 20, q: 'nothing' });

    assert.deepEqual(result, {
      data: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 },
    });
  });
});

describe('getExercise', () => {
  it('UC 2.53: rejects an unknown exercise with 404 NOT_FOUND', async () => {
    useFakes(exerciseRepository, { findExercise: async () => null });

    await rejectsWith(exerciseService.getExercise(999), 404, 'NOT_FOUND');
  });

  it('UC 2.53: names the exercise resource in the 404 details', async () => {
    useFakes(exerciseRepository, { findExercise: async () => null });

    await assert.rejects(exerciseService.getExercise(999), (err) => {
      assert.deepEqual(err.details, [{ resource: 'exercise' }]);
      return true;
    });
  });
});

describe('createExercise', () => {
  const body = { exerciseName: 'Back Squat', category: 'GYM', level: 'INTERMEDIATE', description: 'Barbell on the upper back.' };

});

describe('updateExercise', () => {
  function fakeRepo(overrides = {}) {
    useFakes(exerciseRepository, {
      findExercise: async () => SQUAT,
      isNameUsed: async () => false,
      updateExercise: async () => undefined,
      ...overrides,
    });
  }

  it('UC 2.52: keeps the current values when the body is empty', async () => {
    fakeRepo();

    const result = await exerciseService.updateExercise(7, {});

    assert.deepEqual(result, SQUAT);
    assert.equal(exerciseRepository.isNameUsed.mock.callCount(), 0);
    assert.deepEqual(callsOf(exerciseRepository.updateExercise), [
      [null, 7, {
        exerciseName: 'Back Squat',
        category: 'GYM',
        level: 'INTERMEDIATE',
        description: 'Barbell on the upper back.',
      }],
    ]);
    assert.equal(exerciseRepository.findExercise.mock.callCount(), 2);
  });

  it('UC 2.52: changes every given field', async () => {
    fakeRepo();

    await exerciseService.updateExercise(7, {
      exerciseName: 'Front Squat',
      category: 'STRETCHING',
      level: 'ADVANCED',
      description: 'Bar on the front.',
    });

    assert.deepEqual(callsOf(exerciseRepository.updateExercise)[0][2], {
      exerciseName: 'Front Squat',
      category: 'STRETCHING',
      level: 'ADVANCED',
      description: 'Bar on the front.',
    });
  });

  it('UC 2.52: checks a new name against the other exercises only', async () => {
    fakeRepo();

    await exerciseService.updateExercise(7, { exerciseName: 'Front Squat' });

    assert.deepEqual(callsOf(exerciseRepository.isNameUsed), [[null, 'Front Squat', 7]]);
  });

  it('UC 2.52: changes only the category when only the category is given', async () => {
    fakeRepo();

    await exerciseService.updateExercise(7, { category: 'CARDIO' });

    assert.deepEqual(callsOf(exerciseRepository.updateExercise)[0][2], { ...SQUAT_FIELDS(), category: 'CARDIO' });
  });

  it('UC 2.52: rejects an unknown exercise with 404 NOT_FOUND before any change', async () => {
    fakeRepo({ findExercise: async () => null });

    await rejectsWith(exerciseService.updateExercise(999, { exerciseName: 'Front Squat' }), 404, 'NOT_FOUND');
    assert.equal(exerciseRepository.isNameUsed.mock.callCount(), 0);
    assert.equal(exerciseRepository.updateExercise.mock.callCount(), 0);
  });

  it('UC 2.52: returns the exercise as read back after the update', async () => {
    const updated = { ...SQUAT, level: 'ADVANCED' };
    let reads = 0;
    fakeRepo({
      findExercise: async () => {
        reads += 1;
        return reads === 1 ? SQUAT : updated;
      },
    });

    const result = await exerciseService.updateExercise(7, { level: 'ADVANCED' });

    assert.deepEqual(result, updated);
  });
});

describe('deleteExercise', () => {
});

function SQUAT_FIELDS() {
  return {
    exerciseName: SQUAT.exerciseName,
    category: SQUAT.category,
    level: SQUAT.level,
    description: SQUAT.description,
  };
}
