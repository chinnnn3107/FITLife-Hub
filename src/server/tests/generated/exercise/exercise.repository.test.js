'use strict';
const { assert, fakeTransaction, rejectsWith, dbError, restoreFakes } = require('../../helpers');
const { describe, it, beforeEach, afterEach, after } = require('node:test');

const { sql } = require('../../../src/db/pool');
const unitOfWork = require('../../../src/db/unitOfWork');

// exercise.repository destructures `query` when it loads, so replace it on the exports first.
const realQuery = unitOfWork.query;
let calls = [];
let responses = [];
unitOfWork.query = async (ex, text, params) => {
  calls.push({ ex, text, params });
  const next = responses.shift();
  if (next instanceof Error) throw next;
  if (typeof next === 'function') return next(ex, text, params);
  return next || { recordset: [], rowsAffected: [0] };
};

const repo = require('../../../src/modules/exercise/exercise.repository');

const TX = { fake: 'tx' };
const reply = (...r) => {
  responses.push(...r);
};
const rows = (recordset) => ({ recordset, rowsAffected: [recordset.length] });
const affected = (n) => ({ recordset: [], rowsAffected: [n] });

// A parameter is [type, value]; a sized type such as sql.VarChar(20) is { type, length }.
const typeOf = (p) => (p[0] && p[0].type ? p[0].type : p[0]);
const lengthOf = (p) => (p[0] && p[0].length !== undefined ? p[0].length : undefined);

function assertParam(param, type, length, value) {
  assert.ok(Array.isArray(param), 'parameter must be [type, value]');
  assert.equal(typeOf(param), type);
  if (length !== undefined) assert.equal(lengthOf(param), length);
  assert.equal(param[1], value);
}

const dbRow = (over = {}) => ({
  ExerciseID: 1,
  ExerciseName: 'Squat',
  Category: 'Gym',
  Level: 'Beginner',
  Description: 'Legs',
  TotalItems: 1,
  ...over,
});

beforeEach(() => {
  calls = [];
  responses = [];
});

afterEach(() => {
  restoreFakes();
});

after(() => {
  unitOfWork.query = realQuery;
});

describe('listExercises', () => {
  it('UC 2.53: listExercises maps rows to API objects and reads totalItems from the first row', async () => {
    reply(
      rows([
        dbRow({ ExerciseID: 1, ExerciseName: 'Plank', Category: 'Gym', Level: 'Intermediate', Description: null, TotalItems: 7 }),
        dbRow({ ExerciseID: 2, ExerciseName: 'Sun salutation', Category: 'Yoga', Level: 'Advanced', Description: 'Flow', TotalItems: 7 }),
      ]),
    );
    const result = await repo.listExercises(null, {}, { offset: 0, limit: 20 });
    assert.deepEqual(result, {
      items: [
        { exerciseId: 1, exerciseName: 'Plank', category: 'GYM', level: 'INTERMEDIATE', description: null },
        { exerciseId: 2, exerciseName: 'Sun salutation', category: 'YOGA', level: 'ADVANCED', description: 'Flow' },
      ],
      totalItems: 7,
    });
  });

  it('UC 2.53: listExercises returns no items and totalItems 0 when nothing matches', async () => {
    reply(rows([]));
    const result = await repo.listExercises(null, {}, { offset: 0, limit: 20 });
    assert.deepEqual(result, { items: [], totalItems: 0 });
  });

  it('UC 2.53: listExercises sends null filters when none are given', async () => {
    reply(rows([]));
    await repo.listExercises(null, {}, { offset: 40, limit: 20 });
    const p = calls[0].params;
    assertParam(p.category, sql.VarChar, 20, null);
    assertParam(p.level, sql.VarChar, 20, null);
    assertParam(p.q, sql.NVarChar, 110, null);
    assertParam(p.offset, sql.Int, undefined, 40);
    assertParam(p.limit, sql.Int, undefined, 20);
    assert.equal(calls[0].ex, null);
  });

  it('UC 2.53: listExercises passes category and level as database values', async () => {
    reply(rows([]));
    await repo.listExercises(null, { category: 'Cardio', level: 'Advanced' }, { offset: 0, limit: 10 });
    const p = calls[0].params;
    assertParam(p.category, sql.VarChar, 20, 'Cardio');
    assertParam(p.level, sql.VarChar, 20, 'Advanced');
  });

  it('UC 2.53: listExercises wraps the search text in % for a LIKE search', async () => {
    reply(rows([]));
    await repo.listExercises(null, { q: 'squat' }, { offset: 0, limit: 10 });
    assertParam(calls[0].params.q, sql.NVarChar, 110, '%squat%');
  });

  it('UC 2.53: listExercises treats an empty search text as no search', async () => {
    reply(rows([]));
    await repo.listExercises(null, { q: '' }, { offset: 0, limit: 10 });
    assert.equal(calls[0].params.q[1], null);
  });

  it('UC 2.53: listExercises sends null for missing paging values', async () => {
    reply(rows([]));
    await repo.listExercises(null, {}, {});
    assert.equal(calls[0].params.offset[1], null);
    assert.equal(calls[0].params.limit[1], null);
  });

  it('UC 2.53: listExercises returns unknown database enum values unchanged and null for null', async () => {
    reply(rows([dbRow({ Category: 'Pilates', Level: null })]));
    const result = await repo.listExercises(null, {}, { offset: 0, limit: 10 });
    assert.equal(result.items[0].category, 'Pilates');
    assert.equal(result.items[0].level, null);
  });

  it('UC 2.53: listExercises passes the transaction to query', async () => {
    reply(rows([]));
    await fakeTransaction((tx) => repo.listExercises(tx, {}, { offset: 0, limit: 10 }));
    assert.deepEqual(calls[0].ex, TX);
  });

  it('UC 2.53: listExercises rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.listExercises(null, {}, { offset: 0, limit: 10 }), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findExercise', () => {
  it('UC 2.53: findExercise sends the id as an Int and maps the row', async () => {
    reply(rows([dbRow({ ExerciseID: 5, ExerciseName: 'Run', Category: 'Cardio', Level: 'Beginner', Description: 'Easy' })]));
    const result = await repo.findExercise(TX, 5);
    assertParam(calls[0].params.id, sql.Int, undefined, 5);
    assert.deepEqual(calls[0].ex, TX);
    assert.deepEqual(result, { exerciseId: 5, exerciseName: 'Run', category: 'CARDIO', level: 'BEGINNER', description: 'Easy' });
  });

  it('UC 2.53: findExercise does not expose TotalItems', async () => {
    reply(rows([dbRow()]));
    const result = await repo.findExercise(null, 1);
    assert.equal('totalItems' in result, false);
    assert.equal('TotalItems' in result, false);
  });

  it('UC 2.53: findExercise returns null when the exercise does not exist', async () => {
    reply(rows([]));
    assert.equal(await repo.findExercise(null, 999), null);
  });

  it('UC 2.53: findExercise rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.findExercise(null, 1), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('isNameUsed', () => {
  it('UC 2.52: isNameUsed (EXE-01) returns true when another exercise has the name', async () => {
    reply(rows([{ Used: true }]));
    assert.equal(await repo.isNameUsed(null, 'Squat'), true);
  });

  it('UC 2.52: isNameUsed (EXE-01) returns false when the name is free', async () => {
    reply(rows([{ Used: false }]));
    assert.equal(await repo.isNameUsed(null, 'Squat', 3), false);
  });

  it('UC 2.52: isNameUsed sends the name and a null excludeId when creating', async () => {
    reply(rows([{ Used: false }]));
    await repo.isNameUsed(null, 'Squat');
    assertParam(calls[0].params.name, sql.NVarChar, 100, 'Squat');
    assertParam(calls[0].params.excludeId, sql.Int, undefined, null);
  });

  it('UC 2.52: isNameUsed excludes the exercise being changed', async () => {
    reply(rows([{ Used: false }]));
    await repo.isNameUsed(TX, 'Squat', 3);
    assertParam(calls[0].params.excludeId, sql.Int, undefined, 3);
    assert.deepEqual(calls[0].ex, TX);
  });

  it('UC 2.52: isNameUsed rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.isNameUsed(null, 'Squat'), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('insertExercise', () => {
  it('UC 2.52: insertExercise converts enums to database values and returns the new id', async () => {
    reply(rows([{ ExerciseID: 42 }]));
    const id = await repo.insertExercise(TX, {
      exerciseName: 'Hamstring stretch',
      category: 'STRETCHING',
      level: 'INTERMEDIATE',
      description: 'Slow',
    });
    assert.equal(id, 42);
    const p = calls[0].params;
    assertParam(p.name, sql.NVarChar, 100, 'Hamstring stretch');
    assertParam(p.category, sql.VarChar, 20, 'Stretching');
    assertParam(p.level, sql.VarChar, 20, 'Intermediate');
    assertParam(p.description, sql.NVarChar, 1000, 'Slow');
    assert.deepEqual(calls[0].ex, TX);
  });

  it('UC 2.52: insertExercise stores a missing or empty description as null', async () => {
    reply(rows([{ ExerciseID: 1 }]), rows([{ ExerciseID: 2 }]));
    await repo.insertExercise(null, { exerciseName: 'A', category: 'GYM', level: 'BEGINNER' });
    await repo.insertExercise(null, { exerciseName: 'B', category: 'GYM', level: 'BEGINNER', description: '' });
    assert.equal(calls[0].params.description[1], null);
    assert.equal(calls[1].params.description[1], null);
  });

  it('UC 2.52: insertExercise maps a duplicate name to 409 DUPLICATE_VALUE', async () => {
    reply(dbError(2627));
    await rejectsWith(
      repo.insertExercise(null, { exerciseName: 'Squat', category: 'GYM', level: 'BEGINNER' }),
      409,
      'DUPLICATE_VALUE',
    );
  });

  it('UC 2.52: insertExercise maps a CHECK violation to 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(dbError(547));
    await rejectsWith(
      repo.insertExercise(null, { exerciseName: 'Squat', category: 'GYM', level: 'BEGINNER' }),
      409,
      'BUSINESS_RULE_VIOLATION',
    );
  });
});

describe('updateExercise', () => {
  it('UC 2.52: updateExercise sends the id and the final values as database values', async () => {
    reply(affected(1));
    const result = await repo.updateExercise(TX, 9, {
      exerciseName: 'Bike',
      category: 'CARDIO',
      level: 'ADVANCED',
      description: 'Intervals',
    });
    assert.equal(result, undefined);
    const p = calls[0].params;
    assertParam(p.id, sql.Int, undefined, 9);
    assertParam(p.name, sql.NVarChar, 100, 'Bike');
    assertParam(p.category, sql.VarChar, 20, 'Cardio');
    assertParam(p.level, sql.VarChar, 20, 'Advanced');
    assertParam(p.description, sql.NVarChar, 1000, 'Intervals');
    assert.deepEqual(calls[0].ex, TX);
  });

  it('UC 2.52: updateExercise clears an empty description to null', async () => {
    reply(affected(1));
    await repo.updateExercise(null, 9, { exerciseName: 'Bike', category: 'CARDIO', level: 'ADVANCED', description: '' });
    assert.equal(calls[0].params.description[1], null);
  });

  it('UC 2.52: updateExercise maps a duplicate name to 409 DUPLICATE_VALUE', async () => {
    reply(dbError(2601));
    await rejectsWith(
      repo.updateExercise(null, 9, { exerciseName: 'Squat', category: 'GYM', level: 'BEGINNER' }),
      409,
      'DUPLICATE_VALUE',
    );
  });
});

describe('deleteExercise', () => {
  it('UC 2.52: deleteExercise sends the id as an Int', async () => {
    reply(affected(1));
    const result = await repo.deleteExercise(TX, 4);
    assert.equal(result, undefined);
    assert.equal(calls.length, 1);
    assertParam(calls[0].params.id, sql.Int, undefined, 4);
    assert.deepEqual(calls[0].ex, TX);
  });

  it('UC 2.52: deleteExercise rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.deleteExercise(null, 4), 503, 'SERVICE_UNAVAILABLE');
  });
});
