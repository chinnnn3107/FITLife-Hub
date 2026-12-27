'use strict';
// Unit tests of the inventory module (S5-19, SCRUM-150): one block for each component, with the use case in the test names.
// Repositories come first: recordQueries() replaces query() before a repository is loaded.
const { describe } = require('node:test');

describe('inventory.repository.js', () => {
  // (UC 2.30).
  const { assert } = require('../../helpers');
  const { it, beforeEach } = require('node:test');
  const db = require('../support').recordQueries();
  const repo = require('../../../src/modules/inventory/inventory.repository');

  beforeEach(() => db.reset());

  it('list maps the stock lines and the paging; the default is page 1 of 20 without the low-stock filter', async () => {
    db.reply([{ Total: 21 }], [{ VariantID: 1, QuantityOnHand: 2, MinimumQuantity: 5, Price: '120000', IsBelowMinimum: true }]);
    assert.deepEqual(await repo.list(null, 1, { q: 'nước', belowMinimum: true, page: 2, pageSize: 20 }), {
      total: 21, data: [{ variantId: 1, quantityOnHand: 2, minimumQuantity: 5, price: 120000, isBelowMinimum: true }],
    });
    assert.deepEqual(db.last().params, { branchId: 1, belowMinimum: true, q: '%nước%', skip: 20, pageSize: 20 });
    db.reply([{ Total: 0 }], []);
    assert.deepEqual(await repo.list(null, 1, {}), { data: [], total: 0 });
    assert.deepEqual(db.last().params, { branchId: 1, belowMinimum: false, q: '%%', skip: 0, pageSize: 20 });
  });

  it('get returns the stock of one variant, or undefined when the branch does not sell it', async () => {
    db.reply([{ BranchID: 1, VariantID: 3, QuantityOnHand: 8 }]);
    assert.deepEqual(await repo.get({}, 1, 3, true), { branchId: 1, variantId: 3, quantityOnHand: 8 });
    assert.match(db.last().text, /UPDLOCK/);
    assert.equal(await repo.get(null, 1, 4), undefined);
    assert.doesNotMatch(db.last().text, /UPDLOCK/);
  });

  it('save updates an existing stock row and inserts a missing one', async () => {
    const values = { branchId: 1, variantId: 3, quantityOnHand: 9, minimumQuantity: 2 };
    await repo.save({}, 1, 3, 9, 2, true);
    assert.match(db.last().text, /^UPDATE/);
    assert.deepEqual(db.last().params, values);
    await repo.save({}, 1, 3, 9, 2, false);
    assert.match(db.last().text, /^INSERT/);
    assert.deepEqual(db.last().params, values);
  });

  it('the permission checks and branchExists are true only when a row is found', async () => {
    const checks = [() => repo.isActiveAdmin({}, 12), () => repo.isActiveManagerOfBranch({}, 11, 1), () => repo.branchExists({}, 1)];
    for (const check of checks) {
      db.reply([{ id: 1 }]);
      assert.equal(await check(), true);
      assert.equal(await check(), false);
    }
    assert.deepEqual(db.calls[2].params, { employeeId: 11, branchId: 1 });
  });
});

describe('inventory.routes.js', () => {
  // (UC 2.30): access, branch scope and validation.
  const { assert, useFakes, restoreFakes } = require('../../helpers');
  const { it, before, after, afterEach } = require('node:test');
  const { startApp } = require('../support');
  const repo = require('../../../src/modules/inventory/inventory.repository');
  const service = require('../../../src/modules/inventory/inventory.service');
  const routes = require('../../../src/modules/inventory/inventory.routes');

  let api;
  before(async () => { api = await startApp((app) => app.use(routes)); });
  after(() => api.stop());
  afterEach(() => restoreFakes());

  it('the stock list is for staff, at their own branch; the Admin reads every branch', async () => {
    useFakes(repo, { list: async (_tx, branchId) => ({ data: [{ branchId }], total: 1 }) });
    assert.equal((await api.call('GET', '/branches/1/inventory')).status, 401);
    assert.equal((await api.call('GET', '/branches/1/inventory', { role: 'MEMBER' })).status, 403);
    const own = await api.call('GET', '/branches/1/inventory', { role: 'RECEPTIONIST' });
    assert.deepEqual([own.status, own.data, own.meta.totalItems], [200, [{ branchId: 1 }], 1]);
    assert.equal((await api.call('GET', '/branches/2/inventory', { role: 'BRANCH_MANAGER' })).code, 'BRANCH_SCOPE_VIOLATION');
    assert.equal((await api.call('GET', '/branches/2/inventory', { role: 'ADMIN' })).status, 200);
  });

  it('restock and correction reach the service with the right mode; a Receptionist may not change stock', async () => {
    useFakes(service, { change: async (_user, branch, variant, body, restock) => ({ branch, variant, body, restock }) });
    assert.deepEqual((await api.call('POST', '/branches/1/inventory/3/restock', { role: 'BRANCH_MANAGER', body: { quantity: 1 } })).data,
      { branch: 1, variant: 3, body: { quantity: 1 }, restock: true });
    assert.equal((await api.call('PUT', '/branches/1/inventory/3', { role: 'ADMIN', body: { quantityOnHand: 0, minimumQuantity: 0 } })).data.restock, false);
    assert.equal((await api.call('POST', '/branches/1/inventory/3/restock', { role: 'RECEPTIONIST', body: { quantity: 1 } })).status, 403);
  });

  it('BVA: a restock of 0, a negative count and a decimal are 422', async () => {
    useFakes(service, { change: async () => ({}) });
    const restock = (quantity) => api.call('POST', '/branches/1/inventory/3/restock', { role: 'ADMIN', body: { quantity } });
    const correct = (quantityOnHand) => api.call('PUT', '/branches/1/inventory/3', { role: 'ADMIN', body: { quantityOnHand, minimumQuantity: 0 } });
    for (const [send, n, status] of [[restock, 0, 422], [restock, 1, 200], [restock, 1.5, 422], [restock, 2147483648, 422], [correct, -1, 422], [correct, 0, 200]]) {
      assert.equal((await send(n)).status, status, `${send.name} ${n}`);
    }
  });
});

describe('inventory.service.js', () => {
  // (UC 2.30, STK-01 to STK-03).
  // Roles and expired assignments are in tests/unit/inventory.test.js; this file has the quantities and the missing records.
  const { assert, rejectsWith, useFakes, restoreFakes } = require('../../helpers');
  const { it, beforeEach, afterEach } = require('node:test');
  const unitOfWork = require('../../../src/db/unitOfWork');
  const catalog = require('../../../src/modules/catalog/catalog.repository');
  const repo = require('../../../src/modules/inventory/inventory.repository');
  const service = require('../../../src/modules/inventory/inventory.service');

  const MANAGER = { role: 'BRANCH_MANAGER', personId: 11, branchId: 1 };
  const MAX = 2147483647;
  let stock;
  let saved;
  let options;
  beforeEach(() => {
    stock = { quantityOnHand: 4, minimumQuantity: 5 };
    saved = [];
    useFakes(unitOfWork, { withTransaction: async (work, o) => { options = o; return work({}); } });
    useFakes(catalog, { getVariant: async (_tx, id) => (id === 3 ? { variantId: 3 } : undefined) });
    useFakes(repo, {
      isActiveManagerOfBranch: async () => true,
      get: async () => stock,
      save: async (_tx, ...values) => { saved.push(values); },
    });
  });
  afterEach(() => restoreFakes());

  it('restocking adds to the stock and keeps the minimum; it runs SERIALIZABLE', async () => {
    assert.deepEqual(await service.change(MANAGER, 1, 3, { quantity: 6 }, true), { previousQuantity: 4, newQuantity: 10 });
    assert.deepEqual(saved, [[1, 3, 10, 5, true]]);
    assert.deepEqual(options, { isolation: 'SERIALIZABLE' });
  });

  it('a correction replaces the stock and the minimum, also by 0', async () => {
    assert.deepEqual(await service.change(MANAGER, 1, 3, { quantityOnHand: 0, minimumQuantity: 0 }, false), { previousQuantity: 4, newQuantity: 0 });
    assert.deepEqual(saved, [[1, 3, 0, 0, true]]);
  });

  it('a variant the branch never stocked starts from 0 and gets a new row', async () => {
    stock = undefined;
    assert.deepEqual(await service.change(MANAGER, 1, 3, { quantity: 6 }, true), { previousQuantity: 0, newQuantity: 6 });
    assert.deepEqual(saved, [[1, 3, 6, 0, false]]);
  });

  it('BVA: the largest SQL int is accepted and one more is 422', async () => {
    assert.equal((await service.change(MANAGER, 1, 3, { quantity: MAX - 4 }, true)).newQuantity, MAX);
    await rejectsWith(service.change(MANAGER, 1, 3, { quantity: MAX - 3 }, true), 422, 'VALIDATION_ERROR');
    assert.equal(saved.length, 1);
  });

  it('an unknown variant is 404 and another branch is 403', async () => {
    await rejectsWith(service.change(MANAGER, 1, 99, { quantity: 1 }, true), 404, 'NOT_FOUND');
    await rejectsWith(service.change(MANAGER, 2, 3, { quantity: 1 }, true), 403, 'BRANCH_SCOPE_VIOLATION');
    assert.equal(saved.length, 0);
  });
});
