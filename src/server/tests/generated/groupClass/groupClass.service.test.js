'use strict';
const { describe, it, beforeEach, afterEach } = require('node:test');
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');

const unitOfWork = require('../../../src/db/unitOfWork');
const logger = require('../../../src/shared/logger');
const membershipRepository = require('../../../src/modules/membership/membership.repository');
const mailService = require('../../../src/modules/identity/mailService');
const repository = require('../../../src/modules/groupClass/groupClass.repository');
const service = require('../../../src/modules/groupClass/groupClass.service');

const TX = { fake: 'tx' };

const MEMBER = { role: 'MEMBER', personId: 100 };
const OTHER_MEMBER = { role: 'MEMBER', personId: 101 };
const ADMIN = { role: 'ADMIN', personId: 1 };
const MANAGER = { role: 'BRANCH_MANAGER', personId: 2, branchId: 1 };
const OTHER_MANAGER = { role: 'BRANCH_MANAGER', personId: 4, branchId: 2 };
const RECEPTIONIST = { role: 'RECEPTIONIST', personId: 3, branchId: 1 };
const INSTRUCTOR = { role: 'INSTRUCTOR', personId: 20, branchId: 1 };
const OTHER_INSTRUCTOR = { role: 'INSTRUCTOR', personId: 21, branchId: 1 };

function session(over) {
  return {
    groupSessionId: 7,
    status: 'SCHEDULED',
    hasStarted: false,
    hasEnded: false,
    sessionDate: '2026-12-20',
    timeSlot: { timeSlotId: 3, startTime: '18:00', endTime: '19:00' },
    branch: { branchId: 1 },
    instructor: { instructorId: 20 },
    groupClass: { groupClassId: 5, className: 'Yoga' },
    capacity: 10,
    freePlaces: 4,
    myRegistrationStatus: 'REGISTERED',
    myPurchasedPackageId: 90,
    ...over,
  };
}

function instructorRow(over) {
  return {
    Role: 'Instructor',
    Status: 'Working',
    BranchID: 1,
    OpenTime: '06:00:00',
    CloseTime: '22:00:00',
    MaxCapacity: 30,
    ...over,
  };
}

function slotRow(over) {
  return { StartTime: '18:00:00', EndTime: '19:00:00', HasStarted: false, ...over };
}

function packageRow(over) {
  return {
    purchasedPackageId: 90,
    member: { memberId: 100 },
    package: { packageType: 'GROUP_CLASS' },
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    ...over,
  };
}

let txOptions;

// Every repository function fails unless the test gives a fake, so no test can reach a database.
function setup({ repo = {}, packages = {}, mail = {} } = {}) {
  const guards = {};
  for (const name of Object.keys(repository)) {
    if (typeof repository[name] === 'function') {
      guards[name] = async () => {
        throw new Error('unexpected call of repository.' + name);
      };
    }
  }
  useFakes(repository, { ...guards, ...repo });
  useFakes(membershipRepository, {
    findById: async () => {
      throw new Error('unexpected call of membershipRepository.findById');
    },
    ...packages,
  });
  useFakes(mailService, { sendGroupSessionCancelled: async () => {}, ...mail });
  useFakes(logger, { error: () => {} });
}

function argsOf(fn, index = 0) {
  return fn.mock.calls[index].arguments;
}

async function caught(promise) {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error('expected a rejection');
}

async function flushMicrotasks() {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

beforeEach(() => {
  txOptions = [];
  useFakes(unitOfWork, {
    withTransaction: async (work, options) => {
      txOptions.push(options);
      return fakeTransaction(work);
    },
  });
});

afterEach(() => {
  restoreFakes();
});

// ---------- Categories ----------

describe('listCategories', () => {
  it('UC 2.46: listCategories returns the categories of the repository without a transaction', async () => {
    const rows = [{ groupClassCategoryId: 1, categoryName: 'Yoga' }];
    setup({ repo: { listCategories: async () => rows } });
    assert.deepEqual(await service.listCategories(), rows);
    assert.deepEqual(argsOf(repository.listCategories), [null]);
  });
});

describe('createCategory', () => {
  it('UC 2.46: createCategory inserts the category and returns only its id and name', async () => {
    setup({
      repo: {
        categoryNameTaken: async () => false,
        insertCategory: async () => 4,
        findCategory: async () => ({ groupClassCategoryId: 4, categoryName: 'Yoga', classCount: 0 }),
      },
    });
    const result = await service.createCategory({ categoryName: 'Yoga' });
    assert.deepEqual(result, { groupClassCategoryId: 4, categoryName: 'Yoga' });
    assert.deepEqual(argsOf(repository.categoryNameTaken), [TX, 'Yoga', null]);
    assert.deepEqual(argsOf(repository.insertCategory), [TX, 'Yoga']);
    assert.deepEqual(argsOf(repository.findCategory), [TX, 4]);
  });

  it('UC 2.46: createCategory rejects a name that is already used with 409 DUPLICATE_VALUE', async () => {
    setup({ repo: { categoryNameTaken: async () => true } });
    await rejectsWith(service.createCategory({ categoryName: 'Yoga' }), 409, 'DUPLICATE_VALUE');
    assert.equal(repository.insertCategory.mock.calls.length, 0);
  });

  it('UC 2.46: createCategory turns a unique index violation into 409 DUPLICATE_VALUE', async () => {
    setup({
      repo: {
        categoryNameTaken: async () => false,
        insertCategory: async () => {
          throw dbError(2627);
        },
      },
    });
    await rejectsWith(service.createCategory({ categoryName: 'Yoga' }), 409, 'DUPLICATE_VALUE');
  });
});

describe('renameCategory', () => {
  it('UC 2.46: renameCategory renames the category and returns the new name', async () => {
    let name = 'Yoga';
    setup({
      repo: {
        findCategory: async () => ({ groupClassCategoryId: 4, categoryName: name, classCount: 2 }),
        categoryNameTaken: async () => false,
        renameCategory: async (tx, id, newName) => {
          name = newName;
          return true;
        },
      },
    });
    const result = await service.renameCategory(4, { categoryName: 'Pilates' });
    assert.deepEqual(result, { groupClassCategoryId: 4, categoryName: 'Pilates' });
    assert.deepEqual(argsOf(repository.categoryNameTaken), [TX, 'Pilates', 4]);
    assert.deepEqual(argsOf(repository.renameCategory), [TX, 4, 'Pilates']);
  });

  it('UC 2.46: renameCategory rejects an unknown category with 404 NOT_FOUND', async () => {
    setup({ repo: { findCategory: async () => null } });
    const err = await caught(service.renameCategory(4, { categoryName: 'Pilates' }));
    assert.equal(err.status, 404);
    assert.equal(err.code, 'NOT_FOUND');
    assert.deepEqual(err.details, [{ resource: 'groupClassCategory' }]);
  });

  it('UC 2.46: renameCategory rejects a name used by another category with 409 DUPLICATE_VALUE', async () => {
    setup({
      repo: {
        findCategory: async () => ({ groupClassCategoryId: 4, categoryName: 'Yoga' }),
        categoryNameTaken: async () => true,
      },
    });
    await rejectsWith(service.renameCategory(4, { categoryName: 'Pilates' }), 409, 'DUPLICATE_VALUE');
    assert.equal(repository.renameCategory.mock.calls.length, 0);
  });

  it('UC 2.46: renameCategory turns a unique index violation into 409 DUPLICATE_VALUE', async () => {
    setup({
      repo: {
        findCategory: async () => ({ groupClassCategoryId: 4, categoryName: 'Yoga' }),
        categoryNameTaken: async () => false,
        renameCategory: async () => {
          throw dbError(2601);
        },
      },
    });
    await rejectsWith(service.renameCategory(4, { categoryName: 'Pilates' }), 409, 'DUPLICATE_VALUE');
  });
});

describe('deleteCategory', () => {
  it('UC 2.46: deleteCategory deletes a category without classes', async () => {
    setup({
      repo: {
        findCategory: async () => ({ groupClassCategoryId: 4, categoryName: 'Yoga', classCount: 0 }),
        deleteCategory: async () => true,
      },
    });
    assert.equal(await service.deleteCategory(4), undefined);
    assert.deepEqual(argsOf(repository.deleteCategory), [TX, 4]);
  });

  it('UC 2.46: deleteCategory rejects an unknown category with 404 NOT_FOUND', async () => {
    setup({ repo: { findCategory: async () => null } });
    await rejectsWith(service.deleteCategory(4), 404, 'NOT_FOUND');
  });

  it('UC 2.46: deleteCategory keeps a category that has classes with 409 IN_USE (GRP-02)', async () => {
    setup({ repo: { findCategory: async () => ({ groupClassCategoryId: 4, classCount: 1 }) } });
    await rejectsWith(service.deleteCategory(4), 409, 'IN_USE');
    assert.equal(repository.deleteCategory.mock.calls.length, 0);
  });

  it('UC 2.46: deleteCategory answers 409 IN_USE when no row was deleted', async () => {
    setup({
      repo: {
        findCategory: async () => ({ groupClassCategoryId: 4, classCount: 0 }),
        deleteCategory: async () => false,
      },
    });
    await rejectsWith(service.deleteCategory(4), 409, 'IN_USE');
  });

  it('UC 2.46: deleteCategory turns a foreign key violation into 409 IN_USE', async () => {
    setup({
      repo: {
        findCategory: async () => ({ groupClassCategoryId: 4, classCount: 0 }),
        deleteCategory: async () => {
          throw dbError(547);
        },
      },
    });
    await rejectsWith(service.deleteCategory(4), 409, 'IN_USE');
  });
});

// ---------- Classes ----------

describe('createClass', () => {
  const body = { className: 'Morning Yoga', groupClassCategoryId: 4 };
  const category = { groupClassId: 0, groupClassCategoryId: 4, categoryName: 'Yoga' };

  it('UC 2.46: createClass inserts the class and returns its id, name and category', async () => {
    setup({
      repo: {
        findCategory: async () => category,
        classNameTaken: async () => false,
        insertClass: async () => 9,
        findClass: async () => ({
          groupClassId: 9,
          className: 'Morning Yoga',
          category: { groupClassCategoryId: 4, categoryName: 'Yoga' },
          sessionCount: 0,
        }),
      },
    });
    const result = await service.createClass(body);
    assert.deepEqual(result, {
      groupClassId: 9,
      className: 'Morning Yoga',
      category: { groupClassCategoryId: 4, categoryName: 'Yoga' },
    });
    assert.deepEqual(argsOf(repository.findCategory), [TX, 4]);
    assert.deepEqual(argsOf(repository.classNameTaken), [TX, 'Morning Yoga', null]);
    assert.deepEqual(argsOf(repository.insertClass), [TX, body]);
    assert.deepEqual(argsOf(repository.findClass), [TX, 9]);
  });

  it('UC 2.46: createClass rejects an unknown category with 422 on the field groupClassCategoryId', async () => {
    setup({ repo: { findCategory: async () => null } });
    const err = await caught(service.createClass(body));
    assert.equal(err.status, 422);
    assert.equal(err.code, 'VALIDATION_ERROR');
    assert.equal(err.details[0].field, 'groupClassCategoryId');
    assert.equal(err.details[0].code, 'NOT_FOUND');
  });

  it('UC 2.46: createClass rejects a class name that is already used with 409 DUPLICATE_VALUE', async () => {
    setup({ repo: { findCategory: async () => category, classNameTaken: async () => true } });
    await rejectsWith(service.createClass(body), 409, 'DUPLICATE_VALUE');
    assert.equal(repository.insertClass.mock.calls.length, 0);
  });

  it('UC 2.46: createClass turns a unique index violation into 409 DUPLICATE_VALUE', async () => {
    setup({
      repo: {
        findCategory: async () => category,
        classNameTaken: async () => false,
        insertClass: async () => {
          throw dbError(2627);
        },
      },
    });
    await rejectsWith(service.createClass(body), 409, 'DUPLICATE_VALUE');
  });
});

describe('updateClass', () => {
  const current = {
    groupClassId: 9,
    className: 'Morning Yoga',
    category: { groupClassCategoryId: 4, categoryName: 'Yoga' },
    sessionCount: 3,
  };

  it('UC 2.46: updateClass keeps the current category when only the name changes', async () => {
    setup({
      repo: {
        findClass: async () => current,
        findCategory: async () => ({ groupClassCategoryId: 4 }),
        classNameTaken: async () => false,
        updateClass: async () => true,
      },
    });
    const result = await service.updateClass(9, { className: 'Evening Yoga' });
    assert.deepEqual(argsOf(repository.updateClass), [TX, 9, { className: 'Evening Yoga', groupClassCategoryId: 4 }]);
    assert.deepEqual(argsOf(repository.classNameTaken), [TX, 'Evening Yoga', 9]);
    assert.deepEqual(result, { groupClassId: 9, className: 'Morning Yoga', category: current.category });
  });

  it('UC 2.46: updateClass keeps the current name when only the category changes', async () => {
    setup({
      repo: {
        findClass: async () => current,
        findCategory: async () => ({ groupClassCategoryId: 6 }),
        classNameTaken: async () => false,
        updateClass: async () => true,
      },
    });
    await service.updateClass(9, { groupClassCategoryId: 6 });
    assert.deepEqual(argsOf(repository.findCategory), [TX, 6]);
    assert.deepEqual(argsOf(repository.updateClass), [TX, 9, { className: 'Morning Yoga', groupClassCategoryId: 6 }]);
  });

  it('UC 2.46: updateClass rejects an unknown class with 404 NOT_FOUND', async () => {
    setup({ repo: { findClass: async () => null } });
    const err = await caught(service.updateClass(9, { className: 'X' }));
    assert.equal(err.status, 404);
    assert.equal(err.code, 'NOT_FOUND');
    assert.deepEqual(err.details, [{ resource: 'groupClass' }]);
  });

  it('UC 2.46: updateClass rejects an unknown category with 422 VALIDATION_ERROR', async () => {
    setup({ repo: { findClass: async () => current, findCategory: async () => null } });
    await rejectsWith(service.updateClass(9, { groupClassCategoryId: 99 }), 422, 'VALIDATION_ERROR');
    assert.equal(repository.updateClass.mock.calls.length, 0);
  });

  it('UC 2.46: updateClass rejects a name used by another class with 409 DUPLICATE_VALUE', async () => {
    setup({
      repo: {
        findClass: async () => current,
        findCategory: async () => ({ groupClassCategoryId: 4 }),
        classNameTaken: async () => true,
      },
    });
    await rejectsWith(service.updateClass(9, { className: 'Pilates' }), 409, 'DUPLICATE_VALUE');
    assert.equal(repository.updateClass.mock.calls.length, 0);
  });
});

describe('deleteClass', () => {
  it('UC 2.46: deleteClass deletes a class without sessions', async () => {
    setup({
      repo: { findClass: async () => ({ groupClassId: 9, sessionCount: 0 }), deleteClass: async () => true },
    });
    assert.equal(await service.deleteClass(9), undefined);
    assert.deepEqual(argsOf(repository.deleteClass), [TX, 9]);
  });

  it('UC 2.46: deleteClass rejects an unknown class with 404 NOT_FOUND', async () => {
    setup({ repo: { findClass: async () => null } });
    await rejectsWith(service.deleteClass(9), 404, 'NOT_FOUND');
  });

  it('UC 2.46: deleteClass keeps a class that has sessions with 409 IN_USE (GRP-02)', async () => {
    setup({ repo: { findClass: async () => ({ groupClassId: 9, sessionCount: 2 }) } });
    await rejectsWith(service.deleteClass(9), 409, 'IN_USE');
    assert.equal(repository.deleteClass.mock.calls.length, 0);
  });

  it('UC 2.46: deleteClass answers 409 IN_USE when no row was deleted', async () => {
    setup({
      repo: { findClass: async () => ({ groupClassId: 9, sessionCount: 0 }), deleteClass: async () => false },
    });
    await rejectsWith(service.deleteClass(9), 409, 'IN_USE');
  });

  it('UC 2.46: deleteClass turns a foreign key violation into 409 IN_USE', async () => {
    setup({
      repo: {
        findClass: async () => ({ groupClassId: 9, sessionCount: 0 }),
        deleteClass: async () => {
          throw dbError(547);
        },
      },
    });
    await rejectsWith(service.deleteClass(9), 409, 'IN_USE');
  });
});

// ---------- Timetable ----------

describe('listSessions', () => {
  const page = { page: 2, pageSize: 10 };

  function listFake(items, totalItems) {
    return { listSessions: async () => ({ items: items, totalItems: totalItems }) };
  }

  it('UC 2.45: listSessions gives a member the whole timetable with their own registration status', async () => {
    setup({ repo: listFake([session()], 25) });
    const result = await service.listSessions({ ...page, mine: true }, MEMBER);
    const [executor, filters, paging] = argsOf(repository.listSessions);
    assert.equal(executor, null);
    assert.equal(filters.memberId, 100);
    assert.equal(filters.mine, true);
    assert.equal(filters.branchId, undefined);
    assert.deepEqual(paging, { offset: 10, limit: 10 });
    assert.equal(result.data[0].myRegistrationStatus, 'REGISTERED');
    assert.equal(result.data[0].myPurchasedPackageId, 90);
    assert.deepEqual(result.meta, { page: 2, pageSize: 10, totalItems: 25, totalPages: 3 });
  });

  it('UC 2.45: listSessions hides the registration fields from staff and ignores the mine filter', async () => {
    setup({ repo: listFake([session()], 1) });
    const result = await service.listSessions({ ...page, mine: true, branchId: 5 }, ADMIN);
    const filters = argsOf(repository.listSessions)[1];
    assert.equal(filters.mine, false);
    assert.equal(filters.memberId, undefined);
    assert.equal(filters.branchId, 5);
    assert.equal(result.data[0].myRegistrationStatus, undefined);
    assert.equal(result.data[0].myPurchasedPackageId, undefined);
    assert.equal(result.data[0].groupSessionId, 7);
  });

  it('UC 2.45: listSessions limits an Instructor to their own sessions', async () => {
    setup({ repo: listFake([], 0) });
    const result = await service.listSessions({ ...page }, INSTRUCTOR);
    assert.equal(argsOf(repository.listSessions)[1].instructorId, 20);
    assert.deepEqual(result.meta, { page: 2, pageSize: 10, totalItems: 0, totalPages: 1 });
  });

  it('UC 2.45: listSessions accepts an Instructor asking for their own id', async () => {
    setup({ repo: listFake([], 0) });
    await service.listSessions({ ...page, instructorId: 20 }, INSTRUCTOR);
    assert.equal(argsOf(repository.listSessions)[1].instructorId, 20);
  });

  it('UC 2.45: listSessions rejects an Instructor asking for another instructor with 403 FORBIDDEN', async () => {
    setup({ repo: listFake([], 0) });
    await rejectsWith(service.listSessions({ ...page, instructorId: 21 }, INSTRUCTOR), 403, 'FORBIDDEN');
    assert.equal(repository.listSessions.mock.calls.length, 0);
  });

  it('UC 2.45: listSessions limits a Receptionist to the sessions of their branch', async () => {
    setup({ repo: listFake([], 0) });
    await service.listSessions({ ...page }, RECEPTIONIST);
    assert.equal(argsOf(repository.listSessions)[1].branchId, 1);
  });

  it('UC 2.45: listSessions rejects a Branch Manager asking for another branch with 403 BRANCH_SCOPE_VIOLATION', async () => {
    setup({ repo: listFake([], 0) });
    await rejectsWith(service.listSessions({ ...page, branchId: 2 }, MANAGER), 403, 'BRANCH_SCOPE_VIOLATION');
  });

  it('UC 2.45: listSessions rejects a Receptionist asking for another branch with 403 BRANCH_SCOPE_VIOLATION', async () => {
    setup({ repo: listFake([], 0) });
    await rejectsWith(service.listSessions({ ...page, branchId: 2 }, RECEPTIONIST), 403, 'BRANCH_SCOPE_VIOLATION');
  });
});

describe('getSession', () => {
  const registrations = [{ memberId: 100, status: 'REGISTERED' }];

  it('UC 2.45: getSession gives a member the session with their status and without the registrations', async () => {
    setup({ repo: { findSession: async () => session({ branch: { branchId: 2 } }) } });
    const result = await service.getSession(7, MEMBER);
    assert.deepEqual(argsOf(repository.findSession), [null, 7, false, 100]);
    assert.equal(result.myRegistrationStatus, 'REGISTERED');
    assert.equal(result.registrations, undefined);
    assert.equal(repository.findRegistrations.mock.calls.length, 0);
  });

  it('UC 2.45: getSession rejects an unknown session with 404 NOT_FOUND', async () => {
    setup({ repo: { findSession: async () => null } });
    const err = await caught(service.getSession(7, MEMBER));
    assert.equal(err.status, 404);
    assert.equal(err.code, 'NOT_FOUND');
    assert.deepEqual(err.details, [{ resource: 'groupSession' }]);
  });

  it('UC 2.45: getSession shows only the Registered members while the session is Scheduled', async () => {
    setup({ repo: { findSession: async () => session(), findRegistrations: async () => registrations } });
    const result = await service.getSession(7, MANAGER);
    assert.deepEqual(argsOf(repository.findSession), [null, 7, false, null]);
    assert.deepEqual(argsOf(repository.findRegistrations), [null, 7, true]);
    assert.deepEqual(result.registrations, registrations);
    assert.equal(result.myRegistrationStatus, undefined);
    assert.equal(result.myPurchasedPackageId, undefined);
  });

  it('UC 2.45: getSession shows every participation after the session is Completed', async () => {
    setup({
      repo: { findSession: async () => session({ status: 'COMPLETED' }), findRegistrations: async () => registrations },
    });
    await service.getSession(7, INSTRUCTOR);
    assert.deepEqual(argsOf(repository.findRegistrations), [null, 7, false]);
  });

  it('UC 2.45: getSession lets the Admin see a session of any branch', async () => {
    setup({
      repo: { findSession: async () => session({ branch: { branchId: 9 } }), findRegistrations: async () => [] },
    });
    const result = await service.getSession(7, ADMIN);
    assert.deepEqual(result.registrations, []);
  });

  it('UC 2.45: getSession hides the session of another instructor with 404 NOT_FOUND', async () => {
    setup({ repo: { findSession: async () => session() } });
    await rejectsWith(service.getSession(7, OTHER_INSTRUCTOR), 404, 'NOT_FOUND');
  });

  it('UC 2.45: getSession rejects a Branch Manager of another branch with 403 BRANCH_SCOPE_VIOLATION', async () => {
    setup({ repo: { findSession: async () => session() } });
    await rejectsWith(service.getSession(7, OTHER_MANAGER), 403, 'BRANCH_SCOPE_VIOLATION');
  });

  it('UC 2.45: getSession rejects a Receptionist when the session has no branch with 403 BRANCH_SCOPE_VIOLATION', async () => {
    setup({ repo: { findSession: async () => session({ branch: null }) } });
    await rejectsWith(service.getSession(7, RECEPTIONIST), 403, 'BRANCH_SCOPE_VIOLATION');
  });
});

// ---------- Sessions of a branch ----------

describe('createSession', () => {
  const body = { groupClassId: 5, timeSlotId: 3, sessionDate: '2026-12-20', instructorId: 20, capacity: 10 };

  function createFakes(over) {
    return {
      findClass: async () => ({ groupClassId: 5, className: 'Yoga' }),
      findTimeSlotOn: async () => slotRow(),
      findInstructorOn: async () => instructorRow(),
      instructorSlotTaken: async () => false,
      insertSession: async () => 7,
      findSession: async () => session(),
      ...over,
    };
  }

  it('UC 2.10: createSession inserts the session in a SERIALIZABLE transaction and returns it for staff', async () => {
    setup({ repo: createFakes() });
    const result = await service.createSession(body, MANAGER);
    assert.deepEqual(txOptions, [{ isolation: 'SERIALIZABLE' }]);
    assert.deepEqual(argsOf(repository.findClass), [TX, 5]);
    assert.deepEqual(argsOf(repository.findTimeSlotOn), [TX, 3, '2026-12-20']);
    assert.deepEqual(argsOf(repository.findInstructorOn), [TX, 20, '2026-12-20']);
    assert.deepEqual(argsOf(repository.instructorSlotTaken), [TX, 20, '2026-12-20', 3, null]);
    assert.deepEqual(argsOf(repository.insertSession), [TX, body]);
    assert.deepEqual(argsOf(repository.findSession), [TX, 7, false, null]);
    assert.equal(result.groupSessionId, 7);
    assert.equal(result.myRegistrationStatus, undefined);
  });

  it('UC 2.10: createSession accepts a capacity equal to the maximum capacity of the branch', async () => {
    setup({ repo: createFakes() });
    await service.createSession({ ...body, capacity: 30 }, ADMIN);
    assert.equal(repository.insertSession.mock.calls.length, 1);
  });

  it('UC 2.10: createSession accepts a slot that fills the opening hours exactly', async () => {
    setup({
      repo: createFakes({ findTimeSlotOn: async () => slotRow({ StartTime: '06:00:00', EndTime: '22:00:00' }) }),
    });
    await service.createSession(body, ADMIN);
    assert.equal(repository.insertSession.mock.calls.length, 1);
  });

  it('UC 2.10: createSession lets the Admin choose an instructor of any branch', async () => {
    setup({ repo: createFakes({ findInstructorOn: async () => instructorRow({ BranchID: 9 }) }) });
    await service.createSession(body, ADMIN);
    assert.equal(repository.insertSession.mock.calls.length, 1);
  });

  it('UC 2.10: createSession rejects an unknown class with 422 on the field groupClassId', async () => {
    setup({ repo: createFakes({ findClass: async () => null }) });
    const err = await caught(service.createSession(body, MANAGER));
    assert.equal(err.status, 422);
    assert.equal(err.code, 'VALIDATION_ERROR');
    assert.equal(err.details[0].field, 'groupClassId');
    assert.equal(err.details[0].code, 'NOT_FOUND');
  });

  it('UC 2.10: createSession rejects an unknown time slot with 422 on the field timeSlotId', async () => {
    setup({ repo: createFakes({ findTimeSlotOn: async () => null }) });
    const err = await caught(service.createSession(body, MANAGER));
    assert.equal(err.status, 422);
    assert.equal(err.code, 'VALIDATION_ERROR');
    assert.equal(err.details[0].field, 'timeSlotId');
  });

  it('UC 2.10: createSession rejects a slot that has already started with 409 SLOT_ALREADY_STARTED', async () => {
    setup({ repo: createFakes({ findTimeSlotOn: async () => slotRow({ HasStarted: true }) }) });
    await rejectsWith(service.createSession(body, MANAGER), 409, 'SLOT_ALREADY_STARTED');
  });

  const notEligible = [
    ['no assignment on the date', null],
    ['a person who is not an Instructor', instructorRow({ Role: 'PersonalTrainer' })],
    ['an Instructor who is not Working', instructorRow({ Status: 'Resigned' })],
    ['an Instructor without a branch', instructorRow({ BranchID: null })],
  ];
  for (const [label, row] of notEligible) {
    it('UC 2.10: createSession rejects ' + label + ' with 409 INSTRUCTOR_NOT_ELIGIBLE (GRP-03)', async () => {
      setup({ repo: createFakes({ findInstructorOn: async () => row }) });
      await rejectsWith(service.createSession(body, MANAGER), 409, 'INSTRUCTOR_NOT_ELIGIBLE');
    });
  }

  it('UC 2.10: createSession rejects an instructor of another branch for a Branch Manager with 409 INSTRUCTOR_NOT_ELIGIBLE', async () => {
    setup({ repo: createFakes({ findInstructorOn: async () => instructorRow({ BranchID: 2 }) }) });
    await rejectsWith(service.createSession(body, MANAGER), 409, 'INSTRUCTOR_NOT_ELIGIBLE');
  });

  it('UC 2.10: createSession rejects a slot that starts before opening with 409 SLOT_OUTSIDE_HOURS', async () => {
    setup({ repo: createFakes({ findTimeSlotOn: async () => slotRow({ StartTime: '05:00:00', EndTime: '06:00:00' }) }) });
    await rejectsWith(service.createSession(body, MANAGER), 409, 'SLOT_OUTSIDE_HOURS');
  });

  it('UC 2.10: createSession rejects a slot that ends after closing with 409 SLOT_OUTSIDE_HOURS', async () => {
    setup({ repo: createFakes({ findTimeSlotOn: async () => slotRow({ StartTime: '21:30:00', EndTime: '22:30:00' }) }) });
    await rejectsWith(service.createSession(body, MANAGER), 409, 'SLOT_OUTSIDE_HOURS');
  });

  it('UC 2.10: createSession rejects a capacity above the maximum of the branch with 422 OUT_OF_RANGE', async () => {
    setup({ repo: createFakes() });
    const err = await caught(service.createSession({ ...body, capacity: 31 }, MANAGER));
    assert.equal(err.status, 422);
    assert.equal(err.code, 'VALIDATION_ERROR');
    assert.equal(err.details[0].field, 'capacity');
    assert.equal(err.details[0].code, 'OUT_OF_RANGE');
    assert.ok(err.details[0].message.en.includes('(30)'));
    assert.equal(repository.insertSession.mock.calls.length, 0);
  });

  it('UC 2.10: createSession rejects an instructor who already teaches in the slot with 409 INSTRUCTOR_SLOT_TAKEN', async () => {
    setup({ repo: createFakes({ instructorSlotTaken: async () => true }) });
    await rejectsWith(service.createSession(body, MANAGER), 409, 'INSTRUCTOR_SLOT_TAKEN');
    assert.equal(repository.insertSession.mock.calls.length, 0);
  });

  const dbCases = [
    [2601, 409, 'INSTRUCTOR_SLOT_TAKEN'],
    [2627, 409, 'INSTRUCTOR_SLOT_TAKEN'],
    [50087, 409, 'INSTRUCTOR_NOT_ELIGIBLE'],
    [50088, 409, 'SLOT_OUTSIDE_HOURS'],
    [50090, 409, 'SESSION_STATE_INVALID'],
    [50089, 422, 'VALIDATION_ERROR'],
    [1205, 503, 'SERVICE_UNAVAILABLE'],
  ];
  for (const [number, status, code] of dbCases) {
    it('UC 2.10: createSession turns SQL error ' + number + ' into ' + status + ' ' + code, async () => {
      setup({
        repo: createFakes({
          insertSession: async () => {
            throw dbError(number);
          },
        }),
      });
      await rejectsWith(service.createSession(body, MANAGER), status, code);
    });
  }

  it('UC 2.10: createSession reports the capacity trigger error on the field capacity', async () => {
    setup({
      repo: createFakes({
        insertSession: async () => {
          throw dbError(50089);
        },
      }),
    });
    const err = await caught(service.createSession(body, MANAGER));
    assert.equal(err.details[0].field, 'capacity');
    assert.equal(err.details[0].code, 'OUT_OF_RANGE');
  });
});

describe('reassign', () => {
  function reassignFakes(over) {
    return {
      findSession: async (tx, id, lock) => (lock ? session() : session({ instructor: { instructorId: 21 } })),
      findInstructorOn: async () => instructorRow(),
      instructorSlotTaken: async () => false,
      setInstructor: async () => true,
      ...over,
    };
  }

  it('UC 2.10: reassign sets the new instructor in a SERIALIZABLE transaction', async () => {
    setup({ repo: reassignFakes() });
    const result = await service.reassign(7, { instructorId: 21 }, MANAGER);
    assert.deepEqual(txOptions, [{ isolation: 'SERIALIZABLE' }]);
    assert.deepEqual(argsOf(repository.findSession, 0), [TX, 7, true, null]);
    assert.deepEqual(argsOf(repository.findInstructorOn), [TX, 21, '2026-12-20']);
    assert.deepEqual(argsOf(repository.instructorSlotTaken), [TX, 21, '2026-12-20', 3, 7]);
    assert.deepEqual(argsOf(repository.setInstructor), [TX, 7, 21]);
    assert.deepEqual(argsOf(repository.findSession, 1), [TX, 7, false, null]);
    assert.equal(result.instructor.instructorId, 21);
    assert.equal(result.myRegistrationStatus, undefined);
  });

  it('UC 2.10: reassign rejects an unknown session with 404 NOT_FOUND', async () => {
    setup({ repo: reassignFakes({ findSession: async () => null }) });
    await rejectsWith(service.reassign(7, { instructorId: 21 }, MANAGER), 404, 'NOT_FOUND');
  });

  it('UC 2.10: reassign rejects a Branch Manager of another branch with 403 BRANCH_SCOPE_VIOLATION', async () => {
    setup({ repo: reassignFakes() });
    await rejectsWith(service.reassign(7, { instructorId: 21 }, OTHER_MANAGER), 403, 'BRANCH_SCOPE_VIOLATION');
  });

  it('UC 2.10: reassign rejects a session that is not Scheduled with 409 SESSION_STATE_INVALID', async () => {
    setup({ repo: reassignFakes({ findSession: async () => session({ status: 'CANCELLED' }) }) });
    await rejectsWith(service.reassign(7, { instructorId: 21 }, MANAGER), 409, 'SESSION_STATE_INVALID');
  });

  it('UC 2.10: reassign rejects a session that has started with 409 SLOT_ALREADY_STARTED', async () => {
    setup({ repo: reassignFakes({ findSession: async () => session({ hasStarted: true }) }) });
    await rejectsWith(service.reassign(7, { instructorId: 21 }, MANAGER), 409, 'SLOT_ALREADY_STARTED');
  });

  it('UC 2.10: reassign rejects an instructor of another branch than the session, even for the Admin', async () => {
    setup({ repo: reassignFakes({ findInstructorOn: async () => instructorRow({ BranchID: 2 }) }) });
    await rejectsWith(service.reassign(7, { instructorId: 21 }, ADMIN), 409, 'INSTRUCTOR_NOT_ELIGIBLE');
  });

  it('UC 2.10: reassign rejects an instructor who is not working with 409 INSTRUCTOR_NOT_ELIGIBLE', async () => {
    setup({ repo: reassignFakes({ findInstructorOn: async () => instructorRow({ Status: 'OnLeave' }) }) });
    await rejectsWith(service.reassign(7, { instructorId: 21 }, MANAGER), 409, 'INSTRUCTOR_NOT_ELIGIBLE');
  });

  it('UC 2.10: reassign rejects an instructor busy in the slot with 409 INSTRUCTOR_SLOT_TAKEN', async () => {
    setup({ repo: reassignFakes({ instructorSlotTaken: async () => true }) });
    await rejectsWith(service.reassign(7, { instructorId: 21 }, MANAGER), 409, 'INSTRUCTOR_SLOT_TAKEN');
    assert.equal(repository.setInstructor.mock.calls.length, 0);
  });

  it('UC 2.10: reassign answers 409 SESSION_STATE_INVALID when the update changed no row', async () => {
    setup({ repo: reassignFakes({ setInstructor: async () => false }) });
    await rejectsWith(service.reassign(7, { instructorId: 21 }, MANAGER), 409, 'SESSION_STATE_INVALID');
  });

  it('UC 2.10: reassign turns a unique index violation into 409 INSTRUCTOR_SLOT_TAKEN', async () => {
    setup({
      repo: reassignFakes({
        setInstructor: async () => {
          throw dbError(2601);
        },
      }),
    });
    await rejectsWith(service.reassign(7, { instructorId: 21 }, MANAGER), 409, 'INSTRUCTOR_SLOT_TAKEN');
  });
});

describe('cancelSession', () => {
  const contacts = [
    { email: 'a@example.test', fullName: 'An' },
    { email: 'b@example.test', fullName: 'Binh' },
  ];

  function cancelFakes(over) {
    return {
      findSession: async (tx, id, lock) => (lock ? session() : session({ status: 'CANCELLED' })),
      findRegisteredContacts: async () => contacts,
      cancelSession: async () => true,
      ...over,
    };
  }

  it('UC 2.10: cancelSession cancels the session, counts the registrations and emails each member', async () => {
    setup({ repo: cancelFakes() });
    const result = await service.cancelSession(7, MANAGER);
    assert.deepEqual(txOptions, [undefined]);
    assert.deepEqual(argsOf(repository.findSession, 0), [TX, 7, true, null]);
    assert.deepEqual(argsOf(repository.findRegisteredContacts), [TX, 7]);
    assert.deepEqual(argsOf(repository.cancelSession), [TX, 7]);
    assert.equal(result.status, 'CANCELLED');
    assert.equal(result.cancelledRegistrations, 2);
    assert.equal(result.myRegistrationStatus, undefined);
    assert.equal(mailService.sendGroupSessionCancelled.mock.calls.length, 2);
    assert.deepEqual(argsOf(mailService.sendGroupSessionCancelled, 0), [
      { to: 'a@example.test', fullName: 'An', className: 'Yoga', date: '2026-12-20', startTime: '18:00', endTime: '19:00' },
    ]);
    assert.equal(argsOf(mailService.sendGroupSessionCancelled, 1)[0].to, 'b@example.test');
  });

  it('UC 2.10: cancelSession sends no email when nobody is registered', async () => {
    setup({ repo: cancelFakes({ findRegisteredContacts: async () => [] }) });
    const result = await service.cancelSession(7, ADMIN);
    assert.equal(result.cancelledRegistrations, 0);
    assert.equal(mailService.sendGroupSessionCancelled.mock.calls.length, 0);
  });

  it('UC 2.10: cancelSession keeps the cancellation and logs the error when an email fails (Table 29)', async () => {
    setup({
      repo: cancelFakes({ findRegisteredContacts: async () => [contacts[0]] }),
      mail: {
        sendGroupSessionCancelled: async () => {
          throw new Error('mail down');
        },
      },
    });
    const result = await service.cancelSession(7, MANAGER);
    assert.equal(result.cancelledRegistrations, 1);
    await flushMicrotasks();
    assert.equal(logger.error.mock.calls.length, 1);
    assert.equal(argsOf(logger.error)[0].groupSessionId, 7);
  });

  it('UC 2.10: cancelSession rejects an unknown session with 404 NOT_FOUND', async () => {
    setup({ repo: cancelFakes({ findSession: async () => null }) });
    await rejectsWith(service.cancelSession(7, MANAGER), 404, 'NOT_FOUND');
  });

  it('UC 2.10: cancelSession rejects a Receptionist of another branch with 403 BRANCH_SCOPE_VIOLATION', async () => {
    setup({ repo: cancelFakes({ findSession: async () => session({ branch: { branchId: 2 } }) }) });
    await rejectsWith(service.cancelSession(7, RECEPTIONIST), 403, 'BRANCH_SCOPE_VIOLATION');
  });

  it('UC 2.10: cancelSession rejects a session that is not Scheduled with 409 SESSION_STATE_INVALID', async () => {
    setup({ repo: cancelFakes({ findSession: async () => session({ status: 'COMPLETED' }) }) });
    await rejectsWith(service.cancelSession(7, MANAGER), 409, 'SESSION_STATE_INVALID');
    assert.equal(mailService.sendGroupSessionCancelled.mock.calls.length, 0);
  });

  it('UC 2.10: cancelSession rejects a session that has started with 409 SLOT_ALREADY_STARTED', async () => {
    setup({ repo: cancelFakes({ findSession: async () => session({ hasStarted: true }) }) });
    await rejectsWith(service.cancelSession(7, MANAGER), 409, 'SLOT_ALREADY_STARTED');
  });

  it('UC 2.10: cancelSession answers 409 SESSION_STATE_INVALID and sends no email when no row was cancelled', async () => {
    setup({ repo: cancelFakes({ cancelSession: async () => false }) });
    await rejectsWith(service.cancelSession(7, MANAGER), 409, 'SESSION_STATE_INVALID');
    assert.equal(mailService.sendGroupSessionCancelled.mock.calls.length, 0);
  });

  it('UC 2.10: cancelSession turns the state trigger error into 409 SESSION_STATE_INVALID', async () => {
    setup({
      repo: cancelFakes({
        cancelSession: async () => {
          throw dbError(50090);
        },
      }),
    });
    await rejectsWith(service.cancelSession(7, MANAGER), 409, 'SESSION_STATE_INVALID');
    assert.equal(mailService.sendGroupSessionCancelled.mock.calls.length, 0);
  });
});

describe('completeSession', () => {
  function completeFakes(over) {
    return {
      findSession: async (tx, id, lock) => (lock ? session({ hasStarted: true, hasEnded: true }) : session({ status: 'COMPLETED' })),
      completeSession: async () => true,
      ...over,
    };
  }

  it('UC 2.44: completeSession lets the Instructor of the session complete it after it ended', async () => {
    setup({ repo: completeFakes() });
    const result = await service.completeSession(7, INSTRUCTOR);
    assert.deepEqual(argsOf(repository.findSession, 0), [TX, 7, true, null]);
    assert.deepEqual(argsOf(repository.completeSession), [TX, 7]);
    assert.equal(result.status, 'COMPLETED');
    assert.equal(result.myRegistrationStatus, undefined);
  });

  it('UC 2.44: completeSession lets the Branch Manager of the branch complete it', async () => {
    setup({ repo: completeFakes() });
    const result = await service.completeSession(7, MANAGER);
    assert.equal(result.status, 'COMPLETED');
  });

  it('UC 2.44: completeSession rejects an unknown session with 404 NOT_FOUND', async () => {
    setup({ repo: completeFakes({ findSession: async () => null }) });
    await rejectsWith(service.completeSession(7, INSTRUCTOR), 404, 'NOT_FOUND');
  });

  it('UC 2.44: completeSession hides the session of another instructor with 404 NOT_FOUND', async () => {
    setup({ repo: completeFakes() });
    await rejectsWith(service.completeSession(7, OTHER_INSTRUCTOR), 404, 'NOT_FOUND');
  });

  it('UC 2.44: completeSession rejects a session that is not Scheduled with 409 SESSION_STATE_INVALID', async () => {
    setup({ repo: completeFakes({ findSession: async () => session({ status: 'CANCELLED', hasEnded: true }) }) });
    await rejectsWith(service.completeSession(7, INSTRUCTOR), 409, 'SESSION_STATE_INVALID');
  });

  it('UC 2.44: completeSession rejects a session that has not ended with 409 SESSION_NOT_ENDED', async () => {
    setup({ repo: completeFakes({ findSession: async () => session({ hasStarted: true, hasEnded: false }) }) });
    await rejectsWith(service.completeSession(7, INSTRUCTOR), 409, 'SESSION_NOT_ENDED');
    assert.equal(repository.completeSession.mock.calls.length, 0);
  });

  it('UC 2.44: completeSession answers 409 SESSION_STATE_INVALID when no row was completed', async () => {
    setup({ repo: completeFakes({ completeSession: async () => false }) });
    await rejectsWith(service.completeSession(7, INSTRUCTOR), 409, 'SESSION_STATE_INVALID');
  });
});

// ---------- Registration ----------

describe('register', () => {
  const body = { purchasedPackageId: 90 };

  function registerFakes(over) {
    return {
      findSession: async (tx, id, lock) => (lock ? session({ myRegistrationStatus: null }) : session({ freePlaces: 3 })),
      memberIsRegistered: async () => false,
      findMemberOverlap: async () => null,
      register: async () => true,
      ...over,
    };
  }
  const validPackage = { findById: async () => packageRow() };

  it('UC 2.42: register registers the member in a SERIALIZABLE transaction and returns the free places', async () => {
    setup({ repo: registerFakes(), packages: validPackage });
    const result = await service.register(7, body, MEMBER);
    assert.deepEqual(result, { groupSessionId: 7, purchasedPackageId: 90, status: 'REGISTERED', freePlaces: 3 });
    assert.deepEqual(txOptions, [{ isolation: 'SERIALIZABLE' }]);
    assert.deepEqual(argsOf(repository.findSession, 0), [TX, 7, true, 100]);
    assert.deepEqual(argsOf(membershipRepository.findById), [TX, 90, null]);
    assert.deepEqual(argsOf(repository.memberIsRegistered), [TX, 7, 100]);
    assert.deepEqual(argsOf(repository.findMemberOverlap), [TX, 100, '2026-12-20', 3, 7]);
    assert.deepEqual(argsOf(repository.register), [TX, 7, 90]);
    assert.deepEqual(argsOf(repository.findSession, 1), [TX, 7, false, 100]);
  });

  it('UC 2.42: register accepts a package that starts on the session date', async () => {
    setup({ repo: registerFakes(), packages: { findById: async () => packageRow({ startDate: '2026-12-20' }) } });
    const result = await service.register(7, body, MEMBER);
    assert.equal(result.status, 'REGISTERED');
  });

  it('UC 2.42: register accepts a package that ends on the session date', async () => {
    setup({ repo: registerFakes(), packages: { findById: async () => packageRow({ endDate: '2026-12-20' }) } });
    const result = await service.register(7, body, MEMBER);
    assert.equal(result.status, 'REGISTERED');
  });

  it('UC 2.42: register accepts the last free place (GRP-09)', async () => {
    setup({
      repo: registerFakes({ findSession: async (tx, id, lock) => session({ freePlaces: lock ? 1 : 0 }) }),
      packages: validPackage,
    });
    const result = await service.register(7, body, MEMBER);
    assert.equal(result.freePlaces, 0);
  });

  it('UC 2.42: register rejects an unknown session with 404 NOT_FOUND', async () => {
    setup({ repo: registerFakes({ findSession: async () => null }), packages: validPackage });
    await rejectsWith(service.register(7, body, MEMBER), 404, 'NOT_FOUND');
  });

  it('UC 2.42: register rejects a session that is not Scheduled with 409 SESSION_STATE_INVALID', async () => {
    setup({ repo: registerFakes({ findSession: async () => session({ status: 'CANCELLED' }) }), packages: validPackage });
    await rejectsWith(service.register(7, body, MEMBER), 409, 'SESSION_STATE_INVALID');
  });

  it('UC 2.42: register rejects a session that has started with 409 SLOT_ALREADY_STARTED', async () => {
    setup({ repo: registerFakes({ findSession: async () => session({ hasStarted: true }) }), packages: validPackage });
    await rejectsWith(service.register(7, body, MEMBER), 409, 'SLOT_ALREADY_STARTED');
  });

  it('UC 2.42: register rejects an unknown package with 404 NOT_FOUND', async () => {
    setup({ repo: registerFakes(), packages: { findById: async () => null } });
    const err = await caught(service.register(7, body, MEMBER));
    assert.equal(err.status, 404);
    assert.equal(err.code, 'NOT_FOUND');
    assert.deepEqual(err.details, [{ resource: 'purchasedPackage' }]);
  });

  it('UC 2.42: register hides the package of another member with 404 NOT_FOUND', async () => {
    setup({ repo: registerFakes(), packages: validPackage });
    await rejectsWith(service.register(7, body, OTHER_MEMBER), 404, 'NOT_FOUND');
  });

  const invalidPackages = [
    ['a package that is not GroupClass', packageRow({ package: { packageType: 'GYM' } })],
    ['a package that starts after the session date', packageRow({ startDate: '2026-12-21' })],
    ['a package that ended before the session date', packageRow({ endDate: '2026-12-19' })],
  ];
  for (const [label, pkg] of invalidPackages) {
    it('UC 2.42: register rejects ' + label + ' with 409 PACKAGE_NOT_VALID (GRP-08)', async () => {
      setup({ repo: registerFakes(), packages: { findById: async () => pkg } });
      await rejectsWith(service.register(7, body, MEMBER), 409, 'PACKAGE_NOT_VALID');
      assert.equal(repository.register.mock.calls.length, 0);
    });
  }

  it('UC 2.42: register rejects a member already registered with 409 ALREADY_REGISTERED', async () => {
    setup({ repo: registerFakes({ memberIsRegistered: async () => true }), packages: validPackage });
    await rejectsWith(service.register(7, body, MEMBER), 409, 'ALREADY_REGISTERED');
  });

  it('UC 2.42: register rejects a full session with 409 SESSION_FULL (GRP-09)', async () => {
    setup({ repo: registerFakes({ findSession: async () => session({ freePlaces: 0 }) }), packages: validPackage });
    await rejectsWith(service.register(7, body, MEMBER), 409, 'SESSION_FULL');
    assert.equal(repository.register.mock.calls.length, 0);
  });

  const dbCases = [
    [2601, 409, 'MEMBER_SLOT_OVERLAP'],
    [2627, 409, 'ALREADY_REGISTERED'],
    [50083, 409, 'MEMBER_SLOT_OVERLAP'],
    [50092, 409, 'PACKAGE_NOT_VALID'],
    [50093, 409, 'MEMBER_ACCOUNT_DISABLED'],
    [50094, 409, 'SESSION_STATE_INVALID'],
    [50095, 409, 'SESSION_FULL'],
    [1205, 503, 'SERVICE_UNAVAILABLE'],
  ];
  for (const [number, status, code] of dbCases) {
    it('UC 2.42: register turns SQL error ' + number + ' into ' + status + ' ' + code, async () => {
      setup({
        repo: registerFakes({
          register: async () => {
            throw dbError(number);
          },
        }),
        packages: validPackage,
      });
      await rejectsWith(service.register(7, body, MEMBER), status, code);
    });
  }
});

describe('cancelRegistration', () => {
  const body = { purchasedPackageId: 90 };

  function cancelFakes(over) {
    return {
      findSession: async (tx, id, lock) => (lock ? session() : session({ freePlaces: 5 })),
      cancelRegistration: async () => true,
      ...over,
    };
  }
  const validPackage = { findById: async () => packageRow() };

  it('UC 2.43: cancelRegistration cancels the registration and returns the free places', async () => {
    setup({ repo: cancelFakes(), packages: validPackage });
    const result = await service.cancelRegistration(7, body, MEMBER);
    assert.deepEqual(result, { groupSessionId: 7, purchasedPackageId: 90, status: 'CANCELLED', freePlaces: 5 });
    assert.deepEqual(txOptions, [undefined]);
    assert.deepEqual(argsOf(repository.findSession, 0), [TX, 7, true, 100]);
    assert.deepEqual(argsOf(membershipRepository.findById), [TX, 90, null]);
    assert.deepEqual(argsOf(repository.cancelRegistration), [TX, 7, 90]);
    assert.deepEqual(argsOf(repository.findSession, 1), [TX, 7, false, 100]);
  });

  it('UC 2.43: cancelRegistration rejects an unknown session with 404 NOT_FOUND', async () => {
    setup({ repo: cancelFakes({ findSession: async () => null }), packages: validPackage });
    await rejectsWith(service.cancelRegistration(7, body, MEMBER), 404, 'NOT_FOUND');
  });

  it('UC 2.43: cancelRegistration rejects an unknown package with 404 NOT_FOUND', async () => {
    setup({ repo: cancelFakes(), packages: { findById: async () => null } });
    const err = await caught(service.cancelRegistration(7, body, MEMBER));
    assert.equal(err.status, 404);
    assert.deepEqual(err.details, [{ resource: 'purchasedPackage' }]);
  });

  it('UC 2.43: cancelRegistration hides the package of another member with 404 NOT_FOUND', async () => {
    setup({ repo: cancelFakes(), packages: validPackage });
    await rejectsWith(service.cancelRegistration(7, body, OTHER_MEMBER), 404, 'NOT_FOUND');
    assert.equal(repository.cancelRegistration.mock.calls.length, 0);
  });

  it('UC 2.43: cancelRegistration refuses once the session has started with 409 SLOT_ALREADY_STARTED (GRP-11)', async () => {
    setup({ repo: cancelFakes({ findSession: async () => session({ hasStarted: true }) }), packages: validPackage });
    await rejectsWith(service.cancelRegistration(7, body, MEMBER), 409, 'SLOT_ALREADY_STARTED');
    assert.equal(repository.cancelRegistration.mock.calls.length, 0);
  });

  it('UC 2.43: cancelRegistration rejects a member who is not registered with 409 NOT_REGISTERED', async () => {
    setup({ repo: cancelFakes({ cancelRegistration: async () => false }), packages: validPackage });
    await rejectsWith(service.cancelRegistration(7, body, MEMBER), 409, 'NOT_REGISTERED');
  });

  it('UC 2.43: cancelRegistration turns the state trigger error into 409 SESSION_STATE_INVALID', async () => {
    setup({
      repo: cancelFakes({
        cancelRegistration: async () => {
          throw dbError(50094);
        },
      }),
      packages: validPackage,
    });
    await rejectsWith(service.cancelRegistration(7, body, MEMBER), 409, 'SESSION_STATE_INVALID');
  });
});
