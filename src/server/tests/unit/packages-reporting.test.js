'use strict';
require('../helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const catalogue = require('../../src/modules/catalogue/catalogue.service');
const catalogueRepository = require('../../src/modules/catalogue/catalogue.repository');
const membership = require('../../src/modules/membership/membership.service');
const membershipRepository = require('../../src/modules/membership/membership.repository');
const reporting = require('../../src/modules/reporting/reporting.service');
const reportingRepository = require('../../src/modules/reporting/reporting.repository');
const unitOfWork = require('../../src/db/unitOfWork');
const { mapDbError } = require('../../src/shared/dbErrors');

const member = { role: 'MEMBER', personId: 12 };
const admin = { role: 'ADMIN' };
const manager = { role: 'BRANCH_MANAGER', branchId: 1 };
const packageRow = { packageType: 'SPA', durationDays: 30, totalSessions: 3, isOnSale: true, isSold: true };

test('UC 2.7 public package list defaults to on-sale packages and forwards the type filter', async (t) => {
  const list = t.mock.method(catalogueRepository, 'listPackages', async () => []);
  await catalogue.list({ packageType: 'SPA' });
  assert.deepEqual(list.mock.calls[0].arguments, [null, { packageType: 'SPA', includeOffSale: false }]);
});

test('UC 2.7 public details hide off-sale packages', async (t) => {
  t.mock.method(catalogueRepository, 'findPackage', async () => ({ ...packageRow, isOnSale: false }));
  await assert.rejects(catalogue.get(1), { code: 'NOT_FOUND' });
});

test('UC 2.7 Admin can opt in to off-sale package listings', async (t) => {
  const list = t.mock.method(catalogueRepository, 'listPackages', async () => []);
  await catalogue.list({ includeOffSale: true }, admin);
  assert.equal(list.mock.calls[0].arguments[1].includeOffSale, true);
});

test('UC 2.8 own packages forward type and state and provide pagination', async (t) => {
  const items = [{ purchasedPackageId: 20, state: 'USED_UP', remainingSessions: 0, invoiceId: 4 }];
  const list = t.mock.method(membershipRepository, 'list', async () => ({ items, totalItems: 1 }));
  const result = await membership.listForMember(12, { page: 1, pageSize: 5, state: 'USED_UP', packageType: 'SPA' }, member);
  assert.deepEqual(list.mock.calls[0].arguments[1], { memberId: 12, state: 'USED_UP', packageType: 'SPA' });
  assert.deepEqual(result.data, items);
  assert.equal(result.meta.totalItems, 1);
});

test('UC 2.8 member cannot list or read another member’s packages', async (t) => {
  const list = t.mock.method(membershipRepository, 'list', async () => { throw new Error('Unexpected read'); });
  t.mock.method(membershipRepository, 'findById', async () => ({ member: { memberId: 10 } }));
  await assert.rejects(membership.listForMember(10, {}, member), { code: 'NOT_FOUND' });
  assert.equal(list.mock.callCount(), 0);
  await assert.rejects(membership.get(1, member), { code: 'NOT_FOUND' });
});

test('UC 2.8 no purchases returns an empty page', async (t) => {
  t.mock.method(membershipRepository, 'list', async () => ({ items: [], totalItems: 0 }));
  const result = await membership.listForMember(12, { page: 1, pageSize: 5 }, member);
  assert.deepEqual(result.data, []);
  assert.equal(result.meta.totalItems, 0);
});

test('UC 2.9 accepts a Spa package with a quota', async (t) => {
  const insert = t.mock.method(catalogueRepository, 'insertPackage', async () => 20);
  t.mock.method(catalogueRepository, 'findPackage', async () => packageRow);
  assert.deepEqual(await catalogue.create(packageRow), packageRow);
  assert.equal(insert.mock.calls[0].arguments[1].totalSessions, 3);
});

test('UC 2.9 rejects missing PT or Spa quota and rejects quotas on Gym or GroupClass', async (t) => {
  const insert = t.mock.method(catalogueRepository, 'insertPackage', async () => 20);
  for (const [packageType, totalSessions] of [['PT', null], ['SPA', null], ['GYM', 5], ['GROUP_CLASS', 5]]) {
    await assert.rejects(catalogue.create({ packageType, totalSessions }), { code: 'VALIDATION_ERROR' });
  }
  assert.equal(insert.mock.callCount(), 0);
});

test('UC 2.9 protects the sold package structure while permitting price and sales status changes', async (t) => {
  t.mock.method(unitOfWork, 'withTransaction', async (work) => work('transaction'));
  t.mock.method(catalogueRepository, 'findPackage', async () => packageRow);
  const update = t.mock.method(catalogueRepository, 'updatePackage', async () => {});
  await assert.rejects(catalogue.update(20, { durationDays: 90 }), { code: 'PACKAGE_ALREADY_SOLD' });
  await assert.rejects(catalogue.update(20, { totalSessions: 9 }), { code: 'PACKAGE_ALREADY_SOLD' });
  assert.equal(update.mock.callCount(), 0);
  await catalogue.update(20, { price: 100000, isOnSale: false });
  assert.deepEqual(update.mock.calls[0].arguments, ['transaction', 20, { price: 100000, isOnSale: false }]);
});

test('UC 2.32 daily totals are read within branch scope', async (t) => {
  const day = '2026-11-15';
  const totals = { branchId: 1, date: day, totalRevenue: 150000, invoiceCount: 1 };
  const daily = t.mock.method(reportingRepository, 'daily', async () => totals);
  assert.deepEqual(await reporting.daily(manager, 1, day), totals);
  assert.deepEqual(daily.mock.calls[0].arguments[0], { branchId: 1, from: day, to: day });
  assert.throws(() => reporting.daily(manager, 2, day), { code: 'BRANCH_SCOPE_VIOLATION' });
});

test('UC 2.33 passes all supported granularities through with the requested dates', async (t) => {
  const repo = t.mock.method(reportingRepository, 'revenue', async () => []);
  for (const granularity of ['DAY', 'MONTH', 'QUARTER', 'YEAR']) {
    assert.deepEqual(await reporting.revenue(manager, { granularity, from: '2026-11-01', to: '2026-11-30' }), []);
  }
  assert.deepEqual(repo.mock.calls.map(({ arguments: args }) => args[1].granularity), ['DAY', 'MONTH', 'QUARTER', 'YEAR']);
  assert.deepEqual(repo.mock.calls[0].arguments[0], { branchId: 1, from: '2026-11-01', to: '2026-11-30' });
});

test('UC 2.54 maps Spa procedure rejections to distinct API errors', () => {
  const failures = [
    [50150, 404, 'NOT_FOUND'],
    [50151, 409, 'NOT_A_SPA_PACKAGE'],
    [50152, 409, 'MEMBER_ACCOUNT_DISABLED'],
    [50153, 409, 'PACKAGE_NOT_VALID'],
    [50154, 409, 'NO_SESSIONS_LEFT'],
  ];
  for (const [number, status, code] of failures) {
    assert.match(mapDbError({ number }).message, /\S/);
    assert.equal(mapDbError({ number }).status, status);
    assert.equal(mapDbError({ number }).code, code);
  }
});
