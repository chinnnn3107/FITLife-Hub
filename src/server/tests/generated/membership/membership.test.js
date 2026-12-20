'use strict';
// Unit tests of the membership module (S5-19, SCRUM-150): one block for each component, with the use case in the test names.
// Repositories come first: recordQueries() replaces query() before a repository is loaded.
const { describe } = require('node:test');

describe('membership.repository.js', () => {
  // (UC 2.8, 2.54; PKG-04 to PKG-06).
  const { assert } = require('../../helpers');
  const { describe, it, beforeEach } = require('node:test');
  const db = require('../support').recordQueries();
  const repo = require('../../../src/modules/membership/membership.repository');

  const row = (changes = {}) => ({
    PurchasedPackageID: 17, InvoiceID: 5, MemberID: 1, MemberName: 'Hưng', SoldAtBranchID: 1, PackageID: 4, PackageName: 'PT 10', PackageType: 'PT',
    DurationDays: 60, TotalSessions: 10, PricePaid: '5000000', StartDate: new Date(2026, 11, 1), EndDate: new Date(2027, 0, 29), RemainingSessions: 8,
    State: 'Valid', HasTrainingPlan: true, BookedSessions: 1, CompletedSessions: 2, TotalItems: 3, ...changes,
  });
  beforeEach(() => db.reset());

  describe('UC 2.8: reading purchased packages', () => {
    it('a package is mapped with its dates, sessions and price', async () => {
      db.reply([row()]);
      assert.deepEqual(await repo.findById(null, 17), {
        purchasedPackageId: 17, invoiceId: 5, member: { memberId: 1, fullName: 'Hưng' },
        package: { packageId: 4, packageName: 'PT 10', packageType: 'PT', durationDays: 60 },
        soldAtBranchId: 1, pricePaid: 5000000, startDate: '2026-12-01', endDate: '2027-01-29', state: 'VALID',
        totalSessions: 10, remainingSessions: 8, bookedSessions: 1, completedSessions: 2, hasTrainingPlan: true,
      });
      assert.deepEqual([db.value('id'), db.value('asOf')], [17, null]);
    });

    it('PKG-06: every state of the database has its API value (valid, expired, used up)', async () => {
      for (const [State, state] of [['Valid', 'VALID'], ['Expired', 'EXPIRED'], ['UsedUp', 'USED_UP']]) {
        assert.equal(repo.toPurchasedPackage(row({ State })).state, state);
      }
    });

    it('findById reads the state on a given date and returns null for an unknown package', async () => {
      assert.equal(await repo.findById({}, 99, '2026-11-30'), null);
      assert.equal(db.value('asOf'), '2026-11-30');
    });

    it('list adds only the filters that were given, as database values', async () => {
      db.reply([row()]);
      const page = await repo.list(null, { memberId: 1, state: 'USED_UP', packageType: 'GROUP_CLASS', soldAtBranchId: 2 }, { offset: 20, limit: 10 });
      assert.deepEqual([page.totalItems, page.items[0].purchasedPackageId], [3, 17]);
      assert.deepEqual(['memberId', 'state', 'packageType', 'soldAtBranchId', 'offset', 'limit'].map(db.value), [1, 'UsedUp', 'GroupClass', 2, 20, 10]);
      assert.deepEqual(await repo.list(null, { memberId: 1 }, { offset: 0, limit: 20 }), { items: [], totalItems: 0 });
      assert.deepEqual(Object.keys(db.last().params).sort(), ['asOf', 'limit', 'memberId', 'offset']);
    });
  });

  describe('other queries', () => {
    it('lock takes an update lock on the package', async () => {
      await repo.lock({ fake: 'tx' }, 17);
      assert.match(db.last().text, /UPDLOCK/);
      assert.deepEqual([db.last().tx, db.value('id')], [{ fake: 'tx' }, 17]);
    });

    it('trainerActivity turns the counts into taught, booked and started', async () => {
      db.reply([{ Taught: 0, Booked: 2, Started: 1 }]);
      assert.deepEqual(await repo.trainerActivity(null, 17, 4), { taught: false, booked: true, started: true });
      assert.deepEqual([db.value('pp'), db.value('trainerId')], [17, 4]);
    });

    it('findPlanKey returns the key or null, setPlanKey saves it', async () => {
      db.reply([{ PlanURL: 'plans/17.pdf' }]);
      assert.equal(await repo.findPlanKey(null, 17), 'plans/17.pdf');
      assert.equal(await repo.findPlanKey(null, 99), null);
      await repo.setPlanKey({}, 17, null);
      assert.deepEqual([db.value('id'), db.value('key')], [17, null]);
    });

    it('UC 2.54: confirmSpaVisit runs sp_ConfirmSpaVisit and returns the sessions left', async () => {
      db.reply([{ PurchasedPackageID: 20, RemainingSessions: 0 }]);
      assert.deepEqual(await repo.confirmSpaVisit(20), { purchasedPackageId: 20, remainingSessions: 0 });
      assert.match(db.last().text, /EXEC dbo\.sp_ConfirmSpaVisit/);
      assert.equal(db.value('id'), 20);
    });
  });
});

describe('membership.controller.js', () => {
  // ().
  const { assert, rejectsWith, useFakes, restoreFakes } = require('../../helpers');
  const { it, afterEach } = require('node:test');
  const service = require('../../../src/modules/membership/membership.service');
  const controller = require('../../../src/modules/membership/membership.controller');

  const response = () => ({ statusCode: 200, status(c) { this.statusCode = c; return this; }, setHeader() {}, json(b) { this.body = b; return this; } });
  afterEach(() => restoreFakes());

  it('UC 2.8: "me" is the member of the token; another role asking for "me" is 403', async () => {
    let asked;
    useFakes(service, { listForMember: async (id) => { asked = id; return { data: [], meta: { totalItems: 0 } }; } });
    const res = response();
    await controller.listMemberPackages({ params: { memberId: 'me' }, validatedQuery: {}, user: { role: 'MEMBER', personId: 7 } }, res);
    assert.equal(asked, 7);
    assert.deepEqual(res.body, { data: [], meta: { totalItems: 0 } });
    await rejectsWith(controller.listMemberPackages({ params: { memberId: 'me' }, user: { role: 'ADMIN', personId: 1 } }, response()), 403, 'FORBIDDEN');
  });

  it('UC 2.54: a confirmed Spa visit is 201; reading one package is 200', async () => {
    useFakes(service, { confirmSpaVisit: async (id) => ({ purchasedPackageId: id, remainingSessions: 3 }), get: async (id, user) => ({ id, user }) });
    const res = response();
    await controller.confirmSpaVisit({ params: { purchasedPackageId: 20 } }, res);
    assert.deepEqual([res.statusCode, res.body.data], [201, { purchasedPackageId: 20, remainingSessions: 3 }]);
    const one = response();
    await controller.getPurchasedPackage({ params: { purchasedPackageId: 17 }, user: 'u' }, one);
    assert.deepEqual([one.statusCode, one.body.data], [200, { id: 17, user: 'u' }]);
  });
});

describe('membership.routes.js', () => {
  // (UC 2.8, 2.54): access and validation.
  const { assert, useFakes, restoreFakes } = require('../../helpers');
  const { it, before, after, afterEach } = require('node:test');
  const { startApp } = require('../support');
  const service = require('../../../src/modules/membership/membership.service');
  const routes = require('../../../src/modules/membership/membership.routes');

  let api;
  before(async () => {
    api = await startApp((app) => { app.use('/members', routes.members); app.use('/purchased-packages', routes.purchasedPackages); });
  });
  after(() => api.stop());
  afterEach(() => restoreFakes());

  it('UC 2.8: the package list needs a login; a PT may not read it; an unknown state is 422', async () => {
    useFakes(service, { listForMember: async (id, q) => ({ data: [id, q.state], meta: {} }) });
    assert.equal((await api.call('GET', '/members/me/purchased-packages')).status, 401);
    assert.equal((await api.call('GET', '/members/1/purchased-packages', { role: 'PT' })).status, 403);
    assert.equal((await api.call('GET', '/members/me/purchased-packages?state=NOT_STARTED', { role: 'MEMBER' })).status, 422);
    assert.deepEqual((await api.call('GET', '/members/me/purchased-packages?state=USED_UP', { role: 'MEMBER' })).data, [1, 'USED_UP']);
  });

  it('UC 2.54: only the Receptionist confirms a Spa visit', async () => {
    let visits = 0;
    useFakes(service, { confirmSpaVisit: async () => { visits += 1; return { remainingSessions: 1 }; } });
    assert.equal((await api.call('POST', '/purchased-packages/20/spa-visits')).status, 401);
    for (const role of ['MEMBER', 'PT', 'BRANCH_MANAGER', 'ADMIN']) assert.equal((await api.call('POST', '/purchased-packages/20/spa-visits', { role })).status, 403, role);
    assert.equal((await api.call('POST', '/purchased-packages/0/spa-visits', { role: 'RECEPTIONIST' })).status, 422);
    assert.equal(visits, 0);
    assert.equal((await api.call('POST', '/purchased-packages/20/spa-visits', { role: 'RECEPTIONIST' })).status, 201);
    assert.equal(visits, 1);
  });
});

describe('membership.service.js', () => {
  // (UC 2.8, 2.54).
  // The branch scope of the Branch Manager is in tests/purchased-package-scope.service.test.js.
  const { assert, rejectsWith, useFakes, restoreFakes } = require('../../helpers');
  const { describe, it, beforeEach, afterEach } = require('node:test');
  const { AppError } = require('../../../src/shared/errors');
  const repo = require('../../../src/modules/membership/membership.repository');
  const service = require('../../../src/modules/membership/membership.service');

  const PKG = { purchasedPackageId: 17, member: { memberId: 1 }, soldAtBranchId: 1 };
  let activity;
  beforeEach(() => {
    activity = { taught: false, booked: false, started: false };
    useFakes(repo, { findById: async (_tx, id) => (id === 17 ? PKG : null), trainerActivity: async () => activity });
  });
  afterEach(() => restoreFakes());

  describe('UC 2.8: who may read a purchased package', () => {
    it('a member reads the own packages, with the page and filters', async () => {
      let args;
      useFakes(repo, { list: async (...a) => { args = a; return { items: [PKG], totalItems: 21 }; } });
      const result = await service.listForMember(1, { page: 2, pageSize: 20, state: 'VALID' }, { role: 'MEMBER', personId: 1 });
      assert.deepEqual(result.data, [PKG]);
      assert.deepEqual([result.meta.totalItems, result.meta.totalPages], [21, 2]);
      assert.deepEqual(args[1], { memberId: 1, state: 'VALID', packageType: undefined });
      assert.equal(args[2].offset, 20);
    });

    it("another member's list or package is 404, so it is not revealed", async () => {
      let read = false;
      useFakes(repo, { list: async () => { read = true; } });
      await rejectsWith(service.listForMember(2, {}, { role: 'MEMBER', personId: 1 }), 404, 'NOT_FOUND');
      assert.equal(read, false);
      await rejectsWith(service.get(17, { role: 'MEMBER', personId: 2 }), 404, 'NOT_FOUND');
      assert.equal(await service.get(17, { role: 'MEMBER', personId: 1 }), PKG);
    });

    it('a PT reads only a package they taught or are booked to teach', async () => {
      const pt = { role: 'PT', personId: 4 };
      await rejectsWith(service.get(17, pt), 404, 'NOT_FOUND');
      activity = { taught: true, booked: false };
      assert.equal(await service.get(17, pt), PKG);
      activity = { taught: false, booked: true };
      assert.equal(await service.get(17, pt), PKG);
    });

    it('an unknown package is 404 also for the Admin', async () => {
      await rejectsWith(service.get(99, { role: 'ADMIN' }), 404, 'NOT_FOUND');
    });

    it('getForUpdate locks the row before it reads the package', async () => {
      const order = [];
      useFakes(repo, { lock: async (tx, id) => order.push(['lock', tx, id]) });
      assert.equal(await service.getForUpdate('tx', 17), PKG);
      assert.deepEqual(order, [['lock', 'tx', 17]]);
    });
  });

  describe('UC 2.54: confirming a Spa visit', () => {
    it('returns the remaining sessions, down to the last one (BVA: 0)', async () => {
      for (const remainingSessions of [4, 0]) {
        useFakes(repo, { confirmSpaVisit: async (id) => ({ purchasedPackageId: id, remainingSessions }) });
        assert.deepEqual(await service.confirmSpaVisit(20), { purchasedPackageId: 20, remainingSessions });
        restoreFakes();
      }
    });

    it('a refusal of the procedure (expired or used up) reaches the caller unchanged', async () => {
      const refusal = new AppError(409, 'PACKAGE_NOT_VALID', { vi: 'x', en: 'x' });
      useFakes(repo, { confirmSpaVisit: async () => { throw refusal; } });
      await assert.rejects(service.confirmSpaVisit(20), (err) => err === refusal);
    });
  });
});
