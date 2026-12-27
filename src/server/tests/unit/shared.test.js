'use strict';
// S5-14: the helpers of src/shared used by every module.
const { test, afterEach } = require('node:test');
const { assert, at, useFakes, restoreFakes } = require('../helpers');
const clock = require('../../src/shared/clock');
const dates = require('../../src/shared/dates');
const time = require('../../src/shared/time');
const { mapDbError, isDeadlock } = require('../../src/shared/dbErrors');
const { Role, PaymentMethod } = require('../../src/shared/enums');
const errors = require('../../src/shared/errors');
const { offsetOf, buildMeta, pageQuery } = require('../../src/shared/pagination');
const response = require('../../src/shared/response');
const salesUtils = require('../../src/shared/salesUtils');
const schemas = require('../../src/shared/salesSchemas');

afterEach(restoreFakes);

const evening = at('2026-03-05 18:07:09');

test('clock.now is the current time and can be replaced by a test', () => {
  assert.ok(Math.abs(clock.now() - Date.now()) < 5000);
  useFakes(clock, { now: () => evening });
  assert.equal(clock.now(), evening);
});

test('dates: the date formats of the API Contract (Table 4), null stays null', () => {
  assert.equal(dates.toIsoDate(evening), '2026-03-05');
  assert.equal(dates.toIsoDate('2026-03-05T18:07:09'), '2026-03-05');
  assert.equal(dates.toTime(evening), '18:07');
  assert.equal(dates.toTime('18:07:09'), '18:07');
  assert.equal(dates.toIsoDateTime(evening), '2026-03-05T18:07:09+07:00');
  for (const format of [dates.toIsoDate, dates.toTime, dates.toIsoDateTime]) {
    assert.equal(format(null), null);
    assert.equal(format(undefined), null);
  }
  assert.match(dates.today(), /^\d{4}-\d{2}-\d{2}$/);
});

test('time: ISO text with the offset of Vietnam, null stays null', () => {
  assert.equal(time.toIsoLocal(evening), '2026-03-05T18:07:09+07:00');
  assert.equal(time.toIsoLocal('2026-03-05T11:07:09Z'), '2026-03-05T18:07:09+07:00');
  assert.equal(time.toIsoLocal(null), null);
});

test('time.isWithinOpeningHours: the opening time is inside, the closing time is outside (CHK-04)', () => {
  const open = (text) => time.isWithinOpeningHours(at(`2026-03-05 ${text}`), '06:00', '22:00:00');
  assert.deepEqual(['05:59:59', '06:00:00', '21:59:59', '22:00:00'].map(open), [false, true, true, false]);
});

test('dbErrors: each SQL Server error number becomes the code of the API Contract', () => {
  const expected = [
    [2627, 409, 'DUPLICATE_VALUE'], [2601, 409, 'DUPLICATE_VALUE'],
    [547, 409, 'BUSINESS_RULE_VIOLATION'], [50001, 409, 'BUSINESS_RULE_VIOLATION'], [59999, 409, 'BUSINESS_RULE_VIOLATION'],
    [1205, 503, 'SERVICE_UNAVAILABLE'],
    [50064, 409, 'INSUFFICIENT_STOCK'], [50101, 422, 'MEMBER_REQUIRED'], [50150, 404, 'NOT_FOUND'],
  ];
  for (const [number, status, code] of expected) {
    const { status: s, code: c, dbNumber } = mapDbError({ number });
    assert.deepEqual([s, c, dbNumber], [status, code, number]);
  }
  assert.equal(mapDbError({ number: 208 }), null); // an unknown SQL error stays a 500
  assert.equal(mapDbError(new Error('not SQL')), null);
  assert.equal(mapDbError(null), null);
});

test('dbErrors.isDeadlock: true for error 1205, before and after mapDbError', () => {
  assert.equal(isDeadlock({ number: 1205 }), true);
  assert.equal(isDeadlock(mapDbError({ number: 1205 })), true);
  assert.equal(isDeadlock({ number: 547 }), false);
  assert.equal(isDeadlock(null), false);
});

test('enums: API value to database value and back', () => {
  assert.equal(Role.toDb('BRANCH_MANAGER'), 'BranchManager');
  assert.equal(Role.toApi('BranchManager'), 'BRANCH_MANAGER');
  assert.deepEqual(PaymentMethod.values, ['CASH', 'VNPAY', 'CARD']);
  assert.equal(Role.toDb(null), null);
  assert.equal(Role.toDb(undefined), undefined);
  assert.equal(Role.toApi(undefined), null);
  assert.equal(Role.toApi('Owner'), 'Owner'); // unknown value: returned unchanged
});

test('errors: the status, code and texts of each error', () => {
  const { msg } = errors;
  const expected = [
    [errors.badRequest(), 400, 'BAD_REQUEST'], [errors.unauthenticated(), 401, 'UNAUTHENTICATED'],
    [errors.forbidden(), 403, 'FORBIDDEN'], [errors.branchScopeViolation(), 403, 'BRANCH_SCOPE_VIOLATION'],
    [errors.notFound(), 404, 'NOT_FOUND'], [errors.conflict('PT_SLOT_TAKEN', msg('a', 'b')), 409, 'PT_SLOT_TAKEN'],
    [errors.validation([]), 422, 'VALIDATION_ERROR'],
  ];
  for (const [error, status, code] of expected) {
    assert.ok(error instanceof errors.AppError);
    assert.deepEqual([error.status, error.code], [status, code]);
    assert.ok(error.i18n.vi && error.i18n.en);
  }
  for (const make of [errors.badRequest, errors.unauthenticated, errors.forbidden]) {
    assert.deepEqual(make(msg('tự đặt', 'custom')).i18n, { vi: 'tự đặt', en: 'custom' });
  }
  assert.deepEqual(errors.notFound('member', msg('a', 'b')).details, [{ resource: 'member' }]);
  assert.equal(errors.notFound().details, undefined);
  assert.deepEqual(new errors.AppError(409, 'X', 'one text').i18n, { vi: 'one text', en: 'one text' });
});

test('pagination: default page, SQL offset and meta', () => {
  assert.deepEqual(pageQuery.parse({}), { page: 1, pageSize: 20 });
  assert.equal(pageQuery.safeParse({ pageSize: '101' }).success, false);
  assert.deepEqual(offsetOf({ page: 3, pageSize: 20 }), { offset: 40, limit: 20 });
  assert.deepEqual(buildMeta({ page: 1, pageSize: 20 }, 41), { page: 1, pageSize: 20, totalItems: 41, totalPages: 3 });
  assert.equal(buildMeta({ page: 1, pageSize: 20 }, 0).totalPages, 1);
});

test('response: 200 with and without meta, 201 with and without Location, 204', () => {
  const sent = [];
  const res = {
    status(code) { sent.push(code); return this; },
    json(body) { sent.push(body); },
    setHeader(name, value) { sent.push(`${name}: ${value}`); },
    end() { sent.push('end'); },
  };
  response.ok(res, [1]);
  response.ok(res, [1], { page: 1 });
  response.created(res, { id: 7 }, '/api/v1/members/7');
  response.created(res, { id: 8 });
  response.noContent(res);
  assert.deepEqual(sent, [
    200, { data: [1] }, 200, { data: [1], meta: { page: 1 } },
    'Location: /api/v1/members/7', 201, { data: { id: 7 } }, 201, { data: { id: 8 } }, 204, 'end',
  ]);
});

test('salesUtils: one text is used for both languages, an unsafe amount is refused, empty rows stay empty', () => {
  assert.throws(() => salesUtils.fail(409, 'X', 'text'), (err) => err.status === 409 && err.i18n.en === 'text');
  assert.throws(() => salesUtils.camel({ TotalAmount: '9007199254740993' }), { status: 500, code: 'INTERNAL_ERROR' });
  assert.equal(salesUtils.camel(null), null);
  assert.deepEqual(salesUtils.rows({ recordset: [{ InvoiceID: 1, PaymentMethod: 'VNPay' }] }), [{ invoiceId: 1, paymentMethod: 'VNPAY' }]);
  assert.deepEqual(salesUtils.pageMeta(1, 20, 21), { page: 1, pageSize: 20, totalItems: 21, totalPages: 2 });
});

test('salesSchemas: a sold image is https or an upload, a birth date is in the past, only PT and Spa have sessions (PKG-02)', () => {
  const pack = { packageName: 'Gym 30', durationDays: 30, packageType: 'GYM', totalSessions: null, price: 100000 };
  const ok = (body) => schemas.packageSchema.safeParse(body).success;
  assert.equal(ok(pack), true);
  assert.equal(ok({ ...pack, totalSessions: 10 }), false);
  assert.equal(ok({ ...pack, packageType: 'PT' }), false);
  assert.equal(ok({ ...pack, packageType: 'SPA', totalSessions: 10 }), true);
  assert.equal(ok({ ...pack, price: 0 }), false);
  assert.equal(ok({ ...pack, imageUrl: 'https://cdn.example/a.png' }), true);
  assert.equal(ok({ ...pack, imageUrl: '/uploads/a.png' }), true);
  assert.equal(ok({ ...pack, imageUrl: 'http://cdn.example/a.png' }), false);
  assert.equal(schemas.packagePatch.safeParse({}).success, false);

  const person = { fullName: 'A', phoneNumber: '0900000001', nationalId: '012345678901', gender: 'MALE', email: 'a@example.com' };
  const cart = (dateOfBirth, more) => schemas.preview.safeParse({ newMember: { ...person, dateOfBirth }, lines: [{ type: 'PACKAGE', packageId: 1 }], ...more }).success;
  assert.equal(cart('2000-01-01'), true);
  assert.equal(cart('2999-01-01'), false);
  assert.equal(cart('1899-12-31'), false);
  assert.equal(cart('2000-01-01', { memberId: 1 }), false); // never two customers
});
