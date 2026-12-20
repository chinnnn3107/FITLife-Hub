'use strict';
const { describe, it, afterEach } = require('node:test');
const { assert, rejectsWith, useFakes, restoreFakes } = require('../../helpers');
const { AppError, notFound } = require('../../../src/shared/errors');
const exerciseService = require('../../../src/modules/exercise/exercise.service');
const controller = require('../../../src/modules/exercise/exercise.controller');

// A small stand-in for the Express response that records what the handler sent.
function fakeRes() {
  const res = {
    statusCode: undefined,
    body: undefined,
    headers: {},
    ended: false,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      return res;
    },
    setHeader(name, value) {
      res.headers[name] = value;
    },
    end() {
      res.ended = true;
      return res;
    },
  };
  return res;
}

function duplicateNameError() {
  return new AppError(409, 'DUPLICATE_VALUE', 'The exercise name is already used.', [
    { field: 'exerciseName', code: 'DUPLICATE_VALUE' },
  ]);
}

const sampleExercise = {
  exerciseId: 7,
  exerciseName: 'Push-up',
  category: 'STRENGTH',
  level: 'BEGINNER',
  description: 'Basic upper body exercise',
};

afterEach(() => restoreFakes());

describe('exercise.controller exports', () => {
  it('exports the five handlers of /exercises', () => {
    assert.deepEqual(Object.keys(controller).sort(), [
      'createExercise',
      'deleteExercise',
      'getExercise',
      'listExercises',
      'updateExercise',
    ]);
  });
});

describe('listExercises', () => {
  it('UC 2.53: passes the validated query to the service and answers 200 with data and meta', async () => {
    const calls = [];
    const meta = { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 };
    useFakes(exerciseService, {
      listExercises: async (query) => {
        calls.push(query);
        return { data: [sampleExercise], meta };
      },
    });
    const validatedQuery = { category: 'STRENGTH', level: 'BEGINNER', q: 'push', page: 1, pageSize: 20 };
    const res = fakeRes();

    await controller.listExercises({ validatedQuery, query: { ignored: 'raw' } }, res);

    assert.deepEqual(calls, [validatedQuery]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [sampleExercise], meta });
  });

  it('UC 2.53: answers 200 with an empty list when no exercise matches', async () => {
    const meta = { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 };
    useFakes(exerciseService, { listExercises: async () => ({ data: [], meta }) });
    const res = fakeRes();

    await controller.listExercises({ validatedQuery: {} }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [], meta });
  });

  it('UC 2.53: lets a service error reach the error handler', async () => {
    useFakes(exerciseService, {
      listExercises: async () => {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query.');
      },
    });
    const res = fakeRes();

    await rejectsWith(controller.listExercises({ validatedQuery: {} }, res), 400, 'VALIDATION_ERROR');
    assert.equal(res.statusCode, undefined);
  });
});

describe('getExercise', () => {
  it('UC 2.53: reads exerciseId from the path and answers 200 with the exercise', async () => {
    const calls = [];
    useFakes(exerciseService, {
      getExercise: async (id) => {
        calls.push(id);
        return sampleExercise;
      },
    });
    const res = fakeRes();

    await controller.getExercise({ params: { exerciseId: 7 } }, res);

    assert.deepEqual(calls, [7]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: sampleExercise });
    assert.equal('meta' in res.body, false);
  });

  it('UC 2.53: rejects with 404 NOT_FOUND when the exercise does not exist', async () => {
    useFakes(exerciseService, {
      getExercise: async () => {
        throw notFound('exercise');
      },
    });
    const res = fakeRes();

    await rejectsWith(controller.getExercise({ params: { exerciseId: 999 } }, res), 404, 'NOT_FOUND');
    assert.equal(res.statusCode, undefined);
  });
});

describe('createExercise', () => {
  it('UC 2.52: passes the body to the service and answers 201 with a Location header', async () => {
    const calls = [];
    useFakes(exerciseService, {
      createExercise: async (body) => {
        calls.push(body);
        return sampleExercise;
      },
    });
    const body = { exerciseName: 'Push-up', category: 'STRENGTH', level: 'BEGINNER' };
    const res = fakeRes();

    await controller.createExercise({ body }, res);

    assert.deepEqual(calls, [body]);
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.Location, '/api/v1/exercises/7');
    assert.deepEqual(res.body, { data: sampleExercise });
  });

  it('UC 2.52: rejects with 409 DUPLICATE_VALUE when the exercise name is already used (EXE-01)', async () => {
    useFakes(exerciseService, {
      createExercise: async () => {
        throw duplicateNameError();
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.createExercise({ body: { exerciseName: 'Push-up' } }, res),
      409,
      'DUPLICATE_VALUE',
    );
    assert.equal(res.statusCode, undefined);
    assert.deepEqual(res.headers, {});
  });
});

describe('updateExercise', () => {
  it('UC 2.52: passes exerciseId and body to the service and answers 200 with the changed exercise', async () => {
    const calls = [];
    const changed = { ...sampleExercise, level: 'INTERMEDIATE', description: null };
    useFakes(exerciseService, {
      updateExercise: async (id, body) => {
        calls.push([id, body]);
        return changed;
      },
    });
    const body = { level: 'INTERMEDIATE', description: null };
    const res = fakeRes();

    await controller.updateExercise({ params: { exerciseId: 7 }, body }, res);

    assert.deepEqual(calls, [[7, body]]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: changed });
  });

  it('UC 2.52: rejects with 404 NOT_FOUND when the exercise does not exist', async () => {
    useFakes(exerciseService, {
      updateExercise: async () => {
        throw notFound('exercise');
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.updateExercise({ params: { exerciseId: 999 }, body: { level: 'ADVANCED' } }, res),
      404,
      'NOT_FOUND',
    );
    assert.equal(res.statusCode, undefined);
  });

  it('UC 2.52: rejects with 409 DUPLICATE_VALUE when the new name belongs to another exercise (EXE-01)', async () => {
    useFakes(exerciseService, {
      updateExercise: async () => {
        throw duplicateNameError();
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.updateExercise({ params: { exerciseId: 7 }, body: { exerciseName: 'Squat' } }, res),
      409,
      'DUPLICATE_VALUE',
    );
    assert.equal(res.statusCode, undefined);
  });
});

describe('deleteExercise', () => {
  it('UC 2.52: deletes the exercise of the path and answers 204 with no body', async () => {
    const calls = [];
    useFakes(exerciseService, {
      deleteExercise: async (id) => {
        calls.push(id);
      },
    });
    const res = fakeRes();

    await controller.deleteExercise({ params: { exerciseId: 7 } }, res);

    assert.deepEqual(calls, [7]);
    assert.equal(res.statusCode, 204);
    assert.equal(res.ended, true);
    assert.equal(res.body, undefined);
  });

  it('UC 2.52: rejects with 404 NOT_FOUND and sends nothing when the exercise does not exist', async () => {
    useFakes(exerciseService, {
      deleteExercise: async () => {
        throw notFound('exercise');
      },
    });
    const res = fakeRes();

    await rejectsWith(controller.deleteExercise({ params: { exerciseId: 999 } }, res), 404, 'NOT_FOUND');
    assert.equal(res.statusCode, undefined);
    assert.equal(res.ended, false);
  });
});
