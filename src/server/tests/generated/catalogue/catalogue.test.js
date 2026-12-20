'use strict';
// Unit tests of the catalogue module (S5-19, SCRUM-150): one block for each component, with the use case in the test names.
// Repositories come first: recordQueries() replaces query() before a repository is loaded.
const { describe } = require('node:test');

describe('catalogue.repository.js', () => {
  // ().
  const { assert } = require('../../helpers');
  const { it, beforeEach } = require('node:test');
  const db = require('../support').recordQueries();
  const repo = require('../../../src/modules/catalogue/catalogue.repository');

  const ROW = { PackageID: 4, PackageName: 'PT 10', PackageType: 'PT', DurationDays: 60, TotalSessions: 10, Price: '5000000', IsOnSale: true, ImageUrl: null, IsSold: false };
  beforeEach(() => db.reset());

  it('UC 2.7: listPackages maps the rows and filters on the type; off-sale packages are left out by default', async () => {
    db.reply([ROW]);
    assert.deepEqual(await repo.listPackages(null, { packageType: 'GROUP_CLASS' }), [
      { packageId: 4, packageName: 'PT 10', packageType: 'PT', durationDays: 60, totalSessions: 10, price: 5000000, imageUrl: null, isOnSale: true, isSold: false },
    ]);
    assert.equal(db.value('packageType'), 'GroupClass');
    assert.equal(db.value('includeOffSale'), 0);
    await repo.listPackages(null, { includeOffSale: true });
    assert.deepEqual([db.value('packageType'), db.value('includeOffSale')], [null, 1]);
  });

  it('findPackage returns null for an unknown package and locks the row on request', async () => {
    assert.equal(await repo.findPackage(null, 99), null);
    assert.doesNotMatch(db.last().text, /UPDLOCK/);
    db.reply([ROW]);
    assert.equal((await repo.findPackage({}, 4, { lock: true })).packageId, 4);
    assert.match(db.last().text, /UPDLOCK/);
  });

  it('UC 2.9: insertPackage returns the new id; a package is on sale and has no sessions unless given', async () => {
    db.reply([{ PackageID: 12 }]);
    assert.equal(await repo.insertPackage(null, { packageName: 'Gym 1M', packageType: 'GYM', durationDays: 30, price: 500000 }), 12);
    assert.deepEqual([db.value('packageType'), db.value('totalSessions'), db.value('isOnSale'), db.value('price')], ['Gym', null, 1, 500000]);
    db.reply([{ PackageID: 13 }]);
    await repo.insertPackage(null, { packageName: 'Spa', packageType: 'SPA', durationDays: 30, totalSessions: 5, price: 1, isOnSale: false });
    assert.deepEqual([db.value('totalSessions'), db.value('isOnSale')], [5, 0]);
  });

  it('UC 2.9: updatePackage writes only the given fields and nothing for an empty change', async () => {
    await repo.updatePackage({}, 4, { price: 6000000, isOnSale: false });
    assert.match(db.last().text, /SET Price = @price, IsOnSale = @isOnSale WHERE/);
    assert.deepEqual([db.value('packageId'), db.value('price'), db.value('isOnSale')], [4, 6000000, false]);
    await repo.updatePackage({}, 4, {});
    assert.equal(db.calls.length, 1);
  });
});

describe('catalogue.controller.js', () => {
  // (): status codes, Location and arguments.
  const { assert, useFakes, restoreFakes } = require('../../helpers');
  const { it, afterEach } = require('node:test');
  const service = require('../../../src/modules/catalogue/catalogue.service');
  const controller = require('../../../src/modules/catalogue/catalogue.controller');

  const response = () => ({ statusCode: 200, headers: {}, status(c) { this.statusCode = c; return this; }, setHeader(n, v) { this.headers[n] = v; }, location(v) { this.headers.Location = v; return this; }, json(b) { this.body = b; return this; } });
  afterEach(() => restoreFakes());

  it('UC 2.9: createPackage answers 201 with the address of the new package', async () => {
    useFakes(service, { create: async (body) => ({ packageId: 8, ...body }) });
    const res = response();
    await controller.createPackage({ body: { packageName: 'Gym' }, baseUrl: '/api/v1/packages' }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.Location, '/api/v1/packages/8');
    assert.deepEqual(res.body.data, { packageId: 8, packageName: 'Gym' });
  });

  it('UC 2.7: listPackages and getPackage pass the caller, so only the Admin sees off-sale packages', async () => {
    const user = { role: 'ADMIN' };
    useFakes(service, { list: async (q, u) => [q, u], get: async (id, u) => [id, u], update: async (id, b) => [id, b] });
    const answer = async (handler, req) => { const res = response(); await handler(req, res); return res.body.data; };
    assert.deepEqual(await answer(controller.listPackages, { validatedQuery: { includeOffSale: true }, user }), [{ includeOffSale: true }, user]);
    assert.deepEqual(await answer(controller.getPackage, { params: { packageId: 3 }, user }), [3, user]);
    assert.deepEqual(await answer(controller.updatePackage, { params: { packageId: 3 }, body: { price: 1 } }), [3, { price: 1 }]);
  });
});

describe('catalogue.routes.js', () => {
  // (UC 2.7, 2.9): access and validation.
  const { assert, useFakes, restoreFakes } = require('../../helpers');
  const { it, before, after, afterEach } = require('node:test');
  const { startApp } = require('../support');
  const service = require('../../../src/modules/catalogue/catalogue.service');
  const routes = require('../../../src/modules/catalogue/catalogue.routes');

  let api;
  before(async () => { api = await startApp((app) => app.use('/packages', routes)); });
  after(() => api.stop());
  afterEach(() => restoreFakes());

  const GYM = { packageName: 'Gym 1M', packageType: 'GYM', durationDays: 30, price: 500000 };

  it('UC 2.7: a guest reads packages; an unknown type is 422', async () => {
    let query;
    useFakes(service, { list: async (q) => { query = q; return []; } });
    assert.equal((await api.call('GET', '/packages?packageType=SPA&includeOffSale=false')).status, 200);
    assert.deepEqual(query, { packageType: 'SPA', includeOffSale: false });
    assert.equal((await api.call('GET', '/packages?packageType=Boxing')).status, 422);
  });

  it('UC 2.9: only the Admin creates or changes a package (401, 403)', async () => {
    for (const [method, path] of [['POST', '/packages'], ['PATCH', '/packages/4']]) {
      assert.equal((await api.call(method, path, { body: GYM })).status, 401);
      for (const role of ['MEMBER', 'RECEPTIONIST', 'BRANCH_MANAGER']) assert.equal((await api.call(method, path, { role, body: GYM })).status, 403, role);
    }
  });

  it('UC 2.9 (BVA): name 1-100 characters, price and duration at least 1', async () => {
    useFakes(service, { create: async () => ({ packageId: 8 }) });
    const cases = [
      [{}, 201], [{ packageName: 'x'.repeat(100) }, 201], [{ packageName: 'x'.repeat(101) }, 422], [{ packageName: '  ' }, 422],
      [{ price: 1 }, 201], [{ price: 0 }, 422], [{ price: 1.5 }, 422], [{ durationDays: 1 }, 201], [{ durationDays: 0 }, 422],
    ];
    for (const [change, status] of cases) {
      assert.equal((await api.call('POST', '/packages', { role: 'ADMIN', body: { ...GYM, ...change } })).status, status, JSON.stringify(change).slice(0, 60));
    }
  });

  it('UC 2.9: an empty change is 422; a valid one reaches the service', async () => {
    useFakes(service, { update: async (id, body) => ({ id, ...body }) });
    assert.equal((await api.call('PATCH', '/packages/4', { role: 'ADMIN', body: {} })).status, 422);
    assert.deepEqual((await api.call('PATCH', '/packages/4', { role: 'ADMIN', body: { isOnSale: false } })).data, { id: 4, isOnSale: false });
  });
});

describe('catalogue.service.js', () => {
  // (UC 2.7, 2.9; PKG-02, PKG-03, PRC-01).
  const { assert, rejectsWith, fakeTransaction, useFakes, restoreFakes } = require('../../helpers');
  const { describe, it, beforeEach, afterEach } = require('node:test');
  const unitOfWork = require('../../../src/db/unitOfWork');
  const repo = require('../../../src/modules/catalogue/catalogue.repository');
  const service = require('../../../src/modules/catalogue/catalogue.service');

  const ADMIN = { role: 'ADMIN' };
  let stored;
  let saved;
  beforeEach(() => {
    stored = { packageId: 4, packageType: 'PT', durationDays: 60, totalSessions: 10, price: 5000000, isOnSale: true, isSold: false };
    saved = [];
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    useFakes(repo, {
      findPackage: async (_tx, id) => (id === 4 ? stored : null),
      listPackages: async (_tx, filters) => filters,
      insertPackage: async (_tx, body) => { saved.push(body); return 4; },
      updatePackage: async (_tx, _id, body) => { saved.push(body); },
    });
  });
  afterEach(() => restoreFakes());

  describe('UC 2.7: browsing packages', () => {
    it('only the Admin can ask for off-sale packages; a guest or member never gets them', async () => {
      assert.equal((await service.list({ includeOffSale: true }, ADMIN)).includeOffSale, true);
      assert.equal((await service.list({ includeOffSale: true }, { role: 'MEMBER' })).includeOffSale, false);
      assert.equal((await service.list({ includeOffSale: true }, undefined)).includeOffSale, false);
    });

    it('an unknown package, or an off-sale one for a guest, is 404', async () => {
      await rejectsWith(service.get(99, ADMIN), 404, 'NOT_FOUND');
      assert.equal((await service.get(4)).packageId, 4);
      stored.isOnSale = false;
      await rejectsWith(service.get(4, undefined), 404, 'NOT_FOUND');
      assert.equal((await service.get(4, ADMIN)).isOnSale, false);
    });
  });

  describe('UC 2.9: managing packages', () => {
    it('PKG-02 (BVA): a PT or Spa package needs at least 1 session', async () => {
      for (const packageType of ['PT', 'SPA']) {
        assert.equal((await service.create({ packageType, totalSessions: 1 })).packageId, 4);
        for (const totalSessions of [undefined, null, 0, -1, 1.5]) await rejectsWith(service.create({ packageType, totalSessions }), 422, 'VALIDATION_ERROR');
      }
      assert.equal(saved.length, 2);
    });

    it('PKG-02: a Gym or class package cannot have sessions', async () => {
      for (const packageType of ['GYM', 'GROUP_CLASS']) {
        await rejectsWith(service.create({ packageType, totalSessions: 5 }), 422, 'VALIDATION_ERROR');
        await service.create({ packageType, totalSessions: null });
      }
      assert.equal(saved.length, 2);
    });

    it('PRC-01: the price of a sold package can change, its length and sessions cannot (PKG-03)', async () => {
      stored.isSold = true;
      await service.update(4, { price: 6000000, durationDays: 60, totalSessions: 10 }); // unchanged values are allowed
      assert.equal(saved.length, 1);
      await rejectsWith(service.update(4, { durationDays: 61 }), 409, 'PACKAGE_ALREADY_SOLD');
      await rejectsWith(service.update(4, { totalSessions: 11 }), 409, 'PACKAGE_ALREADY_SOLD');
      assert.equal(saved.length, 1);
    });

    it('an unsold package can change its sessions, but not to none; an unknown one is 404', async () => {
      await service.update(4, { totalSessions: 12, durationDays: 90 });
      assert.deepEqual(saved, [{ totalSessions: 12, durationDays: 90 }]);
      await rejectsWith(service.update(4, { totalSessions: null }), 422, 'VALIDATION_ERROR');
      await rejectsWith(service.update(99, { price: 1 }), 404, 'NOT_FOUND');
      assert.equal(saved.length, 1);
    });
  });
});
