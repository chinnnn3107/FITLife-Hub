'use strict';
// Unit tests of src/modules/exercise/exercise.routes.js (API Contract v1.2, Table 26; UC 2.52, 2.53; EXE-01 to EXE-03).
// Each test sends a fake request through the router. The real requireRole, validate and controller code
// runs; the exercise service is a fake, so no database, mail server or network is used.
// The router does not authenticate by itself: attachUser in app.js sets req.user from the token, so the
// tests set req.user directly (no user = an anonymous visitor).
const { describe, it, afterEach } = require('node:test');
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');

// exercise.repository destructures query when it loads. Replace it before anything else of src/ is
// required, so that nothing can reach a real SQL Server.
const unitOfWork = require('../../../src/db/unitOfWork');
unitOfWork.query = async () => {
  throw new Error('No database in unit tests.');
};
unitOfWork.withTransaction = fakeTransaction;

const { AppError, msg, notFound } = require('../../../src/shared/errors');
const service = require('../../../src/modules/exercise/exercise.service');
const router = require('../../../src/modules/exercise/exercise.routes');

const BASE = '/api/v1/exercises';
const ROLES = ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN'];
const READERS = ['MEMBER', 'ADMIN'];
const NOT_READERS = ROLES.filter((r) => !READERS.includes(r));
const NOT_ADMIN = ROLES.filter((r) => r !== 'ADMIN');

function userOf(role) {
  return { accountId: ROLES.indexOf(role) + 1, role, personId: 100, fullName: 'Test User', branchId: 1, branchName: 'Branch 1' };
}

// ---- sends a fake request through the router ----
// Resolves with the fake response, or with { matched: false } when no route answered.
// Rejects with the error that a middleware or handler passed to next().
function send(method, url, opts = {}) {
  const { role = 'ADMIN', body, query = {}, lang } = opts;
  const req = { method, url, originalUrl: BASE + url, baseUrl: BASE, headers: {}, body, query, lang };
  if (role) req.user = userOf(role);
  return new Promise((resolve, reject) => {
    const res = {
      matched: true,
      statusCode: 200,
      headers: {},
      body: undefined,
      ended: false,
      status(code) {
        this.statusCode = code;
        return this;
      },
      setHeader(name, value) {
        this.headers[name.toLowerCase()] = value;
      },
      json(payload) {
        this.body = payload;
        resolve(this);
        return this;
      },
      end() {
        this.ended = true;
        resolve(this);
        return this;
      },
    };
    router.handle(req, res, (err) => (err ? reject(err) : resolve({ matched: false })));
  });
}

/** Replaces one service function and returns its mock (calls, callCount). */
function fakeService(name, impl) {
  useFakes(service, { [name]: impl });
  return service[name].mock;
}

/** Asserts a 422 VALIDATION_ERROR and checks the fields (and codes / messages) in its details. */
async function rejectsWithDetails(promise, expected) {
  await assert.rejects(promise, (err) => {
    assert.equal(err.name, 'AppError');
    assert.equal(err.status, 422);
    assert.equal(err.code, 'VALIDATION_ERROR');
    for (const { field, code, message } of expected) {
      const detail = err.details.find((d) => d.field === field);
      assert.ok(detail, `expected a detail for field "${field}", got ${JSON.stringify(err.details)}`);
      if (code) assert.equal(detail.code, code);
      if (message) assert.equal(detail.message, message);
    }
    return true;
  });
}

// EXE-01: the duplicate-name error the service throws.
function nameUsed() {
  return new AppError(409, 'DUPLICATE_VALUE', msg('Tên bài tập đã tồn tại.', 'The exercise name is already used.'), [
    { field: 'exerciseName', code: 'DUPLICATE_VALUE' },
  ]);
}

const validExercise = () => ({
  exerciseName: 'Barbell squat',
  category: 'GYM',
  level: 'BEGINNER',
  description: 'Keep the back straight.',
});

const emptyPage = () => ({ data: [], meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 } });

afterEach(() => {
  restoreFakes();
});

describe('exercise.routes exports', () => {
  it('exports one Express router', () => {
    assert.equal(typeof router, 'function');
    assert.equal(typeof router.handle, 'function');
  });

  it('has no PUT route for an exercise', async () => {
    const res = await send('PUT', '/1', { body: validExercise() });
    assert.equal(res.matched, false);
  });

  it('does not answer a path that no route declares', async () => {
    const res = await send('GET', '/1/unknown');
    assert.equal(res.matched, false);
  });
});

describe('GET / (listExercises)', () => {
  it('UC 2.53: returns one page with data and meta and the default paging', async () => {
    const page = {
      data: [{ exerciseId: 1, exerciseName: 'Plank', category: 'GYM', level: 'BEGINNER', description: null }],
      meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
    };
    const calls = fakeService('listExercises', async () => page);
    const res = await send('GET', '/', { role: 'MEMBER' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, page);
    assert.deepEqual(calls.calls[0].arguments, [{ page: 1, pageSize: 20 }]);
  });

  it('UC 2.53: passes the filters, the trimmed search text and the coerced paging to the service', async () => {
    const calls = fakeService('listExercises', async () => emptyPage());
    await send('GET', '/?page=2', {
      role: 'MEMBER',
      query: { page: '2', pageSize: '5', category: 'YOGA', level: 'ADVANCED', q: '  sun  ', other: 'x' },
    });
    assert.deepEqual(calls.calls[0].arguments, [
      { page: 2, pageSize: 5, category: 'YOGA', level: 'ADVANCED', q: 'sun' },
    ]);
  });

  it('UC 2.53: an empty list is still 200 with an empty data array', async () => {
    fakeService('listExercises', async () => emptyPage());
    const res = await send('GET', '/', { role: 'MEMBER' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.data, []);
  });

  it('UC 2.53: EXE-02: accepts every category and every level of the API', async () => {
    const calls = fakeService('listExercises', async () => emptyPage());
    for (const category of ['GYM', 'YOGA', 'CARDIO', 'STRETCHING']) {
      await send('GET', '/', { role: 'MEMBER', query: { category } });
    }
    for (const level of ['BEGINNER', 'INTERMEDIATE', 'ADVANCED']) {
      await send('GET', '/', { role: 'MEMBER', query: { level } });
    }
    assert.equal(calls.callCount(), 7);
  });

  it('UC 2.53: EXE-02: rejects an unknown category, a database value and a lowercase value with 422', async () => {
    const calls = fakeService('listExercises', async () => emptyPage());
    for (const category of ['PILATES', 'Gym', 'gym']) {
      await rejectsWithDetails(send('GET', '/', { role: 'MEMBER', query: { category } }), [
        { field: 'category', code: 'INVALID_VALUE', message: 'Giá trị không nằm trong danh sách cho phép.' },
      ]);
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.53: EXE-02: rejects an unknown level with 422', async () => {
    await rejectsWithDetails(send('GET', '/', { role: 'MEMBER', query: { level: 'EXPERT' } }), [
      { field: 'level', code: 'INVALID_VALUE' },
    ]);
  });

  it('UC 2.53: API Contract 2.6: the search text needs at least 3 characters after trimming', async () => {
    const calls = fakeService('listExercises', async () => emptyPage());
    await rejectsWithDetails(send('GET', '/', { role: 'MEMBER', query: { q: '  ab  ' } }), [
      { field: 'q', code: 'OUT_OF_RANGE', message: 'Phải có ít nhất 3 ký tự.' },
    ]);
    const res = await send('GET', '/', { role: 'MEMBER', query: { q: 'abc' } });
    assert.equal(res.statusCode, 200);
    assert.equal(calls.callCount(), 1);
  });

  it('UC 2.53: accepts a search text of 100 characters and rejects 101', async () => {
    fakeService('listExercises', async () => emptyPage());
    assert.equal((await send('GET', '/', { role: 'MEMBER', query: { q: 'a'.repeat(100) } })).statusCode, 200);
    await rejectsWithDetails(send('GET', '/', { role: 'MEMBER', query: { q: 'a'.repeat(101) } }), [
      { field: 'q', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.53: API Contract 2.6: rejects a page under 1 and a page size over 100', async () => {
    await rejectsWithDetails(send('GET', '/', { role: 'MEMBER', query: { page: '0', pageSize: '101' } }), [
      { field: 'page', code: 'OUT_OF_RANGE' },
      { field: 'pageSize', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.53: API Contract 2.6: rejects a page that is not a number', async () => {
    await rejectsWithDetails(send('GET', '/', { role: 'MEMBER', query: { page: 'abc' } }), [{ field: 'page' }]);
  });

  it('UC 2.53: EXE-03: answers 401 UNAUTHENTICATED to a visitor', async () => {
    const calls = fakeService('listExercises', async () => emptyPage());
    await rejectsWith(send('GET', '/', { role: null }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.53: EXE-03: checks the login before the query', async () => {
    await rejectsWith(send('GET', '/', { role: null, query: { q: 'a' } }), 401, 'UNAUTHENTICATED');
  });

  it('UC 2.53: lets the Member and the Admin browse the exercises', async () => {
    fakeService('listExercises', async () => emptyPage());
    for (const role of READERS) {
      assert.equal((await send('GET', '/', { role })).statusCode, 200, role);
    }
  });

  it('UC 2.53: answers 403 FORBIDDEN to the staff roles, including the Branch Manager', async () => {
    const calls = fakeService('listExercises', async () => emptyPage());
    for (const role of NOT_READERS) {
      await rejectsWith(send('GET', '/', { role }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.53: passes an error of the service on', async () => {
    fakeService('listExercises', async () => {
      throw dbError(547);
    });
    await rejectsWith(send('GET', '/', { role: 'MEMBER' }), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('GET /:exerciseId (getExercise)', () => {
  it('UC 2.53: returns one exercise with the id converted to a number', async () => {
    const calls = fakeService('getExercise', async (id) => ({ exerciseId: id, exerciseName: 'Plank' }));
    const res = await send('GET', '/7', { role: 'MEMBER' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { exerciseId: 7, exerciseName: 'Plank' } });
    assert.deepEqual(calls.calls[0].arguments, [7]);
  });

  it('UC 2.53: rejects an id that is not a number with 422', async () => {
    const calls = fakeService('getExercise', async () => ({}));
    await rejectsWithDetails(send('GET', '/abc', { role: 'MEMBER' }), [{ field: 'exerciseId', code: 'INVALID_TYPE' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.53: rejects an id that is not positive or not an integer with 422', async () => {
    await rejectsWithDetails(send('GET', '/0', { role: 'MEMBER' }), [{ field: 'exerciseId', code: 'OUT_OF_RANGE' }]);
    await rejectsWithDetails(send('GET', '/1.5', { role: 'MEMBER' }), [{ field: 'exerciseId' }]);
  });

  it('UC 2.53: EXE-03: answers 401 to a visitor and 403 to the staff roles', async () => {
    const calls = fakeService('getExercise', async () => ({}));
    await rejectsWith(send('GET', '/7', { role: null }), 401, 'UNAUTHENTICATED');
    for (const role of NOT_READERS) {
      await rejectsWith(send('GET', '/7', { role }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.53: lets the Admin read one exercise', async () => {
    fakeService('getExercise', async (id) => ({ exerciseId: id }));
    assert.equal((await send('GET', '/7', { role: 'ADMIN' })).statusCode, 200);
  });

  it('UC 2.53: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('getExercise', async () => {
      throw notFound('exercise');
    });
    await rejectsWith(send('GET', '/99', { role: 'MEMBER' }), 404, 'NOT_FOUND');
  });
});

describe('POST / (createExercise)', () => {
  it('UC 2.52: creates an exercise with 201 and a Location header', async () => {
    const calls = fakeService('createExercise', async (b) => ({ exerciseId: 12, ...b }));
    const res = await send('POST', '/', {
      body: { ...validExercise(), exerciseName: '  Barbell squat  ', description: '  Keep the back straight.  ', extra: 1 },
    });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, '/api/v1/exercises/12');
    assert.deepEqual(res.body, { data: { exerciseId: 12, ...validExercise() } });
    // Trimmed and without unknown keys before the service sees the body.
    assert.deepEqual(calls.calls[0].arguments, [validExercise()]);
  });

  it('UC 2.52: the description is optional and may be null', async () => {
    const calls = fakeService('createExercise', async (b) => ({ exerciseId: 1, ...b }));
    const { description, ...withoutDescription } = validExercise();
    assert.ok(description);
    await send('POST', '/', { body: withoutDescription });
    await send('POST', '/', { body: { ...withoutDescription, description: null } });
    assert.deepEqual(calls.calls[0].arguments, [withoutDescription]);
    assert.deepEqual(calls.calls[1].arguments, [{ ...withoutDescription, description: null }]);
  });

  it('UC 2.52: EXE-02: reports every missing required field of an empty body', async () => {
    const calls = fakeService('createExercise', async () => ({ exerciseId: 1 }));
    await rejectsWithDetails(send('POST', '/', { body: {} }), [
      { field: 'exerciseName', code: 'INVALID_TYPE', message: 'Trường này là bắt buộc.' },
      { field: 'category' },
      { field: 'level' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.52: EXE-02: rejects an unknown category and an unknown level with 422', async () => {
    await rejectsWithDetails(
      send('POST', '/', { body: { ...validExercise(), category: 'Yoga', level: 'PRO' }, lang: 'en' }),
      [
        { field: 'category', code: 'INVALID_VALUE' },
        { field: 'level', code: 'INVALID_VALUE' },
      ],
    );
  });

  it('UC 2.52: rejects a blank name with 422', async () => {
    await rejectsWithDetails(send('POST', '/', { body: { ...validExercise(), exerciseName: '   ' } }), [
      { field: 'exerciseName', code: 'OUT_OF_RANGE', message: 'Không được để trống.' },
    ]);
  });

  it('UC 2.52: accepts a name of 100 characters and rejects 101', async () => {
    fakeService('createExercise', async (b) => ({ exerciseId: 1, ...b }));
    const ok = await send('POST', '/', { body: { ...validExercise(), exerciseName: 'a'.repeat(100) } });
    assert.equal(ok.statusCode, 201);
    await rejectsWithDetails(send('POST', '/', { body: { ...validExercise(), exerciseName: 'a'.repeat(101) } }), [
      { field: 'exerciseName', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.52: accepts a description of 1000 characters and rejects 1001', async () => {
    fakeService('createExercise', async (b) => ({ exerciseId: 1, ...b }));
    const ok = await send('POST', '/', { body: { ...validExercise(), description: 'a'.repeat(1000) } });
    assert.equal(ok.statusCode, 201);
    await rejectsWithDetails(send('POST', '/', { body: { ...validExercise(), description: 'a'.repeat(1001) } }), [
      { field: 'description', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.52: rejects a name that is not a string with 422', async () => {
    await rejectsWithDetails(send('POST', '/', { body: { ...validExercise(), exerciseName: 5 } }), [
      { field: 'exerciseName', code: 'INVALID_TYPE', message: 'Sai kiểu dữ liệu.' },
    ]);
  });

  it('UC 2.52: answers 401 UNAUTHENTICATED to a visitor', async () => {
    const calls = fakeService('createExercise', async () => ({ exerciseId: 1 }));
    await rejectsWith(send('POST', '/', { role: null, body: validExercise() }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.52: only the Admin creates an exercise, not a Member or a Branch Manager', async () => {
    const calls = fakeService('createExercise', async () => ({ exerciseId: 1 }));
    for (const role of NOT_ADMIN) {
      await rejectsWith(send('POST', '/', { role, body: validExercise() }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.52: checks the role before the body', async () => {
    await rejectsWith(send('POST', '/', { role: 'MEMBER', body: {} }), 403, 'FORBIDDEN');
  });

  it('UC 2.52: EXE-01: passes 409 DUPLICATE_VALUE of a used name on', async () => {
    fakeService('createExercise', async () => {
      throw nameUsed();
    });
    await rejectsWith(send('POST', '/', { body: validExercise() }), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.52: EXE-01: passes 409 DUPLICATE_VALUE of the unique index on', async () => {
    fakeService('createExercise', async () => {
      throw dbError(2627);
    });
    await rejectsWith(send('POST', '/', { body: validExercise() }), 409, 'DUPLICATE_VALUE');
  });
});

describe('PATCH /:exerciseId (updateExercise)', () => {
  it('UC 2.52: updates one field with the id converted to a number', async () => {
    const calls = fakeService('updateExercise', async (id, b) => ({ exerciseId: id, ...b }));
    const res = await send('PATCH', '/3', { body: { exerciseName: ' Front squat ', extra: 1 } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { exerciseId: 3, exerciseName: 'Front squat' } });
    assert.deepEqual(calls.calls[0].arguments, [3, { exerciseName: 'Front squat' }]);
  });

  it('UC 2.52: updates every field together', async () => {
    const calls = fakeService('updateExercise', async (id, b) => ({ exerciseId: id, ...b }));
    const body = { exerciseName: 'Sun salutation', category: 'YOGA', level: 'INTERMEDIATE', description: 'Slow.' };
    await send('PATCH', '/3', { body });
    assert.deepEqual(calls.calls[0].arguments, [3, body]);
  });

  it('UC 2.52: accepts only a null description, which removes it', async () => {
    const calls = fakeService('updateExercise', async (id, b) => ({ exerciseId: id, ...b }));
    const res = await send('PATCH', '/3', { body: { description: null } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls.calls[0].arguments, [3, { description: null }]);
  });

  it('UC 2.52: rejects an empty body with "Send at least one field."', async () => {
    const calls = fakeService('updateExercise', async () => ({}));
    await rejectsWithDetails(send('PATCH', '/3', { body: {}, lang: 'en' }), [
      { field: '', code: 'INVALID_VALUE', message: 'Send at least one field.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.52: rejects a body with only unknown keys, because they are stripped', async () => {
    await rejectsWithDetails(send('PATCH', '/3', { body: { videoUrl: 'x' } }), [
      { field: '', message: 'Cần gửi ít nhất một thông tin.' },
    ]);
  });

  it('UC 2.52: rejects a missing body as an empty one', async () => {
    await rejectsWithDetails(send('PATCH', '/3', {}), [{ field: '', code: 'INVALID_VALUE' }]);
  });

  it('UC 2.52: EXE-02: applies the field rules of POST', async () => {
    await rejectsWithDetails(
      send('PATCH', '/3', { body: { exerciseName: ' ', category: 'PILATES', level: 'beginner', description: 'a'.repeat(1001) } }),
      [
        { field: 'exerciseName', code: 'OUT_OF_RANGE' },
        { field: 'category', code: 'INVALID_VALUE' },
        { field: 'level', code: 'INVALID_VALUE' },
        { field: 'description', code: 'OUT_OF_RANGE' },
      ],
    );
  });

  it('UC 2.52: reports a bad id and a bad body together', async () => {
    await rejectsWithDetails(send('PATCH', '/-1', { body: { exerciseName: '' } }), [
      { field: 'exerciseId' },
      { field: 'exerciseName' },
    ]);
  });

  it('UC 2.52: only the Admin updates an exercise', async () => {
    const calls = fakeService('updateExercise', async () => ({}));
    for (const role of NOT_ADMIN) {
      await rejectsWith(send('PATCH', '/3', { role, body: { level: 'ADVANCED' } }), 403, 'FORBIDDEN');
    }
    await rejectsWith(send('PATCH', '/3', { role: null, body: { level: 'ADVANCED' } }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.52: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('updateExercise', async () => {
      throw notFound('exercise');
    });
    await rejectsWith(send('PATCH', '/99', { body: { level: 'ADVANCED' } }), 404, 'NOT_FOUND');
  });

  it('UC 2.52: EXE-01: passes 409 DUPLICATE_VALUE of a used name on', async () => {
    fakeService('updateExercise', async () => {
      throw nameUsed();
    });
    await rejectsWith(send('PATCH', '/3', { body: { exerciseName: 'Plank' } }), 409, 'DUPLICATE_VALUE');
  });
});

describe('DELETE /:exerciseId (deleteExercise)', () => {
  it('UC 2.52: removes an exercise with 204 and no body', async () => {
    const calls = fakeService('deleteExercise', async () => undefined);
    const res = await send('DELETE', '/5');
    assert.equal(res.statusCode, 204);
    assert.equal(res.ended, true);
    assert.equal(res.body, undefined);
    assert.deepEqual(calls.calls[0].arguments, [5]);
  });

  it('UC 2.52: rejects a bad id with 422', async () => {
    const calls = fakeService('deleteExercise', async () => undefined);
    await rejectsWithDetails(send('DELETE', '/abc'), [{ field: 'exerciseId', code: 'INVALID_TYPE' }]);
    await rejectsWithDetails(send('DELETE', '/0'), [{ field: 'exerciseId', code: 'OUT_OF_RANGE' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.52: only the Admin removes an exercise', async () => {
    const calls = fakeService('deleteExercise', async () => undefined);
    for (const role of NOT_ADMIN) {
      await rejectsWith(send('DELETE', '/5', { role }), 403, 'FORBIDDEN');
    }
    await rejectsWith(send('DELETE', '/5', { role: null }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.52: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('deleteExercise', async () => {
      throw notFound('exercise');
    });
    await rejectsWith(send('DELETE', '/99'), 404, 'NOT_FOUND');
  });
});
