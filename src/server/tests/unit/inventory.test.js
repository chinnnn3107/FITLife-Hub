'use strict';
// Unit tests of the stock changes (inventory.service.js) without SQL Server.
const { test } = require('node:test');
const assert = require('node:assert/strict');
Object.assign(process.env, { NODE_ENV: 'test', DB_SERVER: 'unused', DB_USER: 'unused', DB_PASSWORD: 'unused', JWT_SECRET: 'inventory-test-secret-'.repeat(3), LOG_LEVEL: 'silent' });
const inventoryService = require('../../src/modules/inventory/inventory.service');
const inventoryRepository = require('../../src/modules/inventory/inventory.repository');
const catalogRepository = require('../../src/modules/catalog/catalog.repository');
const unitOfWork = require('../../src/db/unitOfWork');

// A branch that has 4 of variant 1. options.active: the user is still allowed; options.branchExists.
function fixture(t, options = {}) {
  const active = options.active ?? true;
  const branchExists = options.branchExists ?? true;
  let stock = 4;
  t.mock.method(unitOfWork, 'withTransaction', async (work) => work({}));
  t.mock.method(inventoryRepository, 'isActiveAdmin', async () => active);
  t.mock.method(inventoryRepository, 'isActiveManagerOfBranch', async () => active);
  t.mock.method(inventoryRepository, 'branchExists', async () => branchExists);
  t.mock.method(inventoryRepository, 'get', async () => ({ quantityOnHand: stock, minimumQuantity: 2 }));
  t.mock.method(inventoryRepository, 'save', async (_tx, _branch, _variant, quantity) => {
    stock = quantity;
  });
  t.mock.method(catalogRepository, 'getVariant', async () => ({ variantId: 1 }));
  return { stock: () => stock };
}

test('Admin can restock and correct a branch without an assignment there', async (t) => {
  fixture(t);
  const admin = { role: 'ADMIN', personId: 6, branchId: null };
  assert.deepEqual(await inventoryService.change(admin, 2, 1, { quantity: 3 }, true), { previousQuantity: 4, newQuantity: 7 });
  assert.deepEqual(await inventoryService.change(admin, 2, 1, { quantityOnHand: 0, minimumQuantity: 0 }, false), { previousQuantity: 7, newQuantity: 0 });
});

test('Branch Manager can change own stock but cannot change another branch', async (t) => {
  const f = fixture(t);
  const manager = { role: 'BRANCH_MANAGER', personId: 1, branchId: 1 };
  await inventoryService.change(manager, 1, 1, { quantity: 2 }, true);
  assert.equal(f.stock(), 6);
  await assert.rejects(inventoryService.change(manager, 2, 1, { quantity: 2 }, true), { status: 403 });
  assert.equal(f.stock(), 6);
});

test('inactive Admin and expired manager assignment cannot mutate stock', async (t) => {
  for (const user of [{ role: 'ADMIN', personId: 6 }, { role: 'BRANCH_MANAGER', personId: 1, branchId: 1 }]) {
    await t.test(user.role, async (t2) => {
      const f = fixture(t2, { active: false });
      await assert.rejects(inventoryService.change(user, 1, 1, { quantity: 1 }, true), { status: 403 });
      assert.equal(f.stock(), 4);
    });
  }
});

test('Admin gets NOT_FOUND for a missing branch without writing stock', async (t) => {
  const f = fixture(t, { branchExists: false });
  await assert.rejects(inventoryService.change({ role: 'ADMIN', personId: 6 }, 99, 1, { quantity: 1 }, true), { status: 404 });
  assert.equal(f.stock(), 4);
});

test('Receptionist and Member cannot directly invoke stock mutations', async (t) => {
  const f = fixture(t);
  for (const role of ['RECEPTIONIST', 'MEMBER']) {
    await assert.rejects(inventoryService.change({ role, branchId: 1 }, 1, 1, { quantity: 1 }, true), { status: 403 });
    assert.equal(f.stock(), 4);
  }
});
