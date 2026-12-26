'use strict';
// Unit tests of src/modules/groupClass/groupClass.routes.js (API Contract v1.2, Table 25).
// Each test sends a fake request through a router to its handlers. The real auth, validate and
// controller code runs. The groupClass service and the account lookup of the auth middleware are
// fakes, so no database, mail server or network is used.
const { describe, it, beforeEach, afterEach } = require('node:test');
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');

// Many modules destructure query / withTransaction when they load. Replace them before anything else
// of src/ is required, so that nothing can reach a real SQL Server.
const unitOfWork = require('../../../src/db/unitOfWork');
unitOfWork.query = async () => {
  throw new Error('No database in unit tests.');
};
unitOfWork.withTransaction = fakeTransaction;

const jwt = require('jsonwebtoken');
const env = require('../../../src/config/env');
const identityRepository = require('../../../src/modules/identity/identity.repository');
const identityService = require('../../../src/modules/identity/identity.service');
const { passwordFingerprint } = require('../../../src/modules/identity/tokenService');
const { notFound, conflict, msg } = require('../../../src/shared/errors');
const service = require('../../../src/modules/groupClass/groupClass.service');
const routes = require('../../../src/modules/groupClass/groupClass.routes');

const { categories, classes, sessions } = routes;

// ---- fake accounts: one account per role ----
const ACCOUNT_OF_ROLE = { MEMBER: 1, RECEPTIONIST: 2, PT: 3, INSTRUCTOR: 4, BRANCH_MANAGER: 5, ADMIN: 6 };
const ROLE_OF_ACCOUNT = Object.fromEntries(Object.entries(ACCOUNT_OF_ROLE).map(([r, id]) => [id, r]));
const ALL_ROLES = Object.keys(ACCOUNT_OF_ROLE);
const hashOf = (accountId) => 'hash-' + accountId;

function userOf(role) {
  const accountId = ACCOUNT_OF_ROLE[role];
  return { accountId, role, personId: 100 + accountId, fullName: 'Test User', branchId: 1, branchName: 'Branch 1' };
}

function tokenFor(role, extraClaims = {}) {
  const accountId = ACCOUNT_OF_ROLE[role];
  return jwt.sign(
    { sub: String(accountId), role, pwdFp: passwordFingerprint(hashOf(accountId)), ...extraClaims },
    env.jwt.secret,
    { algorithm: 'HS256' },
  );
}

let accountUsable = true;

function installAuthFakes() {
  accountUsable = true;
  useFakes(identityRepository, {
    findAccountById: async (accountId) =>
      ROLE_OF_ACCOUNT[accountId]
        ? { AccountID: accountId, PasswordHash: hashOf(accountId), Role: ROLE_OF_ACCOUNT[accountId] }
        : null,
  });
  useFakes(identityService, {
    isUsable: (row) => Boolean(row) && accountUsable,
    toUser: (row) => userOf(row.Role),
  });
}

// ---- sends a fake request through a router ----
// Resolves with the fake response, or with { matched: false } when no route answered.
// Rejects with the error that a middleware or handler passed to next().
function send(router, baseUrl, method, url, opts = {}) {
  const { role = 'ADMIN', body, query = {}, lang, authorization } = opts;
  const headers = {};
  if (authorization !== undefined) headers.authorization = authorization;
  else if (role) headers.authorization = 'Bearer ' + tokenFor(role);

  const req = { method, url, originalUrl: baseUrl + url, baseUrl, headers, body, query, lang };
  return new Promise((resolve, reject) => {
    const res = {
      matched: true,
      statusCode: 200,
      headers: {},
      body: undefined,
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
        resolve(this);
        return this;
      },
    };
    router.handle(req, res, (err) => (err ? reject(err) : resolve({ matched: false })));
  });
}

const CATEGORIES_BASE = '/api/v1/group-class-categories';
const CLASSES_BASE = '/api/v1/group-classes';
const SESSIONS_BASE = '/api/v1/group-sessions';
const toCategories = (method, url, opts) => send(categories, CATEGORIES_BASE, method, url, opts);
const toClasses = (method, url, opts) => send(classes, CLASSES_BASE, method, url, opts);
const toSessions = (method, url, opts) => send(sessions, SESSIONS_BASE, method, url, opts);

/** Replaces one service function and returns its mock (calls, callCount). */
function fakeService(name, impl) {
  useFakes(service, { [name]: impl });
  return service[name].mock;
}

/** Asserts a 422 VALIDATION_ERROR and checks the fields (and codes) in its details. */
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

beforeEach(() => {
  installAuthFakes();
});

afterEach(() => {
  restoreFakes();
});

describe('groupClass.routes exports', () => {
  it('exports the categories, classes and sessions routers', () => {
    assert.deepEqual(Object.keys(routes).sort(), ['categories', 'classes', 'sessions']);
    for (const router of [categories, classes, sessions]) assert.equal(typeof router.handle, 'function');
  });

  it('does not answer a path that no route declares', async () => {
    const res = await toSessions('GET', '/5/unknown', { role: 'ADMIN' });
    assert.equal(res.matched, false);
  });
});

describe('authentication on the group class routes', () => {
  it('answers 401 UNAUTHENTICATED without a Bearer token', async () => {
    const calls = fakeService('listCategories', async () => []);
    await rejectsWith(toCategories('GET', '/', { role: null }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('answers 401 UNAUTHENTICATED for a token with a bad signature', async () => {
    const forged = jwt.sign({ sub: '6', role: 'ADMIN' }, 'another-secret-with-at-least-32-characters!!');
    await rejectsWith(toCategories('GET', '/', { authorization: 'Bearer ' + forged }), 401, 'UNAUTHENTICATED');
  });

  it('answers 401 TOKEN_EXPIRED for an expired token', async () => {
    const expired = tokenFor('ADMIN', { exp: 1 }); // 1970, always in the past
    await rejectsWith(toCategories('GET', '/', { authorization: 'Bearer ' + expired }), 401, 'TOKEN_EXPIRED');
  });

  it('answers 401 SESSION_REVOKED when the account is no longer usable', async () => {
    accountUsable = false;
    await rejectsWith(toCategories('GET', '/', { role: 'MEMBER' }), 401, 'SESSION_REVOKED');
  });
});

describe('GET /group-class-categories (listCategories)', () => {
  it('UC 2.46: lets every role read the categories', async () => {
    for (const role of ALL_ROLES) {
      restoreFakes();
      installAuthFakes();
      const calls = fakeService('listCategories', async () => [{ groupClassCategoryId: 1, categoryName: 'Yoga' }]);
      const res = await toCategories('GET', '/', { role });
      assert.equal(res.statusCode, 200, role);
      assert.deepEqual(res.body, { data: [{ groupClassCategoryId: 1, categoryName: 'Yoga' }] });
      assert.equal(calls.callCount(), 1);
    }
  });
});

describe('POST /group-class-categories (createCategory)', () => {
  it('UC 2.46: creates a category for the Admin with 201 and a Location header', async () => {
    const calls = fakeService('createCategory', async (body) => ({ groupClassCategoryId: 4, ...body }));
    const res = await toCategories('POST', '/', { role: 'ADMIN', body: { categoryName: '  Yoga  ', extra: 'x' } });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, CATEGORIES_BASE + '/4');
    assert.deepEqual(res.body, { data: { groupClassCategoryId: 4, categoryName: 'Yoga' } });
    // The name is trimmed and unknown keys are stripped before the service sees the body.
    assert.deepEqual(calls.calls[0].arguments, [{ categoryName: 'Yoga' }]);
  });

  it('UC 2.46: accepts a category name of exactly 50 characters', async () => {
    fakeService('createCategory', async (body) => ({ groupClassCategoryId: 1, ...body }));
    const res = await toCategories('POST', '/', { body: { categoryName: 'a'.repeat(50) } });
    assert.equal(res.statusCode, 201);
  });

  it('UC 2.46: only lets the Admin create a category', async () => {
    const calls = fakeService('createCategory', async () => ({ groupClassCategoryId: 1 }));
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER']) {
      await rejectsWith(toCategories('POST', '/', { role, body: { categoryName: 'Yoga' } }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.46: rejects a blank category name with 422', async () => {
    const calls = fakeService('createCategory', async () => ({ groupClassCategoryId: 1 }));
    await rejectsWithDetails(toCategories('POST', '/', { body: { categoryName: '   ' } }), [
      { field: 'categoryName', code: 'OUT_OF_RANGE' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.46: rejects a category name longer than 50 characters with 422', async () => {
    await rejectsWithDetails(toCategories('POST', '/', { body: { categoryName: 'a'.repeat(51) } }), [
      { field: 'categoryName', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.46: rejects a missing category name with 422', async () => {
    await rejectsWithDetails(toCategories('POST', '/', { body: {} }), [
      { field: 'categoryName', code: 'INVALID_TYPE', message: 'Trường này là bắt buộc.' },
    ]);
  });

  it('UC 2.46: passes a duplicate name error of the database on as 409 DUPLICATE_VALUE', async () => {
    fakeService('createCategory', async () => {
      throw dbError(2627);
    });
    await rejectsWith(toCategories('POST', '/', { body: { categoryName: 'Yoga' } }), 409, 'DUPLICATE_VALUE');
  });
});

describe('PATCH /group-class-categories/:categoryId (renameCategory)', () => {
  it('UC 2.46: renames a category with the id converted to a number', async () => {
    const calls = fakeService('renameCategory', async (id, body) => ({ groupClassCategoryId: id, ...body }));
    const res = await toCategories('PATCH', '/5', { body: { categoryName: ' Pilates ' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { groupClassCategoryId: 5, categoryName: 'Pilates' } });
    assert.deepEqual(calls.calls[0].arguments, [5, { categoryName: 'Pilates' }]);
  });

  it('UC 2.46: rejects an id that is not a number with 422', async () => {
    const calls = fakeService('renameCategory', async () => ({}));
    await rejectsWithDetails(toCategories('PATCH', '/abc', { body: { categoryName: 'Yoga' } }), [
      { field: 'categoryId', code: 'INVALID_TYPE' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.46: rejects an id that is not positive with 422', async () => {
    await rejectsWithDetails(toCategories('PATCH', '/0', { body: { categoryName: 'Yoga' } }), [
      { field: 'categoryId', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.46: reports a bad id and a bad body together', async () => {
    await rejectsWithDetails(toCategories('PATCH', '/-1', { body: { categoryName: '' } }), [
      { field: 'categoryId' },
      { field: 'categoryName' },
    ]);
  });

  it('UC 2.46: only lets the Admin rename a category', async () => {
    await rejectsWith(toCategories('PATCH', '/5', { role: 'BRANCH_MANAGER', body: { categoryName: 'Yoga' } }), 403, 'FORBIDDEN');
  });

  it('UC 2.46: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('renameCategory', async () => {
      throw notFound('groupClassCategory');
    });
    await rejectsWith(toCategories('PATCH', '/99', { body: { categoryName: 'Yoga' } }), 404, 'NOT_FOUND');
  });
});

describe('DELETE /group-class-categories/:categoryId (deleteCategory)', () => {
  it('UC 2.46: deletes a category with 204 and no body', async () => {
    const calls = fakeService('deleteCategory', async () => undefined);
    const res = await toCategories('DELETE', '/7');
    assert.equal(res.statusCode, 204);
    assert.equal(res.body, undefined);
    assert.deepEqual(calls.calls[0].arguments, [7]);
  });

  it('UC 2.46: only lets the Admin delete a category', async () => {
    await rejectsWith(toCategories('DELETE', '/7', { role: 'RECEPTIONIST' }), 403, 'FORBIDDEN');
  });

  it('UC 2.46: rejects a bad id with 422', async () => {
    await rejectsWithDetails(toCategories('DELETE', '/1.5'), [{ field: 'categoryId' }]);
  });

  it('UC 2.46: answers 409 BUSINESS_RULE_VIOLATION when the category is still in use', async () => {
    fakeService('deleteCategory', async () => {
      throw dbError(547);
    });
    await rejectsWith(toCategories('DELETE', '/7'), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('POST /group-classes (createClass)', () => {
  it('UC 2.46: creates a class for the Admin with 201 and a Location header', async () => {
    const calls = fakeService('createClass', async (body) => ({ groupClassId: 12, ...body }));
    const res = await toClasses('POST', '/', { body: { className: ' Morning Yoga ', groupClassCategoryId: '3' } });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, CLASSES_BASE + '/12');
    assert.deepEqual(res.body, { data: { groupClassId: 12, className: 'Morning Yoga', groupClassCategoryId: 3 } });
    assert.deepEqual(calls.calls[0].arguments, [{ className: 'Morning Yoga', groupClassCategoryId: 3 }]);
  });

  it('UC 2.46: accepts a class name of exactly 100 characters', async () => {
    fakeService('createClass', async (body) => ({ groupClassId: 1, ...body }));
    const res = await toClasses('POST', '/', { body: { className: 'a'.repeat(100), groupClassCategoryId: 1 } });
    assert.equal(res.statusCode, 201);
  });

  it('UC 2.46: rejects a class name longer than 100 characters with 422', async () => {
    await rejectsWithDetails(toClasses('POST', '/', { body: { className: 'a'.repeat(101), groupClassCategoryId: 1 } }), [
      { field: 'className', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.46: rejects a class without a category with 422', async () => {
    const calls = fakeService('createClass', async () => ({ groupClassId: 1 }));
    await rejectsWithDetails(toClasses('POST', '/', { body: { className: 'Yoga' } }), [{ field: 'groupClassCategoryId' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.46: only lets the Admin create a class', async () => {
    await rejectsWith(toClasses('POST', '/', { role: 'BRANCH_MANAGER', body: { className: 'Yoga', groupClassCategoryId: 1 } }), 403, 'FORBIDDEN');
  });

  it('UC 2.46: passes 404 NOT_FOUND of an unknown category on', async () => {
    fakeService('createClass', async () => {
      throw notFound('groupClassCategory');
    });
    await rejectsWith(toClasses('POST', '/', { body: { className: 'Yoga', groupClassCategoryId: 99 } }), 404, 'NOT_FOUND');
  });
});

describe('PATCH /group-classes/:groupClassId (updateClass)', () => {
  it('UC 2.46: updates only the class name', async () => {
    const calls = fakeService('updateClass', async (id, body) => ({ groupClassId: id, ...body }));
    const res = await toClasses('PATCH', '/8', { body: { className: ' Evening Yoga ' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls.calls[0].arguments, [8, { className: 'Evening Yoga' }]);
  });

  it('UC 2.46: updates only the category', async () => {
    const calls = fakeService('updateClass', async (id, body) => ({ groupClassId: id, ...body }));
    const res = await toClasses('PATCH', '/8', { body: { groupClassCategoryId: '2' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { groupClassId: 8, groupClassCategoryId: 2 } });
    assert.deepEqual(calls.calls[0].arguments, [8, { groupClassCategoryId: 2 }]);
  });

  it('UC 2.46: rejects a body with neither className nor groupClassCategoryId', async () => {
    const calls = fakeService('updateClass', async () => ({}));
    await rejectsWithDetails(toClasses('PATCH', '/8', { body: {}, lang: 'en' }), [
      { field: '', code: 'INVALID_VALUE', message: 'Give className or groupClassCategoryId.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.46: gives the Vietnamese text of the refine rule by default', async () => {
    await rejectsWithDetails(toClasses('PATCH', '/8', { body: {} }), [
      { field: '', message: 'Cần nhập tên lớp hoặc chọn loại lớp.' },
    ]);
  });

  it('UC 2.46: rejects a blank class name with 422', async () => {
    await rejectsWithDetails(toClasses('PATCH', '/8', { body: { className: '  ' } }), [{ field: 'className', code: 'OUT_OF_RANGE' }]);
  });

  it('UC 2.46: rejects a bad class id with 422', async () => {
    await rejectsWithDetails(toClasses('PATCH', '/x', { body: { className: 'Yoga' } }), [{ field: 'groupClassId' }]);
  });

  it('UC 2.46: only lets the Admin update a class', async () => {
    await rejectsWith(toClasses('PATCH', '/8', { role: 'INSTRUCTOR', body: { className: 'Yoga' } }), 403, 'FORBIDDEN');
  });
});

describe('DELETE /group-classes/:groupClassId (deleteClass)', () => {
  it('UC 2.46: deletes a class with 204', async () => {
    const calls = fakeService('deleteClass', async () => undefined);
    const res = await toClasses('DELETE', '/8');
    assert.equal(res.statusCode, 204);
    assert.deepEqual(calls.calls[0].arguments, [8]);
  });

  it('UC 2.46: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('deleteClass', async () => {
      throw notFound('groupClass');
    });
    await rejectsWith(toClasses('DELETE', '/8'), 404, 'NOT_FOUND');
  });

  it('UC 2.46: only lets the Admin delete a class', async () => {
    await rejectsWith(toClasses('DELETE', '/8', { role: 'MEMBER' }), 403, 'FORBIDDEN');
  });
});

describe('GET /group-sessions (listSessions)', () => {
  it('UC 2.45: uses page 1 and pageSize 20 by default and passes the caller', async () => {
    const meta = { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 };
    const calls = fakeService('listSessions', async () => ({ data: [], meta }));
    const res = await toSessions('GET', '/', { role: 'MEMBER' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [], meta });
    assert.deepEqual(calls.calls[0].arguments, [{ page: 1, pageSize: 20 }, userOf('MEMBER')]);
  });

  it('UC 2.45: converts the filters of the query string', async () => {
    const calls = fakeService('listSessions', async () => ({ data: [], meta: {} }));
    await toSessions('GET', '/', {
      role: 'BRANCH_MANAGER',
      query: {
        page: '2',
        pageSize: '50',
        branchId: '1',
        groupClassCategoryId: '2',
        groupClassId: '3',
        instructorId: '4',
        from: '2026-01-01',
        to: '2026-01-31',
        status: 'SCHEDULED',
        mine: 'true',
      },
    });
    assert.deepEqual(calls.calls[0].arguments[0], {
      page: 2,
      pageSize: 50,
      branchId: 1,
      groupClassCategoryId: 2,
      groupClassId: 3,
      instructorId: 4,
      from: '2026-01-01',
      to: '2026-01-31',
      status: 'SCHEDULED',
      mine: true,
    });
  });

  it('UC 2.45: reads mine=false as the boolean false', async () => {
    const calls = fakeService('listSessions', async () => ({ data: [], meta: {} }));
    await toSessions('GET', '/', { role: 'INSTRUCTOR', query: { mine: 'false' } });
    assert.equal(calls.calls[0].arguments[0].mine, false);
  });

  it('UC 2.45: accepts every session status of the API', async () => {
    const calls = fakeService('listSessions', async () => ({ data: [], meta: {} }));
    for (const status of ['SCHEDULED', 'CANCELLED', 'COMPLETED']) {
      await toSessions('GET', '/', { query: { status } });
    }
    assert.deepEqual(calls.calls.map((c) => c.arguments[0].status), ['SCHEDULED', 'CANCELLED', 'COMPLETED']);
  });

  it('UC 2.45: rejects the database spelling of a status with 422', async () => {
    await rejectsWithDetails(toSessions('GET', '/', { query: { status: 'Scheduled' } }), [{ field: 'status', code: 'INVALID_VALUE' }]);
  });

  it('UC 2.45: rejects a date that is not yyyy-MM-dd with 422', async () => {
    await rejectsWithDetails(toSessions('GET', '/', { query: { from: '01/02/2026' }, lang: 'en' }), [
      { field: 'from', code: 'INVALID_FORMAT', message: 'Use yyyy-MM-dd.' },
    ]);
  });

  it('UC 2.45: rejects a mine value other than true or false with 422', async () => {
    await rejectsWithDetails(toSessions('GET', '/', { query: { mine: 'yes' } }), [{ field: 'mine', code: 'INVALID_VALUE' }]);
  });

  it('UC 2.45: rejects a pageSize over 100 and a page under 1 with 422', async () => {
    await rejectsWithDetails(toSessions('GET', '/', { query: { page: '0', pageSize: '101' } }), [
      { field: 'page', code: 'OUT_OF_RANGE' },
      { field: 'pageSize', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.45: lets the timetable readers list sessions but not a PT', async () => {
    for (const role of ['MEMBER', 'INSTRUCTOR', 'RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN']) {
      restoreFakes();
      installAuthFakes();
      fakeService('listSessions', async () => ({ data: [], meta: {} }));
      const res = await toSessions('GET', '/', { role });
      assert.equal(res.statusCode, 200, role);
    }
    await rejectsWith(toSessions('GET', '/', { role: 'PT' }), 403, 'FORBIDDEN');
  });
});

describe('GET /group-sessions/:groupSessionId (getSession)', () => {
  it('UC 2.45: returns one session for the caller', async () => {
    const calls = fakeService('getSession', async (id) => ({ groupSessionId: id }));
    const res = await toSessions('GET', '/9', { role: 'MEMBER' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { groupSessionId: 9 } });
    assert.deepEqual(calls.calls[0].arguments, [9, userOf('MEMBER')]);
  });

  it('UC 2.45: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('getSession', async () => {
      throw notFound('groupSession');
    });
    await rejectsWith(toSessions('GET', '/9', { role: 'RECEPTIONIST' }), 404, 'NOT_FOUND');
  });

  it('UC 2.45: does not let a PT read a session', async () => {
    await rejectsWith(toSessions('GET', '/9', { role: 'PT' }), 403, 'FORBIDDEN');
  });

  it('UC 2.45: rejects a bad session id with 422', async () => {
    await rejectsWithDetails(toSessions('GET', '/zero'), [{ field: 'groupSessionId' }]);
  });
});

describe('POST /group-sessions (createSession)', () => {
  const body = { groupClassId: 3, sessionDate: '2026-03-10', timeSlotId: 2, instructorId: 4, capacity: 20 };

  it('UC 2.10: creates a session for a Branch Manager with 201 and a Location header', async () => {
    const calls = fakeService('createSession', async (b) => ({ groupSessionId: 31, ...b }));
    const res = await toSessions('POST', '/', { role: 'BRANCH_MANAGER', body: { ...body, extra: true } });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, SESSIONS_BASE + '/31');
    assert.deepEqual(res.body, { data: { groupSessionId: 31, ...body } });
    assert.deepEqual(calls.calls[0].arguments, [body, userOf('BRANCH_MANAGER')]);
  });

  it('UC 2.10: lets the Admin create a session', async () => {
    fakeService('createSession', async (b) => ({ groupSessionId: 32, ...b }));
    const res = await toSessions('POST', '/', { role: 'ADMIN', body });
    assert.equal(res.statusCode, 201);
  });

  it('UC 2.10: does not let other roles create a session', async () => {
    const calls = fakeService('createSession', async () => ({ groupSessionId: 1 }));
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR']) {
      await rejectsWith(toSessions('POST', '/', { role, body }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.10: rejects a capacity sent as text, because the body is not coerced', async () => {
    await rejectsWithDetails(toSessions('POST', '/', { role: 'BRANCH_MANAGER', body: { ...body, capacity: '20' } }), [
      { field: 'capacity', code: 'INVALID_TYPE' },
    ]);
  });

  it('UC 2.10: rejects a capacity that is not positive with 422', async () => {
    await rejectsWithDetails(toSessions('POST', '/', { role: 'BRANCH_MANAGER', body: { ...body, capacity: 0 } }), [
      { field: 'capacity', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.10: rejects a session date that is not yyyy-MM-dd with 422', async () => {
    await rejectsWithDetails(toSessions('POST', '/', { role: 'BRANCH_MANAGER', body: { ...body, sessionDate: '2026/03/10' } }), [
      { field: 'sessionDate', code: 'INVALID_FORMAT' },
    ]);
  });

  it('UC 2.10: reports every missing field of an empty body', async () => {
    await rejectsWithDetails(toSessions('POST', '/', { role: 'BRANCH_MANAGER', body: {} }), [
      { field: 'groupClassId' },
      { field: 'sessionDate' },
      { field: 'timeSlotId' },
      { field: 'instructorId' },
      { field: 'capacity' },
    ]);
  });
});

describe('POST /group-sessions/:groupSessionId/reassign (reassign)', () => {
  it('UC 2.10: reassigns the instructor for a Branch Manager', async () => {
    const calls = fakeService('reassign', async (id, b) => ({ groupSessionId: id, ...b }));
    const res = await toSessions('POST', '/9/reassign', { role: 'BRANCH_MANAGER', body: { instructorId: '6' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { groupSessionId: 9, instructorId: 6 } });
    assert.deepEqual(calls.calls[0].arguments, [9, { instructorId: 6 }, userOf('BRANCH_MANAGER')]);
  });

  it('UC 2.10: rejects a missing instructor with 422', async () => {
    await rejectsWithDetails(toSessions('POST', '/9/reassign', { role: 'ADMIN', body: {} }), [{ field: 'instructorId' }]);
  });

  it('UC 2.10: does not let an instructor reassign a session', async () => {
    await rejectsWith(toSessions('POST', '/9/reassign', { role: 'INSTRUCTOR', body: { instructorId: 6 } }), 403, 'FORBIDDEN');
  });
});

describe('POST /group-sessions/:groupSessionId/cancel (cancelSession)', () => {
  it('UC 2.10: cancels a session for a Branch Manager', async () => {
    const calls = fakeService('cancelSession', async (id) => ({ groupSessionId: id, status: 'CANCELLED' }));
    const res = await toSessions('POST', '/9/cancel', { role: 'BRANCH_MANAGER' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { groupSessionId: 9, status: 'CANCELLED' } });
    assert.deepEqual(calls.calls[0].arguments, [9, userOf('BRANCH_MANAGER')]);
  });

  it('UC 2.10: does not let an instructor or a member cancel a session', async () => {
    for (const role of ['INSTRUCTOR', 'MEMBER', 'RECEPTIONIST']) {
      await rejectsWith(toSessions('POST', '/9/cancel', { role }), 403, 'FORBIDDEN');
    }
  });
});

describe('POST /group-sessions/:groupSessionId/complete (completeSession)', () => {
  it('UC 2.44: lets the instructor complete a session', async () => {
    const calls = fakeService('completeSession', async (id) => ({ groupSessionId: id, status: 'COMPLETED' }));
    const res = await toSessions('POST', '/9/complete', { role: 'INSTRUCTOR' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls.calls[0].arguments, [9, userOf('INSTRUCTOR')]);
  });

  it('UC 2.44: lets a Branch Manager and the Admin complete a session', async () => {
    fakeService('completeSession', async (id) => ({ groupSessionId: id }));
    assert.equal((await toSessions('POST', '/9/complete', { role: 'BRANCH_MANAGER' })).statusCode, 200);
    assert.equal((await toSessions('POST', '/9/complete', { role: 'ADMIN' })).statusCode, 200);
  });

  it('UC 2.44: does not let a member or a PT complete a session', async () => {
    await rejectsWith(toSessions('POST', '/9/complete', { role: 'MEMBER' }), 403, 'FORBIDDEN');
    await rejectsWith(toSessions('POST', '/9/complete', { role: 'PT' }), 403, 'FORBIDDEN');
  });
});

describe('POST /group-sessions/:groupSessionId/registrations (register)', () => {
  it('UC 2.42: registers a member with 201 and no Location header', async () => {
    const calls = fakeService('register', async (id, b) => ({ groupSessionId: id, ...b, status: 'REGISTERED' }));
    const res = await toSessions('POST', '/9/registrations', { role: 'MEMBER', body: { purchasedPackageId: '15' } });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, undefined);
    assert.deepEqual(res.body, { data: { groupSessionId: 9, purchasedPackageId: 15, status: 'REGISTERED' } });
    assert.deepEqual(calls.calls[0].arguments, [9, { purchasedPackageId: 15 }, userOf('MEMBER')]);
  });

  it('UC 2.42: only lets a member register', async () => {
    const calls = fakeService('register', async () => ({}));
    for (const role of ['RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN']) {
      await rejectsWith(toSessions('POST', '/9/registrations', { role, body: { purchasedPackageId: 15 } }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.42: rejects a missing purchased package with 422', async () => {
    await rejectsWithDetails(toSessions('POST', '/9/registrations', { role: 'MEMBER', body: {} }), [{ field: 'purchasedPackageId' }]);
  });

  it('UC 2.42: passes 409 MEMBER_SLOT_OVERLAP of the service on', async () => {
    fakeService('register', async () => {
      throw conflict('MEMBER_SLOT_OVERLAP', msg('Trùng lịch.', 'The member already has a booking at this time.'));
    });
    await rejectsWith(toSessions('POST', '/9/registrations', { role: 'MEMBER', body: { purchasedPackageId: 15 } }), 409, 'MEMBER_SLOT_OVERLAP');
  });
});

describe('POST /group-sessions/:groupSessionId/cancel-registration (cancelRegistration)', () => {
  it('UC 2.43: cancels the registration of a member with 200', async () => {
    const calls = fakeService('cancelRegistration', async (id, b) => ({ groupSessionId: id, ...b, status: 'CANCELLED' }));
    const res = await toSessions('POST', '/9/cancel-registration', { role: 'MEMBER', body: { purchasedPackageId: 15 } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls.calls[0].arguments, [9, { purchasedPackageId: 15 }, userOf('MEMBER')]);
  });

  it('UC 2.43: only lets a member cancel a registration', async () => {
    await rejectsWith(toSessions('POST', '/9/cancel-registration', { role: 'RECEPTIONIST', body: { purchasedPackageId: 15 } }), 403, 'FORBIDDEN');
  });

  it('UC 2.43: rejects a purchased package id that is not positive with 422', async () => {
    await rejectsWithDetails(toSessions('POST', '/9/cancel-registration', { role: 'MEMBER', body: { purchasedPackageId: -3 } }), [
      { field: 'purchasedPackageId', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.43: passes 404 NOT_FOUND of an unknown package on', async () => {
    fakeService('cancelRegistration', async () => {
      throw notFound('purchasedPackage');
    });
    await rejectsWith(toSessions('POST', '/9/cancel-registration', { role: 'MEMBER', body: { purchasedPackageId: 15 } }), 404, 'NOT_FOUND');
  });
});
