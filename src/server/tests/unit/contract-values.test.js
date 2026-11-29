'use strict';
// API Contract v1.2, Table 7 and Section 3.2: retail and POS answers use the API enumeration values
// and the BRANCH_SCOPE_VIOLATION code.
const test = require('node:test');
const assert = require('node:assert/strict');
const s = require('../../src/shared/salesSchemas');
const { camel, scope } = require('../../src/shared/salesUtils');

test('product type is sent with the API value and stored with the database value', () => {
  const parsed = s.product.parse({ productName: 'Bottle', productType: 'WATER_BOTTLE', variants: [{ price: 100000 }] });
  assert.equal(parsed.productType, 'WaterBottle');
  assert.equal(s.product.safeParse({ productName: 'Bottle', productType: 'WaterBottle', variants: [{ price: 1 }] }).success, false);
  assert.equal(s.list.parse({ productType: 'YOGA_MAT' }).productType, 'YogaMat');
});

test('rows read from the database return the API enumeration values', () => {
  const row = camel({ ProductType: 'WheyProtein', PackageType: 'Gym', PaymentMethod: 'VNPay', AccountStatus: 'Active', Gender: 'Female' });
  assert.deepEqual(row, {
    productType: 'WHEY_PROTEIN',
    packageType: 'GYM',
    paymentMethod: 'VNPAY',
    accountStatus: 'ACTIVE',
    gender: 'FEMALE',
  });
  assert.equal(camel({ PackageType: 'PT' }).packageType, 'PT');
});

test('a merged package row still passes the package rules', () => {
  assert.equal(
    s.packageSchema.safeParse({ packageName: 'PT 12', durationDays: 90, packageType: 'PT', totalSessions: 12, price: 1, isOnSale: true }).success,
    true,
  );
  assert.equal(
    s.packageSchema.safeParse({ packageName: 'Gym', durationDays: 30, packageType: 'GYM', totalSessions: null, price: 1, isOnSale: true }).success,
    true,
  );
});

test('a new member born in the future is refused on the dateOfBirth field (B009)', () => {
  const newMember = { fullName: 'Future Baby', phoneNumber: '0977200002', nationalId: '079300200002', gender: 'MALE', dateOfBirth: '2999-01-01', email: 'future@example.test' };
  const cart = { newMember: newMember, lines: [{ type: 'PACKAGE', packageId: 1 }] };

  const result = s.preview.safeParse(cart);
  assert.equal(result.success, false);
  assert.deepEqual(result.error.issues.map((issue) => issue.path.join('.')), ['newMember.dateOfBirth']);

  newMember.dateOfBirth = '1999-05-05';
  assert.equal(s.preview.safeParse(cart).success, true);
});

test('another branch is 403 BRANCH_SCOPE_VIOLATION', () => {
  assert.throws(() => scope({ role: 'BRANCH_MANAGER', branchId: 1 }, 2), (e) => e.status === 403 && e.code === 'BRANCH_SCOPE_VIOLATION');
  assert.equal(scope({ role: 'ADMIN', branchId: null }, 2), 2);
});
