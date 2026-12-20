'use strict';
// Unit tests of the sales module (S5-19, SCRUM-150): one block for each component, with the use case in the test names.
// Repositories come first: recordQueries() replaces query() before a repository is loaded.
const { describe } = require('node:test');

describe('lookup.repository.js', () => {
  // (): member search of the desk.
  const { assert } = require('../../helpers');
  const { it, beforeEach } = require('node:test');
  const db = require('../support').recordQueries();
  const repo = require('../../../src/modules/sales/lookup.repository');

  const ROW = { MemberID: 1, AccountID: 2, FullName: 'Hưng', PhoneNumber: '0901234567', TierID: 2, TierName: 'Gold', TierRank: 2, DiscountPercent: 5, AccountStatus: 'Active', Email: 'h@x.vn', ValidPackages: 1 };
  const MEMBER = { memberId: 1, accountId: 2, fullName: 'Hưng', phoneNumber: '0901234567', accountStatus: 'ACTIVE', tier: { tierId: 2, tierName: 'Gold', tierRank: 2, discountPercent: 5 } };
  beforeEach(() => db.reset());

  it('a search by phone returns the member with the tier as one object', async () => {
    db.reply([{ Total: 1 }], [ROW]);
    assert.deepEqual(await repo.members({ phone: '0901234567', page: 1, pageSize: 20 }), { total: 1, data: [MEMBER] });
    assert.deepEqual(db.last().params, { memberId: null, phone: '0901234567', q: '%%', skip: 0, pageSize: 20 });
    assert.doesNotMatch(db.last().text, /a\.Email/);
  });

  it('the desk profile adds the email and the number of valid packages', async () => {
    db.reply([{ Total: 1 }], [ROW]);
    const { data } = await repo.members({ memberId: 1, q: 'H', page: 3, pageSize: 10 }, { deskProfile: true });
    assert.deepEqual(data, [{ ...MEMBER, email: 'h@x.vn', validPackages: 1 }]);
    assert.deepEqual(db.last().params, { memberId: 1, phone: null, q: '%H%', skip: 20, pageSize: 10 });
  });
});

describe('sales.repository.js', () => {
  // (UC 2.31, 2.32): parameters and mapping, no database.
  const { assert } = require('../../helpers');
  const { it, beforeEach } = require('node:test');
  const db = require('../support').recordQueries();
  const repo = require('../../../src/modules/sales/sales.repository');

  const TX = { fake: 'tx' };
  const USER = { personId: 9, branchId: 1 };
  beforeEach(() => db.reset());

  it('cart reads the packages, the variants with the stock of the branch, and the tiers in one query', async () => {
    db.reply([{ PackageID: 2, Price: '900000' }], [{ VariantID: 3, Price: '120000', QuantityOnHand: 4 }], [{ TierID: 1, DiscountPercent: 0 }]);
    const cart = await repo.cart(TX, 1, { lines: [{ type: 'PACKAGE', packageId: 2 }, { type: 'PRODUCT', variantId: 3, quantity: 1 }] });
    assert.deepEqual(cart, { packages: [{ packageId: 2, price: 900000 }], variants: [{ variantId: 3, price: 120000, quantityOnHand: 4 }], tiers: [{ tierId: 1, discountPercent: 0 }] });
    assert.equal(db.calls.length, 1);
    assert.deepEqual(db.last().params, { packageIds: '[2]', variantIds: '[3]', branchId: 1 });
  });

  it('member maps the account status and locks the row only during the checkout', async () => {
    db.reply([{ MemberID: 1, NationalID: '079300012345', AccountStatus: 'Disabled' }]);
    assert.deepEqual(await repo.member(TX, 1, true), { memberId: 1, nationalId: '079300012345', accountStatus: 'DISABLED' });
    assert.match(db.last().text, /UPDLOCK/);
    assert.equal(await repo.member(TX, 99), undefined);
    assert.doesNotMatch(db.last().text, /UPDLOCK/);
  });

  it('INV-05: assignment is true only with an active assignment at the branch', async () => {
    assert.equal(await repo.assignment(TX, USER), false);
    db.reply([{ BranchID: 1 }]);
    assert.equal(await repo.assignment(TX, USER), true);
    assert.deepEqual(db.last().params, { employeeId: 9, branchId: 1 });
  });

  it('UC 2.1: createMember sends the profile with the hash and returns the new identifiers', async () => {
    db.reply([{ MemberID: 30, AccountID: 40 }]);
    const profile = { email: 'a@b.vn', fullName: 'An', phoneNumber: '0901234567', nationalId: '079300012345', gender: 'FEMALE', dateOfBirth: '2000-01-31' };
    assert.deepEqual(await repo.createMember(TX, profile, 'hash'), { memberId: 30, accountId: 40 });
    assert.deepEqual(db.last().params, { ...profile, gender: 'Female', passwordHash: 'hash' });
  });

  it('INV-10: createInvoice splits product and package lines; a walk-in customer has no member', async () => {
    db.reply([{ InvoiceID: 77 }]);
    const product = { type: 'PRODUCT', variantId: 3, quantity: 2 };
    const pkg = { type: 'PACKAGE', packageId: 2 };
    assert.equal(await repo.createInvoice(TX, USER, { paymentMethod: 'VNPAY', discountAmount: 5, lines: [product, pkg] }), 77);
    assert.deepEqual(db.last().params, {
      branchId: 1, employeeId: 9, memberId: null, paymentMethod: 'VNPay', discountAmount: 5, products: JSON.stringify([product]), packages: JSON.stringify([pkg]),
    });
  });

  it('UC 2.32: detail returns the invoice with its lines, or null', async () => {
    db.reply([{ InvoiceID: 5, TotalAmount: '300000', PaymentMethod: 'Cash' }], [{ VariantID: 3, LineAmount: '300000' }], []);
    assert.deepEqual(await repo.detail(null, 5), {
      invoice: { invoiceId: 5, totalAmount: 300000, paymentMethod: 'CASH' }, productLines: [{ variantId: 3, lineAmount: 300000 }], purchasedPackages: [],
    });
    db.reply([], [], []);
    assert.equal(await repo.detail(null, 99), null);
  });

  it('UC 2.32: list returns one page; missing branch and member mean all of them', async () => {
    db.reply([{ Total: 25 }], [{ InvoiceID: 5, TotalAmount: '1' }]);
    assert.deepEqual(await repo.list(null, { from: '2026-12-01', to: '2026-12-15', page: 3, pageSize: 10, branchId: 1, memberId: 7 }), { total: 25, data: [{ invoiceId: 5, totalAmount: 1 }] });
    assert.deepEqual(db.last().params, { branchId: 1, memberId: 7, from: '2026-12-01', to: '2026-12-15', skip: 20, pageSize: 10 });
    db.reply([{ Total: 0 }], []);
    assert.deepEqual(await repo.list(null, { from: 'a', to: 'b' }), { total: 0, data: [] });
    assert.deepEqual(db.last().params, { branchId: null, memberId: null, from: 'a', to: 'b', skip: 0, pageSize: 20 });
  });
});

describe('idempotency.js', () => {
  // (UC 2.31 repeated request). More cases: tests/unit/idempotency.test.js.
  const { assert } = require('../../helpers');
  const { it, beforeEach } = require('node:test');
  const { runOnce, clearAll } = require('../../../src/modules/sales/idempotency');

  beforeEach(() => clearAll());

  it('the order of the fields of the body does not matter, the order of the lines does', async () => {
    let runs = 0;
    const work = async () => (runs += 1);
    assert.equal(await runOnce(1, 'key-00000001', { a: 1, lines: [{ x: 1, y: 2 }, { z: 3 }] }, work), 1);
    assert.equal(await runOnce(1, 'key-00000001', { lines: [{ y: 2, x: 1 }, { z: 3 }], a: 1 }, work), 1);
    assert.throws(() => runOnce(1, 'key-00000001', { a: 1, lines: [{ z: 3 }, { x: 1, y: 2 }] }, work), { status: 409, code: 'IDEMPOTENCY_CONFLICT' });
    assert.equal(runs, 1);
  });

  it('BVA: a key has 8 to 128 letters, digits, "-" or "_"', async () => {
    const run = (key) => runOnce(1, key, {}, async () => 'ok');
    for (const key of ['a'.repeat(8), 'a'.repeat(128)]) assert.equal(await run(key), 'ok');
    for (const key of ['a'.repeat(7), 'a'.repeat(129), 'key 00000001', undefined]) assert.throws(() => run(key), { status: 422, code: 'VALIDATION_ERROR' });
  });
});

describe('lookup.routes.js', () => {
  // (): GET /members.
  const { assert, useFakes, restoreFakes } = require('../../helpers');
  const { it, before, after, afterEach } = require('node:test');
  const { startApp } = require('../support');
  const repo = require('../../../src/modules/sales/lookup.repository');
  const routes = require('../../../src/modules/sales/lookup.routes');

  let api;
  before(async () => { api = await startApp((app) => app.use(routes)); });
  after(() => api.stop());
  afterEach(() => restoreFakes());

  it('the member search is for the desk and the managers; only the Receptionist gets the desk profile', async () => {
    const seen = [];
    useFakes(repo, { members: async (filters, options) => { seen.push(options.deskProfile); return { data: [filters.phone], total: 1 }; } });
    assert.equal((await api.call('GET', '/members?phone=0901234567')).status, 401);
    for (const role of ['MEMBER', 'PT']) assert.equal((await api.call('GET', '/members', { role })).status, 403, role);
    const res = await api.call('GET', '/members?phone=0901234567', { role: 'RECEPTIONIST' });
    assert.deepEqual([res.status, res.data, res.meta], [200, ['0901234567'], { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 }]);
    await api.call('GET', '/members', { role: 'ADMIN' });
    assert.deepEqual(seen, [true, false]);
  });

  it('BVA: a phone of 15 characters is accepted, 16 is 422', async () => {
    useFakes(repo, { members: async () => ({ data: [], total: 0 }) });
    assert.equal((await api.call('GET', `/members?phone=${'1'.repeat(15)}`, { role: 'RECEPTIONIST' })).status, 200);
    assert.equal((await api.call('GET', `/members?phone=${'1'.repeat(16)}`, { role: 'RECEPTIONIST' })).status, 422);
  });
});

describe('pricing.js', () => {
  // (INV-08, LOY-02). The other rules are in tests/unit/pricing.test.js.
  const { assert } = require('../../helpers');
  const { it } = require('node:test');
  const { calculate } = require('../../../src/modules/sales/pricing');

  const line = (unitPrice, quantity = 1) => [{ unitPrice, quantity }];

  it('LOY-02 (BVA): 99,999 VND gives no point, 100,000 gives 1, 199,999 gives 1', () => {
    for (const [amount, points] of [[99999, 0], [100000, 1], [199999, 1], [200000, 2]]) assert.equal(calculate(line(amount), 0, 0, true).pointsToEarn, points, amount);
  });

  it('the discount can be the whole amount but not one VND more', () => {
    assert.equal(calculate(line(100000), 10, 90000, true).totalAmount, 0);
    assert.throws(() => calculate(line(100000), 10, 90001, true), { status: 422, code: 'DISCOUNT_EXCEEDS_SUBTOTAL' });
  });

  it('without a customer type the line is priced as a walk-in sale', () => {
    assert.deepEqual(calculate(line(100000, 3)), { subtotal: 300000, tierDiscountPercent: 0, tierDiscountAmount: 0, discountAmount: 0, totalAmount: 300000, pointsToEarn: 0 });
  });

  it('a quantity of 0, half an item or a negative price is 422', () => {
    for (const wrong of [line(1000, 0), line(1000, 0.5), line(1000, -1), line(-1)]) assert.throws(() => calculate(wrong, 0, 0, false), { status: 422, code: 'VALIDATION_ERROR' });
  });

  it('a tier percent outside 0-100 is a configuration error (BVA)', () => {
    assert.equal(calculate(line(100), 100, 0, true).totalAmount, 0);
    for (const percent of [-1, 101, 2.5]) assert.throws(() => calculate(line(100), percent, 0, true), /Invalid tier percent/);
  });
});

describe('sales.routes.js', () => {
  // (UC 2.31, 2.32): access, repeated request and paging.
  const { assert, useFakes, restoreFakes } = require('../../helpers');
  const { it, before, after, beforeEach, afterEach } = require('node:test');
  const { startApp } = require('../support');
  const { today } = require('../../../src/shared/salesUtils');
  const repo = require('../../../src/modules/sales/sales.repository');
  const service = require('../../../src/modules/sales/sales.service');
  const idempotency = require('../../../src/modules/sales/idempotency');
  const routes = require('../../../src/modules/sales/sales.routes');

  const BODY = { paymentMethod: 'CASH', expectedTotalAmount: 250000, lines: [{ type: 'PRODUCT', variantId: 3, quantity: 1 }] };
  let api;
  let created;
  before(async () => { api = await startApp((app) => app.use(routes)); });
  after(() => api.stop());
  beforeEach(() => {
    created = 0;
    idempotency.clearAll();
    useFakes(service, {
      preview: async (_user, body) => ({ totalAmount: 250000, discount: body.discountAmount }),
      checkout: async () => { created += 1; return { invoice: { invoiceId: 100 + created } }; },
      detail: async (user, id) => ({ id, role: user.role }),
    });
  });
  afterEach(() => restoreFakes());
  const pay = (key, body = BODY, role = 'RECEPTIONIST') => api.call('POST', '/invoices', { role, body, headers: key ? { 'Idempotency-Key': key } : {} });

  it('UC 2.31: only the Receptionist previews and pays', async () => {
    assert.equal((await api.call('POST', '/invoices/preview', { body: BODY })).status, 401);
    for (const role of ['MEMBER', 'BRANCH_MANAGER', 'ADMIN']) assert.equal((await pay('key-00000001', BODY, role)).status, 403, role);
    const draft = await api.call('POST', '/invoices/preview', { role: 'RECEPTIONIST', body: BODY });
    assert.deepEqual([draft.status, draft.data], [200, { totalAmount: 250000, discount: 0 }]);
    assert.equal(created, 0);
  });

  it('UC 2.31: the same request sent twice creates one invoice and gets the same answer', async () => {
    const [first, second] = await Promise.all([pay('key-00000001'), pay('key-00000001')]);
    assert.deepEqual([first.status, second.status, created], [201, 201, 1]);
    assert.deepEqual(second.data, first.data);
    assert.equal(first.headers.get('location'), '/api/v1/invoices/101');
  });

  it('UC 2.31: a used key with another cart is 409; a missing or short key is 422 (BVA: 8 characters)', async () => {
    assert.equal((await pay('12345678')).status, 201);
    assert.equal((await pay('12345678', { ...BODY, expectedTotalAmount: 1 })).code, 'IDEMPOTENCY_CONFLICT');
    assert.equal((await pay('1234567')).status, 422);
    assert.equal((await pay()).status, 422);
    assert.equal(created, 1);
  });

  it('UC 2.31: an empty cart, a quantity of 0 and two customers at once are 422', async () => {
    const newMember = { fullName: 'An', phoneNumber: '0901234567', nationalId: '079300012345', gender: 'MALE', dateOfBirth: '2000-01-01', email: 'a@b.vn' };
    for (const wrong of [{ lines: [] }, { lines: [{ type: 'PRODUCT', variantId: 3, quantity: 0 }] }, { memberId: 1, newMember }, { paymentMethod: 'CHEQUE' }]) {
      assert.equal((await pay('key-00000001', { ...BODY, ...wrong })).status, 422, JSON.stringify(wrong));
    }
    assert.equal(created, 0);
  });

  it('UC 2.32: the invoice list is limited to the branch and, for the Receptionist, to today', async () => {
    let filters;
    useFakes(repo, { list: async (_tx, f) => { filters = f; return { data: [{ invoiceId: 1 }], total: 21 }; } });
    const res = await api.call('GET', '/invoices', { role: 'RECEPTIONIST' });
    assert.deepEqual([res.status, res.meta.totalPages], [200, 2]);
    assert.deepEqual([filters.branchId, filters.from, filters.to], [1, today(), today()]);
    assert.equal((await api.call('GET', '/invoices?from=2020-01-01', { role: 'RECEPTIONIST' })).status, 403);
    assert.equal((await api.call('GET', '/invoices?branchId=2', { role: 'BRANCH_MANAGER' })).code, 'BRANCH_SCOPE_VIOLATION');
    assert.equal((await api.call('GET', '/invoices?date=2026-02-30', { role: 'ADMIN' })).status, 422);
    await api.call('GET', '/invoices?from=2020-01-01', { role: 'ADMIN' });
    assert.deepEqual([filters.branchId, filters.from], [null, '2020-01-01']);
  });

  it('UC 2.32: one invoice is for staff; a wrong id is 422', async () => {
    assert.deepEqual((await api.call('GET', '/invoices/5', { role: 'ADMIN' })).data, { id: 5, role: 'ADMIN' });
    assert.equal((await api.call('GET', '/invoices/5', { role: 'MEMBER' })).status, 403);
    assert.equal((await api.call('GET', '/invoices/abc', { role: 'ADMIN' })).status, 422);
  });
});

describe('sales.service.js', () => {
  // (UC 2.31, 2.32). The main checkout flows, the roll back and
  // the new-member rules are in tests/unit/checkout.test.js; this file adds the tier discount, stock limits and refusals.
  const { assert, rejectsWith, fakeTransaction, useFakes, restoreFakes } = require('../../helpers');
  const { describe, it, beforeEach, afterEach } = require('node:test');
  const unitOfWork = require('../../../src/db/unitOfWork');
  const salesUtils = require('../../../src/shared/salesUtils');
  const repo = require('../../../src/modules/sales/sales.repository');
  const memberRepository = require('../../../src/modules/member/member.repository');
  const service = require('../../../src/modules/sales/sales.service');

  const USER = { role: 'RECEPTIONIST', branchId: 1, personId: 9 };
  const TIERS = [
    { tierId: 1, tierName: 'Silver', tierRank: 1, minYearlyPoints: 0, discountPercent: 0 },
    { tierId: 2, tierName: 'Gold', tierRank: 2, minYearlyPoints: 100, discountPercent: 5 },
    { tierId: 3, tierName: 'Platinum', tierRank: 3, minYearlyPoints: 300, discountPercent: 10 },
  ];
  let member;
  let catalog;
  let invoices;
  beforeEach(() => {
    member = { memberId: 1, tierId: 2, tierName: 'Gold', tierRank: 2, loyaltyPoints: 150, pointsYear: 2026, accountStatus: 'ACTIVE' };
    catalog = {
      packages: [{ packageId: 2, packageName: 'Gym 1M', price: 1000000, isOnSale: true }],
      variants: [{ variantId: 3, productName: 'Whey', price: 250000, isOnSale: true, quantityOnHand: 5 }],
      tiers: TIERS,
    };
    invoices = [];
    useFakes(salesUtils, { today: () => '2026-12-15' });
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    useFakes(memberRepository, { findProfileDuplicates: async () => ({}) });
    useFakes(repo, {
      assignment: async () => true,
      member: async (_tx, id) => (id === 1 ? member : undefined),
      cart: async () => catalog,
      createInvoice: async (_tx, _user, body) => { invoices.push(body); return 5; },
      detail: async () => ({ invoice: { invoiceId: 5, totalAmount: invoices.at(-1).expectedTotalAmount }, productLines: [], purchasedPackages: [] }),
    });
  });
  afterEach(() => restoreFakes());

  const buy = (quantity, more = {}) => ({ lines: [{ type: 'PRODUCT', variantId: 3, quantity }], discountAmount: 0, ...more });
  const pkg = (more = {}) => ({ lines: [{ type: 'PACKAGE', packageId: 2 }], discountAmount: 0, ...more });

  describe('UC 2.31: totals and tier discount', () => {
    it('a Gold member gets 5% off, then the extra discount; points come from the amount paid (INV-08)', async () => {
      const draft = await service.preview(USER, { memberId: 1, discountAmount: 50000, lines: [...pkg().lines, ...buy(2).lines] });
      assert.deepEqual([draft.subtotal, draft.tierDiscountPercent, draft.tierDiscountAmount, draft.totalAmount, draft.pointsToEarn], [1500000, 5, 75000, 1375000, 13]);
      assert.deepEqual(draft.lines.map((l) => [l.name, l.quantity, l.unitPrice]), [['Whey', 2, 250000], ['Gym 1M', 1, 1000000]]);
    });

    it('LOY-06 (BVA): in a new year the tier comes from last year: 99 points Silver, 100 Gold, 300 Platinum', async () => {
      for (const [loyaltyPoints, percent] of [[99, 0], [100, 5], [299, 5], [300, 10]]) {
        member = { ...member, pointsYear: 2025, loyaltyPoints };
        assert.equal((await service.preview(USER, buy(1, { memberId: 1 }))).tierDiscountPercent, percent, `${loyaltyPoints} points`);
      }
    });

    it('checkout returns the points earned and the tier after the invoice', async () => {
      const result = await service.checkout(USER, pkg({ memberId: 1, paymentMethod: 'CASH', expectedTotalAmount: 950000 }));
      assert.equal(result.pointsEarned, 9);
      assert.deepEqual(result.memberTierAfter, { tierId: 2, tierName: 'Gold', tierRank: 2, loyaltyPoints: 150 });
      assert.equal(invoices.length, 1);
    });
  });

  describe('UC 2.31: refusals; nothing is saved', () => {
    afterEach(() => assert.equal(invoices.length, 0));

    it('INSUFFICIENT_STOCK (BVA): the last 5 items can be sold, 6 cannot', async () => {
      assert.equal((await service.preview(USER, buy(5))).totalAmount, 1250000);
      await rejectsWith(service.preview(USER, buy(6)), 409, 'INSUFFICIENT_STOCK');
      catalog.variants[0].quantityOnHand = 0;
      await rejectsWith(service.preview(USER, buy(1)), 409, 'INSUFFICIENT_STOCK');
    });

    it('a variant the branch never stocked is PRODUCT_NOT_STOCKED', async () => {
      catalog.variants[0].quantityOnHand = null;
      await rejectsWith(service.preview(USER, buy(1)), 409, 'PRODUCT_NOT_STOCKED');
    });

    it('an unknown or off-sale item is ITEM_NOT_FOR_SALE', async () => {
      catalog.variants[0].isOnSale = false;
      await rejectsWith(service.preview(USER, buy(1)), 409, 'ITEM_NOT_FOR_SALE');
      catalog.packages = [];
      await rejectsWith(service.preview(USER, pkg({ memberId: 1 })), 409, 'ITEM_NOT_FOR_SALE');
    });

    it('PRICE_CHANGED: one VND of difference stops the payment and gives the new total', async () => {
      await assert.rejects(service.checkout(USER, buy(1, { paymentMethod: 'CASH', expectedTotalAmount: 249999 })), (err) => {
        assert.deepEqual([err.status, err.code, err.details[0].totalAmount], [409, 'PRICE_CHANGED', 250000]);
        return true;
      });
    });

    it('an unknown member is 404, missing tiers are 503', async () => {
      await rejectsWith(service.preview(USER, buy(1, { memberId: 99 })), 404, 'NOT_FOUND');
      catalog.tiers = [];
      await rejectsWith(service.preview(USER, buy(1)), 503, 'SERVICE_UNAVAILABLE');
    });

    it('a new member born tomorrow is 422; born today is accepted (BVA)', async () => {
      await rejectsWith(service.preview(USER, pkg({ newMember: { dateOfBirth: '2026-12-16' } })), 422, 'VALIDATION_ERROR');
      assert.equal((await service.preview(USER, pkg({ newMember: { dateOfBirth: '2026-12-15' } }))).totalAmount, 1000000);
    });
  });

  describe('UC 2.32: reading an invoice', () => {
    const stored = (issuedAt, branchId = 1) => useFakes(repo, { detail: async (_tx, id) => (id === 5 ? { invoice: { branchId, issuedAt } } : null) });

    it('the Receptionist reads the invoices of today only; the Branch Manager also older ones', async () => {
      restoreFakes();
      useFakes(salesUtils, { today: () => '2026-12-15' });
      stored(new Date(2026, 11, 15, 23, 59));
      assert.equal((await service.detail(USER, 5)).invoice.branchId, 1);
      restoreFakes();
      useFakes(salesUtils, { today: () => '2026-12-15' });
      stored('2026-12-14T23:59:00');
      await rejectsWith(service.detail(USER, 5), 403, 'FORBIDDEN');
      assert.ok(await service.detail({ role: 'BRANCH_MANAGER', branchId: 1 }, 5));
    });

    it('an invoice of another branch is 403, except for the Admin; an unknown one is 404', async () => {
      restoreFakes();
      stored('2026-12-15', 2);
      await rejectsWith(service.detail({ role: 'BRANCH_MANAGER', branchId: 1 }, 5), 403, 'BRANCH_SCOPE_VIOLATION');
      assert.ok(await service.detail({ role: 'ADMIN' }, 5));
      await rejectsWith(service.detail({ role: 'ADMIN' }, 6), 404, 'NOT_FOUND');
    });

    it('localInvoiceDate pads the month and the day', () => {
      assert.equal(service.localInvoiceDate(new Date(2026, 0, 5)), '2026-01-05');
      assert.equal(service.localInvoiceDate('2026-01-05T10:00:00'), '2026-01-05');
    });
  });
});

describe('salesSchemas.js', () => {
  // Unit tests of shared/salesSchemas.js (S5-19, SCRUM-150): validation rules of the retail requests.
  const { assert } = require('../../helpers');
  const { it } = require('node:test');
  const s = require('../../../src/shared/salesSchemas');
  const { today } = require('../../../src/shared/salesUtils');

  const ok = (schema, value) => schema.safeParse(value).success;
  const MEMBER = { fullName: 'An', phoneNumber: '0901234567', nationalId: '079300012345', gender: 'MALE', dateOfBirth: '2000-01-01', email: 'a@b.vn' };
  const cart = (more) => ({ lines: [{ type: 'PACKAGE', packageId: 1 }], ...more });

  it('BVA of the basic values: id 1 to the largest SQL int, money 0 to 1,000 billion', () => {
    assert.deepEqual([0, 1, 2147483647, 2147483648].map((v) => ok(s.id, v)), [false, true, true, false]);
    assert.deepEqual([-1, 0, 1e12, 1e12 + 1, 0.5].map((v) => ok(s.money, v)), [false, true, true, false, false]);
    assert.deepEqual(['2028-02-29', '2026-02-29', '29/02/2028'].map((v) => ok(s.date, v)), [true, false, false]);
  });

  it('UC 2.1 (BVA): national ID of 12 digits, phone of 9 to 15 digits, birth date from 1900 to today', () => {
    const member = (change) => ok(s.preview, cart({ newMember: { ...MEMBER, ...change } }));
    assert.equal(member({}), true);
    assert.deepEqual([11, 12, 13].map((n) => member({ nationalId: '1'.repeat(n) })), [false, true, false]);
    assert.deepEqual([8, 9, 15, 16].map((n) => member({ phoneNumber: '1'.repeat(n) })), [false, true, true, false]);
    assert.deepEqual(['1899-12-31', '1900-01-01', today(), '2999-01-01'].map((dateOfBirth) => member({ dateOfBirth })), [false, true, true, false]);
  });

  it('PKG-02: sessions are required for PT and Spa packages only', () => {
    const pkg = (packageType, totalSessions) => ok(s.packageSchema, { packageName: 'A', durationDays: 30, packageType, totalSessions, price: 1 });
    assert.deepEqual([pkg('PT', 10), pkg('SPA', null), pkg('GYM', null), pkg('GYM', 5)], [true, false, true, false]);
  });

  it('an image is an https link or an uploaded file', () => {
    const image = (imageUrl) => ok(s.variantPatch, { imageUrl });
    assert.deepEqual(['https://x.vn/a.png', '/uploads/a.png', null, 'http://x.vn/a.png', 'javascript:alert(1)', '/etc/passwd'].map(image), [true, true, true, false, false, false]);
  });

  it('an empty text becomes null, "true" becomes a boolean and an empty change is refused', () => {
    assert.deepEqual(s.variantPatch.parse({ size: '  ' }), { size: null });
    assert.equal(s.list.parse({ includeOffSale: 'true' }).includeOffSale, true);
    assert.equal(ok(s.productPatch, {}), false);
  });

  it('UC 2.31: a package line has quantity 1; a customer is either an existing or a new member', () => {
    assert.equal(ok(s.preview, { lines: [{ type: 'PACKAGE', packageId: 1, quantity: 2 }] }), false);
    assert.equal(ok(s.checkout, cart({ memberId: 1, newMember: MEMBER, paymentMethod: 'CASH', expectedTotalAmount: 1 })), false);
    assert.equal(ok(s.checkout, cart({ memberId: 1, paymentMethod: 'VNPAY', expectedTotalAmount: 1 })), true);
  });
});

describe('salesUtils.js', () => {
  // Unit tests of shared/salesUtils.js (S5-19, SCRUM-150): row mapping, branch scope and paging.
  const { assert } = require('../../helpers');
  const { it } = require('node:test');
  const { camel, rows, scope, pageMeta, fail, today } = require('../../../src/shared/salesUtils');

  it('camel renames the columns, turns money text into numbers and keeps identifiers as text', () => {
    assert.deepEqual(camel({ InvoiceID: 5, TotalAmount: '1500000', NationalID: '079300012345', PaymentMethod: 'VNPay', Price: null, Gender: null }),
      { invoiceId: 5, totalAmount: 1500000, nationalId: '079300012345', paymentMethod: 'VNPAY', price: null, gender: null });
    assert.equal(camel(undefined), undefined);
    assert.deepEqual(rows({ recordset: [{ MemberID: 1 }] }), [{ memberId: 1 }]);
  });

  it('money beyond the exact integers of JavaScript is refused instead of rounded (BVA)', () => {
    assert.equal(camel({ Price: String(Number.MAX_SAFE_INTEGER) }).price, Number.MAX_SAFE_INTEGER);
    assert.throws(() => camel({ Price: '9007199254740993' }), { status: 500, code: 'INTERNAL_ERROR' });
  });

  it('scope: staff use their own branch, the Admin every branch', () => {
    assert.equal(scope({ role: 'RECEPTIONIST', branchId: 1 }, '1'), 1);
    assert.equal(scope({ role: 'ADMIN' }, '7'), 7);
    assert.throws(() => scope({ role: 'BRANCH_MANAGER', branchId: 1 }, 2), { status: 403, code: 'BRANCH_SCOPE_VIOLATION' });
  });

  it('pageMeta counts the pages (BVA: 0, 20, 21 items)', () => {
    assert.deepEqual([0, 20, 21].map((n) => pageMeta(1, 20, n).totalPages), [0, 1, 2]);
  });

  it('fail uses one text for both languages when only one is given; today is yyyy-MM-dd', () => {
    assert.throws(() => fail(409, 'X', 'a'), (err) => err.status === 409 && err.code === 'X');
    assert.match(today(), /^\d{4}-\d{2}-\d{2}$/);
  });
});
