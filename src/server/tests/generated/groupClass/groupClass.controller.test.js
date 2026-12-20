'use strict';
// Unit tests of src/modules/groupClass/groupClass.controller.js (API Contract v1.2, Table 25).
// The service is replaced with fakes; the handlers are called with fake req / res objects.
const { assert, rejectsWith, useFakes, restoreFakes } = require('../../helpers');
const { describe, it, afterEach } = require('node:test');

const service = require('../../../src/modules/groupClass/groupClass.service');
const { notFound, conflict, forbidden, validation, branchScopeViolation, msg } = require('../../../src/shared/errors');
const controller = require('../../../src/modules/groupClass/groupClass.controller');

// Fake Express response that records what the handler sent.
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
    json(body) {
      res.body = body;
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

function fakeReq(parts) {
  return { baseUrl: '', params: {}, body: {}, user: undefined, validatedQuery: undefined, ...parts };
}

const admin = { role: 'ADMIN', personId: 1 };
const manager = { role: 'BRANCH_MANAGER', personId: 7, branchId: 3 };
const member = { role: 'MEMBER', personId: 42 };

const groupConflict = (code) => conflict(code, msg(code, code));

afterEach(() => restoreFakes());

describe('groupClass.controller exports', () => {
  it('exports every handler of the group class endpoints', () => {
    const names = [
      'listCategories', 'createCategory', 'renameCategory', 'deleteCategory',
      'createClass', 'updateClass', 'deleteClass',
      'listSessions', 'getSession', 'createSession', 'reassign',
      'cancelSession', 'completeSession', 'register', 'cancelRegistration',
    ];
    for (const name of names) assert.equal(typeof controller[name], 'function', name);
  });
});

// ---------- /group-class-categories ----------

describe('listCategories', () => {
  it('UC 2.46: answers 200 with the categories in data and no meta', async () => {
    const categories = [{ groupClassCategoryId: 1, categoryName: 'Yoga' }];
    let calls = 0;
    useFakes(service, { listCategories: async (...args) => { calls++; assert.equal(args.length, 0); return categories; } });
    const res = fakeRes();
    await controller.listCategories(fakeReq(), res);
    assert.equal(calls, 1);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: categories });
  });

  it('UC 2.46: passes a service error on to the error handler', async () => {
    const err = new Error('boom');
    useFakes(service, { listCategories: async () => { throw err; } });
    await assert.rejects(controller.listCategories(fakeReq(), fakeRes()), err);
  });
});

describe('createCategory', () => {
  it('UC 2.46: answers 201 with the category and a Location header built from baseUrl and the new id', async () => {
    const category = { groupClassCategoryId: 5, categoryName: 'Dance' };
    let received;
    useFakes(service, { createCategory: async (body) => { received = body; return category; } });
    const res = fakeRes();
    const body = { categoryName: 'Dance' };
    await controller.createCategory(fakeReq({ baseUrl: '/api/v1/group-class-categories', body }), res);
    assert.deepEqual(received, body);
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.Location, '/api/v1/group-class-categories/5');
    assert.deepEqual(res.body, { data: category });
  });

  it('UC 2.46: rejects a taken name with 409 DUPLICATE_VALUE', async () => {
    useFakes(service, { createCategory: async () => { throw groupConflict('DUPLICATE_VALUE'); } });
    const res = fakeRes();
    await rejectsWith(controller.createCategory(fakeReq({ body: { categoryName: 'Yoga' } }), res), 409, 'DUPLICATE_VALUE');
    assert.equal(res.statusCode, undefined);
    assert.deepEqual(res.headers, {});
  });
});

describe('renameCategory', () => {
  it('UC 2.46: answers 200 with the renamed category and passes the id from the path', async () => {
    const category = { groupClassCategoryId: 2, categoryName: 'Pilates' };
    let args;
    useFakes(service, { renameCategory: async (...a) => { args = a; return category; } });
    const res = fakeRes();
    const body = { categoryName: 'Pilates' };
    await controller.renameCategory(fakeReq({ params: { categoryId: 2 }, body }), res);
    assert.deepEqual(args, [2, body]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: category });
  });

  it('UC 2.46: rejects an unknown category with 404 NOT_FOUND', async () => {
    useFakes(service, { renameCategory: async () => { throw notFound('groupClassCategory'); } });
    await rejectsWith(controller.renameCategory(fakeReq({ params: { categoryId: 99 }, body: { categoryName: 'X' } }), fakeRes()), 404, 'NOT_FOUND');
  });

  it('UC 2.46: rejects a taken name with 409 DUPLICATE_VALUE', async () => {
    useFakes(service, { renameCategory: async () => { throw groupConflict('DUPLICATE_VALUE'); } });
    await rejectsWith(controller.renameCategory(fakeReq({ params: { categoryId: 2 }, body: { categoryName: 'Yoga' } }), fakeRes()), 409, 'DUPLICATE_VALUE');
  });
});

describe('deleteCategory', () => {
  it('UC 2.46: answers 204 with no body', async () => {
    let id;
    useFakes(service, { deleteCategory: async (categoryId) => { id = categoryId; } });
    const res = fakeRes();
    await controller.deleteCategory(fakeReq({ params: { categoryId: 4 } }), res);
    assert.equal(id, 4);
    assert.equal(res.statusCode, 204);
    assert.equal(res.ended, true);
    assert.equal(res.body, undefined);
  });

  it('UC 2.46: rejects a category that still has classes with 409 IN_USE (GRP-02)', async () => {
    useFakes(service, { deleteCategory: async () => { throw groupConflict('IN_USE'); } });
    const res = fakeRes();
    await rejectsWith(controller.deleteCategory(fakeReq({ params: { categoryId: 4 } }), res), 409, 'IN_USE');
    assert.equal(res.ended, false);
  });

  it('UC 2.46: rejects an unknown category with 404 NOT_FOUND', async () => {
    useFakes(service, { deleteCategory: async () => { throw notFound('groupClassCategory'); } });
    await rejectsWith(controller.deleteCategory(fakeReq({ params: { categoryId: 99 } }), fakeRes()), 404, 'NOT_FOUND');
  });
});

// ---------- /group-classes ----------

describe('createClass', () => {
  it('UC 2.46: answers 201 with the class and a Location header with the new groupClassId', async () => {
    const groupClass = { groupClassId: 11, className: 'Morning Yoga', category: { groupClassCategoryId: 1, categoryName: 'Yoga' } };
    let received;
    useFakes(service, { createClass: async (body) => { received = body; return groupClass; } });
    const res = fakeRes();
    const body = { className: 'Morning Yoga', groupClassCategoryId: 1 };
    await controller.createClass(fakeReq({ baseUrl: '/api/v1/group-classes', body }), res);
    assert.deepEqual(received, body);
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.Location, '/api/v1/group-classes/11');
    assert.deepEqual(res.body, { data: groupClass });
  });

  it('UC 2.46: rejects an unknown category with 422 VALIDATION_ERROR', async () => {
    useFakes(service, { createClass: async () => { throw validation([{ field: 'groupClassCategoryId', code: 'NOT_FOUND' }]); } });
    await rejectsWith(controller.createClass(fakeReq({ body: { className: 'A', groupClassCategoryId: 99 } }), fakeRes()), 422, 'VALIDATION_ERROR');
  });

  it('UC 2.46: rejects a taken class name with 409 DUPLICATE_VALUE', async () => {
    useFakes(service, { createClass: async () => { throw groupConflict('DUPLICATE_VALUE'); } });
    await rejectsWith(controller.createClass(fakeReq({ body: { className: 'A', groupClassCategoryId: 1 } }), fakeRes()), 409, 'DUPLICATE_VALUE');
  });
});

describe('updateClass', () => {
  it('UC 2.46: answers 200 with the updated class and passes the id and body', async () => {
    const groupClass = { groupClassId: 11, className: 'Evening Yoga', category: { groupClassCategoryId: 1, categoryName: 'Yoga' } };
    let args;
    useFakes(service, { updateClass: async (...a) => { args = a; return groupClass; } });
    const res = fakeRes();
    const body = { className: 'Evening Yoga' };
    await controller.updateClass(fakeReq({ params: { groupClassId: 11 }, body }), res);
    assert.deepEqual(args, [11, body]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: groupClass });
  });

  it('UC 2.46: rejects an unknown class with 404 NOT_FOUND', async () => {
    useFakes(service, { updateClass: async () => { throw notFound('groupClass'); } });
    await rejectsWith(controller.updateClass(fakeReq({ params: { groupClassId: 99 }, body: {} }), fakeRes()), 404, 'NOT_FOUND');
  });

  it('UC 2.46: rejects a taken class name with 409 DUPLICATE_VALUE', async () => {
    useFakes(service, { updateClass: async () => { throw groupConflict('DUPLICATE_VALUE'); } });
    await rejectsWith(controller.updateClass(fakeReq({ params: { groupClassId: 11 }, body: { className: 'B' } }), fakeRes()), 409, 'DUPLICATE_VALUE');
  });
});

describe('deleteClass', () => {
  it('UC 2.46: answers 204 with no body', async () => {
    let id;
    useFakes(service, { deleteClass: async (groupClassId) => { id = groupClassId; } });
    const res = fakeRes();
    await controller.deleteClass(fakeReq({ params: { groupClassId: 11 } }), res);
    assert.equal(id, 11);
    assert.equal(res.statusCode, 204);
    assert.equal(res.ended, true);
  });

  it('UC 2.46: rejects a class with sessions with 409 IN_USE (GRP-02)', async () => {
    useFakes(service, { deleteClass: async () => { throw groupConflict('IN_USE'); } });
    await rejectsWith(controller.deleteClass(fakeReq({ params: { groupClassId: 11 } }), fakeRes()), 409, 'IN_USE');
  });

  it('UC 2.46: rejects an unknown class with 404 NOT_FOUND', async () => {
    useFakes(service, { deleteClass: async () => { throw notFound('groupClass'); } });
    await rejectsWith(controller.deleteClass(fakeReq({ params: { groupClassId: 99 } }), fakeRes()), 404, 'NOT_FOUND');
  });
});

// ---------- /group-sessions ----------

describe('listSessions', () => {
  it('UC 2.45: answers 200 with data and meta and passes the validated query and the user', async () => {
    const result = {
      data: [{ groupSessionId: 1 }],
      meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
    };
    let args;
    useFakes(service, { listSessions: async (...a) => { args = a; return result; } });
    const res = fakeRes();
    const query = { page: 1, pageSize: 20 };
    await controller.listSessions(fakeReq({ validatedQuery: query, query: { page: '1', pageSize: '20' }, user: member }), res);
    assert.deepEqual(args, [query, member]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: result.data, meta: result.meta });
  });

  it('UC 2.45: answers 200 with data only when the service gives no meta', async () => {
    useFakes(service, { listSessions: async () => ({ data: [] }) });
    const res = fakeRes();
    await controller.listSessions(fakeReq({ validatedQuery: {}, user: admin }), res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [] });
  });

  it('UC 2.45: rejects another branch for a Branch Manager with 403 BRANCH_SCOPE_VIOLATION', async () => {
    useFakes(service, { listSessions: async () => { throw branchScopeViolation(); } });
    await rejectsWith(controller.listSessions(fakeReq({ validatedQuery: { branchId: 9 }, user: manager }), fakeRes()), 403, 'BRANCH_SCOPE_VIOLATION');
  });

  it('UC 2.45: rejects another instructor for an Instructor with 403 FORBIDDEN', async () => {
    useFakes(service, { listSessions: async () => { throw forbidden(); } });
    await rejectsWith(
      controller.listSessions(fakeReq({ validatedQuery: { instructorId: 9 }, user: { role: 'INSTRUCTOR', personId: 5 } }), fakeRes()),
      403,
      'FORBIDDEN',
    );
  });
});

describe('getSession', () => {
  it('UC 2.45: answers 200 with the session and passes the id and the user', async () => {
    const session = { groupSessionId: 8, status: 'SCHEDULED', registrations: [] };
    let args;
    useFakes(service, { getSession: async (...a) => { args = a; return session; } });
    const res = fakeRes();
    await controller.getSession(fakeReq({ params: { groupSessionId: 8 }, user: admin }), res);
    assert.deepEqual(args, [8, admin]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: session });
  });

  it('UC 2.45: rejects an unknown or hidden session with 404 NOT_FOUND', async () => {
    useFakes(service, { getSession: async () => { throw notFound('groupSession'); } });
    await rejectsWith(controller.getSession(fakeReq({ params: { groupSessionId: 99 }, user: member }), fakeRes()), 404, 'NOT_FOUND');
  });

  it('UC 2.45: rejects a session of another branch with 403 BRANCH_SCOPE_VIOLATION', async () => {
    useFakes(service, { getSession: async () => { throw branchScopeViolation(); } });
    await rejectsWith(controller.getSession(fakeReq({ params: { groupSessionId: 8 }, user: manager }), fakeRes()), 403, 'BRANCH_SCOPE_VIOLATION');
  });
});

describe('createSession', () => {
  it('UC 2.10: answers 201 with the session and a Location header with the new groupSessionId', async () => {
    const session = { groupSessionId: 30, status: 'SCHEDULED' };
    let args;
    useFakes(service, { createSession: async (...a) => { args = a; return session; } });
    const res = fakeRes();
    const body = { groupClassId: 11, instructorId: 5, sessionDate: '2030-01-10', timeSlotId: 2, capacity: 15 };
    await controller.createSession(fakeReq({ baseUrl: '/api/v1/group-sessions', body, user: manager }), res);
    assert.deepEqual(args, [body, manager]);
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.Location, '/api/v1/group-sessions/30');
    assert.deepEqual(res.body, { data: session });
  });

  for (const code of ['INSTRUCTOR_NOT_ELIGIBLE', 'INSTRUCTOR_SLOT_TAKEN', 'SLOT_OUTSIDE_HOURS', 'SLOT_ALREADY_STARTED']) {
    it('UC 2.10: rejects with 409 ' + code + ' from the service', async () => {
      useFakes(service, { createSession: async () => { throw groupConflict(code); } });
      await rejectsWith(controller.createSession(fakeReq({ body: {}, user: manager }), fakeRes()), 409, code);
    });
  }

  it('UC 2.10: rejects a capacity above the branch maximum with 422 VALIDATION_ERROR', async () => {
    useFakes(service, { createSession: async () => { throw validation([{ field: 'capacity', code: 'OUT_OF_RANGE' }]); } });
    await rejectsWith(controller.createSession(fakeReq({ body: { capacity: 999 }, user: manager }), fakeRes()), 422, 'VALIDATION_ERROR');
  });
});

describe('reassign', () => {
  it('UC 2.10: answers 200 with the session and passes the id, body and user', async () => {
    const session = { groupSessionId: 8, instructor: { instructorId: 6 } };
    let args;
    useFakes(service, { reassign: async (...a) => { args = a; return session; } });
    const res = fakeRes();
    const body = { instructorId: 6 };
    await controller.reassign(fakeReq({ params: { groupSessionId: 8 }, body, user: manager }), res);
    assert.deepEqual(args, [8, body, manager]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: session });
  });

  for (const code of ['SESSION_STATE_INVALID', 'SLOT_ALREADY_STARTED', 'INSTRUCTOR_NOT_ELIGIBLE', 'INSTRUCTOR_SLOT_TAKEN']) {
    it('UC 2.10: rejects with 409 ' + code + ' from the service', async () => {
      useFakes(service, { reassign: async () => { throw groupConflict(code); } });
      await rejectsWith(controller.reassign(fakeReq({ params: { groupSessionId: 8 }, body: { instructorId: 6 }, user: manager }), fakeRes()), 409, code);
    });
  }

  it('UC 2.10: rejects an unknown session with 404 NOT_FOUND', async () => {
    useFakes(service, { reassign: async () => { throw notFound('groupSession'); } });
    await rejectsWith(controller.reassign(fakeReq({ params: { groupSessionId: 99 }, body: {}, user: admin }), fakeRes()), 404, 'NOT_FOUND');
  });
});

describe('cancelSession', () => {
  it('UC 2.10: answers 200 with the cancelled session and the count of cancelled registrations', async () => {
    const result = { groupSessionId: 8, status: 'CANCELLED', cancelledRegistrations: 3 };
    let args;
    useFakes(service, { cancelSession: async (...a) => { args = a; return result; } });
    const res = fakeRes();
    await controller.cancelSession(fakeReq({ params: { groupSessionId: 8 }, user: manager }), res);
    assert.deepEqual(args, [8, manager]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: result });
  });

  for (const code of ['SESSION_STATE_INVALID', 'SLOT_ALREADY_STARTED']) {
    it('UC 2.10: rejects with 409 ' + code + ' from the service', async () => {
      useFakes(service, { cancelSession: async () => { throw groupConflict(code); } });
      await rejectsWith(controller.cancelSession(fakeReq({ params: { groupSessionId: 8 }, user: manager }), fakeRes()), 409, code);
    });
  }

  it('UC 2.10: rejects a session of another branch with 403 BRANCH_SCOPE_VIOLATION', async () => {
    useFakes(service, { cancelSession: async () => { throw branchScopeViolation(); } });
    await rejectsWith(controller.cancelSession(fakeReq({ params: { groupSessionId: 8 }, user: manager }), fakeRes()), 403, 'BRANCH_SCOPE_VIOLATION');
  });
});

describe('completeSession', () => {
  it('UC 2.44: answers 200 with the completed session', async () => {
    const instructor = { role: 'INSTRUCTOR', personId: 5 };
    const session = { groupSessionId: 8, status: 'COMPLETED' };
    let args;
    useFakes(service, { completeSession: async (...a) => { args = a; return session; } });
    const res = fakeRes();
    await controller.completeSession(fakeReq({ params: { groupSessionId: 8 }, user: instructor }), res);
    assert.deepEqual(args, [8, instructor]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: session });
  });

  for (const code of ['SESSION_STATE_INVALID', 'SESSION_NOT_ENDED']) {
    it('UC 2.44: rejects with 409 ' + code + ' from the service', async () => {
      useFakes(service, { completeSession: async () => { throw groupConflict(code); } });
      await rejectsWith(controller.completeSession(fakeReq({ params: { groupSessionId: 8 }, user: manager }), fakeRes()), 409, code);
    });
  }

  it('UC 2.44: rejects a session of another instructor with 404 NOT_FOUND', async () => {
    useFakes(service, { completeSession: async () => { throw notFound('groupSession'); } });
    await rejectsWith(controller.completeSession(fakeReq({ params: { groupSessionId: 8 }, user: { role: 'INSTRUCTOR', personId: 6 } }), fakeRes()), 404, 'NOT_FOUND');
  });
});

describe('register', () => {
  it('UC 2.42: answers 201 with the registration and passes the id, body and member', async () => {
    const registration = { groupSessionId: 8, purchasedPackageId: 70, status: 'REGISTERED', freePlaces: 4 };
    let args;
    useFakes(service, { register: async (...a) => { args = a; return registration; } });
    const res = fakeRes();
    const body = { purchasedPackageId: 70 };
    await controller.register(fakeReq({ baseUrl: '/api/v1/group-sessions', params: { groupSessionId: 8 }, body, user: member }), res);
    assert.deepEqual(args, [8, body, member]);
    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.body, { data: registration });
  });

  it('UC 2.42: register sends no Location header because a registration has no URL of its own', async () => {
    useFakes(service, { register: async () => ({ groupSessionId: 8, purchasedPackageId: 70, status: 'REGISTERED', freePlaces: 0 }) });
    const res = fakeRes();
    await controller.register(fakeReq({ baseUrl: '/api/v1/group-sessions', params: { groupSessionId: 8 }, body: { purchasedPackageId: 70 }, user: member }), res);
    assert.equal(res.headers.Location, undefined);
  });

  for (const code of [
    'SESSION_STATE_INVALID',
    'SLOT_ALREADY_STARTED',
    'PACKAGE_NOT_VALID',
    'ALREADY_REGISTERED',
    'SESSION_FULL',
    'MEMBER_SLOT_OVERLAP',
    'MEMBER_ACCOUNT_DISABLED',
  ]) {
    it('UC 2.42: rejects with 409 ' + code + ' from the service', async () => {
      useFakes(service, { register: async () => { throw groupConflict(code); } });
      const res = fakeRes();
      await rejectsWith(controller.register(fakeReq({ params: { groupSessionId: 8 }, body: { purchasedPackageId: 70 }, user: member }), res), 409, code);
      assert.equal(res.statusCode, undefined);
    });
  }

  it('UC 2.42: rejects a package of another member with 404 NOT_FOUND', async () => {
    useFakes(service, { register: async () => { throw notFound('purchasedPackage'); } });
    await rejectsWith(controller.register(fakeReq({ params: { groupSessionId: 8 }, body: { purchasedPackageId: 71 }, user: member }), fakeRes()), 404, 'NOT_FOUND');
  });
});

describe('cancelRegistration', () => {
  it('UC 2.43: answers 200 with the cancelled registration and passes the id, body and member', async () => {
    const result = { groupSessionId: 8, purchasedPackageId: 70, status: 'CANCELLED', freePlaces: 5 };
    let args;
    useFakes(service, { cancelRegistration: async (...a) => { args = a; return result; } });
    const res = fakeRes();
    const body = { purchasedPackageId: 70 };
    await controller.cancelRegistration(fakeReq({ params: { groupSessionId: 8 }, body, user: member }), res);
    assert.deepEqual(args, [8, body, member]);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: result });
  });

  for (const code of ['SLOT_ALREADY_STARTED', 'NOT_REGISTERED']) {
    it('UC 2.43: rejects with 409 ' + code + ' from the service (GRP-11)', async () => {
      useFakes(service, { cancelRegistration: async () => { throw groupConflict(code); } });
      await rejectsWith(controller.cancelRegistration(fakeReq({ params: { groupSessionId: 8 }, body: { purchasedPackageId: 70 }, user: member }), fakeRes()), 409, code);
    });
  }

  it('UC 2.43: rejects an unknown session with 404 NOT_FOUND', async () => {
    useFakes(service, { cancelRegistration: async () => { throw notFound('groupSession'); } });
    await rejectsWith(controller.cancelRegistration(fakeReq({ params: { groupSessionId: 99 }, body: { purchasedPackageId: 70 }, user: member }), fakeRes()), 404, 'NOT_FOUND');
  });
});
