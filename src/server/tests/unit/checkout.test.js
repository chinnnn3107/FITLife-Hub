'use strict';
// Unit tests of the counter checkout (sales.service.js) without SQL Server.
// The repository, the transaction and the clock are replaced with fakes (t.mock.method).
const { test } = require('node:test');
const assert = require('node:assert/strict');
Object.assign(process.env, { NODE_ENV: 'test', DB_SERVER: 'unused', DB_USER: 'unused', DB_PASSWORD: 'unused', JWT_SECRET: 'checkout-test-secret-'.repeat(3), LOG_LEVEL: 'silent' });
const salesService = require('../../src/modules/sales/sales.service');
const salesRepository = require('../../src/modules/sales/sales.repository');
const memberRepository = require('../../src/modules/member/member.repository');
const passwordHasher = require('../../src/modules/identity/passwordHasher');
const unitOfWork = require('../../src/db/unitOfWork');
const salesUtils = require('../../src/shared/salesUtils');

const user = { role: 'RECEPTIONIST', branchId: 1, personId: 2 };
const tiers = [
  { tierId: 1, tierRank: 1, minYearlyPoints: 0, discountPercent: 0 },
  { tierId: 2, tierRank: 2, minYearlyPoints: 100, discountPercent: 5 },
];

// A fake database kept in memory. A transaction works on a copy, and the copy is kept only when it succeeds,
// like a real rollback. options: failure ('package' | 'loyalty'), quantity (stock), memberPoints, pointsYear.
function fixture(t, options = {}) {
  const quantity = options.quantity ?? 10;
  let db = {
    invoices: [],
    packages: [],
    members: [{ memberId: 1, tierId: 1, loyaltyPoints: options.memberPoints ?? 99, pointsYear: options.pointsYear ?? 2026, accountStatus: options.accountStatus ?? 'ACTIVE' }],
    stock: quantity,
  };
  const hashedValues = [];

  t.mock.method(unitOfWork, 'withTransaction', async function (work) {
    const tx = structuredClone(db);
    const result = await work(tx);
    db = tx;
    return result;
  });
  t.mock.method(salesUtils, 'today', () => '2026-11-15');
  t.mock.method(passwordHasher, 'hash', async function (value) {
    hashedValues.push(value);
    return 'stored-hash-sentinel';
  });

  t.mock.method(salesRepository, 'assignment', async () => true);
  t.mock.method(memberRepository, 'findProfileDuplicates', async () => options.duplicates ?? { phone: false, nationalId: false, email: false });
  t.mock.method(salesRepository, 'member', async (tx, id) => structuredClone((tx || db).members.find((m) => m.memberId === id)));
  t.mock.method(salesRepository, 'cart', async (tx) => ({
    packages: [
      { packageId: 1, price: 100000, packageType: 'GYM', isOnSale: true },
      { packageId: 2, price: 100000, packageType: 'PT', isOnSale: true },
    ],
    variants: [{ variantId: 1, price: 100000, isOnSale: true, quantityOnHand: tx.stock }],
    tiers: tiers,
  }));
  t.mock.method(salesRepository, 'createMember', async (tx) => {
    tx.members.push({ memberId: 2, accountId: 20, tierId: 1, loyaltyPoints: 0, pointsYear: 2026 });
    return { memberId: 2, accountId: 20, passwordHash: 'stored-hash-sentinel', password: 'must-not-be-returned' };
  });
  t.mock.method(salesRepository, 'createInvoice', async (tx, _user, body) => {
    tx.invoices.push({ invoiceId: 1, memberId: body.memberId, totalAmount: body.expectedTotalAmount });
    for (const line of body.lines) {
      if (line.type === 'PRODUCT') tx.stock -= line.quantity;
      else tx.packages.push(line);
    }
    if (options.failure === 'package') throw new Error('package failed');
    const member = tx.members.find((m) => m.memberId === body.memberId);
    if (member) {
      member.loyaltyPoints += Math.floor(body.expectedTotalAmount / 100000);
      if (member.loyaltyPoints >= 100) member.tierId = 2;
    }
    if (options.failure === 'loyalty') throw new Error('loyalty failed');
    return 1;
  });
  t.mock.method(salesRepository, 'detail', async (tx) => ({ invoice: tx.invoices.at(-1), productLines: [], purchasedPackages: tx.packages }));

  return { hashedValues, state: () => structuredClone(db) };
}

const cart = { memberId: 1, discountAmount: 0, lines: [{ type: 'PRODUCT', variantId: 1, quantity: 1 }] };
const checkout = { ...cart, paymentMethod: 'CASH', expectedTotalAmount: 100000 };

test('preview does not save any business data', async (t) => {
  const f = fixture(t);
  const before = f.state();
  const draft = await salesService.preview(user, cart);
  assert.equal(draft.totalAmount, 100000);
  assert.deepEqual(f.state(), before);
});

test('successful checkout commits once and raises tier after applying the old tier', async (t) => {
  const f = fixture(t);
  const result = await salesService.checkout(user, checkout);
  assert.equal(result.pointsEarned, 1);
  assert.equal(result.memberTierAfter.tierId, 2);
  assert.equal(f.state().stock, 9);
  assert.equal(f.state().invoices[0].totalAmount, 100000);
  const next = await salesService.preview(user, cart);
  assert.equal(next.tierDiscountPercent, 5);
  assert.equal(next.totalAmount, 95000);
});

for (const failure of ['package', 'loyalty']) {
  test(`injected ${failure} failure rolls back new member, invoice, stock, packages and points`, async (t) => {
    const f = fixture(t, { failure });
    const before = f.state();
    const body = {
      ...checkout,
      memberId: undefined,
      newMember: { fullName: 'New member', dateOfBirth: '2000-01-01', gender: 'MALE' },
      lines: [{ type: 'PRODUCT', variantId: 1, quantity: 1 }, { type: 'PACKAGE', packageId: 1 }],
      expectedTotalAmount: 200000,
    };
    await assert.rejects(salesService.checkout(user, body), new RegExp(failure));
    assert.deepEqual(f.state(), before);
  });
}

test('a new member with a used phone and email is rejected with those fields (UC 2.1 alt. flow 1)', async (t) => {
  const f = fixture(t, { duplicates: { phone: true, nationalId: false, email: true } });
  const before = f.state();
  const body = {
    ...checkout,
    memberId: undefined,
    newMember: { fullName: 'New member', phoneNumber: '0901234567', email: 'adam.nelson@gmail.com', dateOfBirth: '2000-01-01', gender: 'MALE' },
    lines: [{ type: 'PACKAGE', packageId: 1 }],
    expectedTotalAmount: 100000,
  };
  await assert.rejects(salesService.checkout(user, body), (err) => {
    assert.equal(err.code, 'DUPLICATE_VALUE');
    assert.deepEqual(err.details.map((d) => d.field), ['newMember.phoneNumber', 'newMember.email']);
    return true;
  });
  assert.deepEqual(f.state(), before);
});

test('price change is rejected before any data is written and returns the revised total (B003)', async (t) => {
  const f = fixture(t);
  const before = f.state();
  const { totalAmount } = await salesService.preview(user, checkout);
  await assert.rejects(salesService.checkout(user, { ...checkout, expectedTotalAmount: 99999 }), (err) => {
    assert.equal(err.code, 'PRICE_CHANGED');
    assert.deepEqual(err.details, [{ field: 'expectedTotalAmount', code: 'PRICE_CHANGED', totalAmount }]);
    return true;
  });
  assert.deepEqual(f.state(), before);
});

test('insufficient stock is rejected', async (t) => {
  fixture(t, { quantity: 0 });
  await assert.rejects(salesService.preview(user, cart), { code: 'INSUFFICIENT_STOCK' });
});

test('walk-in can buy products without discount or points', async (t) => {
  fixture(t);
  const result = await salesService.checkout(user, { ...checkout, memberId: undefined });
  assert.equal(result.pointsEarned, 0);
  assert.equal(result.memberTierAfter, null);
});

test('walk-in cannot get any discount', async (t) => {
  fixture(t);
  await assert.rejects(salesService.preview(user, { ...cart, memberId: undefined, discountAmount: 1 }), { status: 422 });
});

test('package without a member is rejected', async (t) => {
  fixture(t);
  const body = { discountAmount: 0, lines: [{ type: 'PACKAGE', packageId: 1 }] };
  await assert.rejects(salesService.preview(user, body), { code: 'MEMBER_REQUIRED' });
});

test('new customer buying only products is rejected', async (t) => {
  fixture(t);
  await assert.rejects(salesService.preview(user, { ...cart, memberId: undefined, newMember: {} }), { code: 'MEMBER_REQUIRED' });
});

test('a PT package is sold without a trainer (PKG-07)', async (t) => {
  fixture(t);
  const body = { ...cart, lines: [{ type: 'PACKAGE', packageId: 2 }] };
  assert.equal((await salesService.preview(user, body)).totalAmount, 100000);
});

test('a locked member cannot buy a package (UC 2.5)', async (t) => {
  fixture(t, { accountStatus: 'DISABLED' });
  const body = { ...cart, lines: [{ type: 'PACKAGE', packageId: 1 }] };

  await assert.rejects(salesService.preview(user, body), { status: 409, code: 'MEMBER_ACCOUNT_DISABLED' });
});

test('a locked member cannot renew a package at checkout, and nothing is saved', async (t) => {
  const db = fixture(t, { accountStatus: 'DISABLED' });
  const body = { ...checkout, lines: [{ type: 'PACKAGE', packageId: 1 }] };

  await assert.rejects(salesService.checkout(user, body), { code: 'MEMBER_ACCOUNT_DISABLED' });

  assert.equal(db.state().invoices.length, 0);
  assert.equal(db.state().packages.length, 0);
});

test('a locked member can still buy products', async (t) => {
  fixture(t, { accountStatus: 'DISABLED' });

  const draft = await salesService.preview(user, cart);

  assert.equal(draft.totalAmount, 100000);
});

test('assignment revoked between login and checkout is rejected', async (t) => {
  fixture(t);
  salesRepository.assignment.mock.mockImplementation(async () => false);
  await assert.rejects(salesService.checkout(user, checkout), { status: 403 });
});

test('repeated variants are combined before stock validation', async (t) => {
  fixture(t, { quantity: 1 });
  await assert.rejects(salesService.preview(user, { ...cart, lines: [...cart.lines, ...cart.lines] }), { code: 'INSUFFICIENT_STOCK' });
});

test('year-start preview uses last year points without changing member', async (t) => {
  const f = fixture(t, { memberPoints: 100, pointsYear: 2025 });
  const before = f.state();
  const draft = await salesService.preview(user, cart);
  assert.equal(draft.tierDiscountPercent, 5);
  assert.deepEqual(f.state(), before);
});

test('a missed loyalty year resets effective preview tier to the lowest', async (t) => {
  fixture(t, { memberPoints: 100, pointsYear: 2024 });
  assert.equal((await salesService.preview(user, cart)).tierDiscountPercent, 0);
});

test('new-member checkout returns identifiers only, never a password or password hash', async (t) => {
  const f = fixture(t);
  const result = await salesService.checkout(user, {
    discountAmount: 0,
    paymentMethod: 'CASH',
    expectedTotalAmount: 100000,
    newMember: { fullName: 'New member', dateOfBirth: '2000-01-01', gender: 'MALE' },
    lines: [{ type: 'PACKAGE', packageId: 1 }],
  });
  assert.deepEqual(result.newMember, { memberId: 2, accountId: 20 });
  assert.equal(f.hashedValues.length, 1);
  const response = JSON.stringify(result);
  assert.equal(response.includes(f.hashedValues[0]), false);
  assert.equal(response.includes('stored-hash-sentinel'), false);
  assert.equal(response.includes('must-not-be-returned'), false);
});

test('a database-calculated total different from the confirmed amount rolls back every write', async (t) => {
  const f = fixture(t);
  const before = f.state();
  salesRepository.detail.mock.mockImplementation(async (tx) => ({
    invoice: { ...tx.invoices.at(-1), totalAmount: 100001 },
    productLines: [],
    purchasedPackages: tx.packages,
  }));
  await assert.rejects(salesService.checkout(user, checkout), { code: 'PRICE_CHANGED' });
  assert.deepEqual(f.state(), before);
});
