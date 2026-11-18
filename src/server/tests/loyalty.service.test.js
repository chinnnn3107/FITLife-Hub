'use strict';
const { assert, at, fakeTransaction, rejectsWith, useFakes, restoreFakes } = require('./helpers');
const { describe, it, beforeEach } = require('node:test');
const loyaltyService = require('../src/modules/sales/loyalty.service');
const loyaltyRepository = require('../src/modules/sales/loyalty.repository');
const unitOfWork = require('../src/db/unitOfWork');
const clockModule = require('../src/shared/clock');
const { pointsForAmount, findTierForPoints, checkTierLadder } = loyaltyService;

/** Gives the real loyalty service the in-memory repository, transaction and clock of a test. */
function createLoyaltyService({ repo, withTransaction, now }) {
  restoreFakes();
  useFakes(loyaltyRepository, repo);
  useFakes(unitOfWork, { withTransaction });
  if (now) useFakes(clockModule, { now });
  return loyaltyService;
}

const DEFAULT_TIERS = [
  { TierID: 1, TierName: 'Silver', TierRank: 1, MinYearlyPoints: 0, DiscountPercent: 0 },
  { TierID: 2, TierName: 'Gold', TierRank: 2, MinYearlyPoints: 100, DiscountPercent: 5 },
  { TierID: 3, TierName: 'Platinum', TierRank: 3, MinYearlyPoints: 300, DiscountPercent: 10 },
];

/** In-memory MEMBER_TIER and MEMBER; applyYearStart follows sp_ApplyLoyaltyYearStart. */
function createFakeRepo() {
  const db = { tiers: DEFAULT_TIERS.map((t) => ({ ...t })), members: new Map(), nextTierId: 4, yearStartCalls: 0 };
  const tierOf = (id) => db.tiers.find((t) => t.TierID === id);
  const reached = (points) =>
    db.tiers.filter((t) => t.MinYearlyPoints <= points).sort((a, b) => b.MinYearlyPoints - a.MinYearlyPoints)[0];

  const repo = {
    async listTiers(_ex, { withCounts } = {}) {
      return [...db.tiers]
        .sort((a, b) => a.TierRank - b.TierRank)
        .map((t) => ({
          ...t,
          ...(withCounts ? { MemberCount: [...db.members.values()].filter((m) => m.TierID === t.TierID).length } : {}),
        }));
    },
    async findTierById(_ex, id) {
      return tierOf(id) || null;
    },
    async insertTier(_ex, t) {
      const row = {
        TierID: db.nextTierId++,
        TierName: t.tierName,
        TierRank: t.tierRank,
        MinYearlyPoints: t.minYearlyPoints,
        DiscountPercent: t.discountPercent,
      };
      db.tiers.push(row);
      return row.TierID;
    },
    async updateTier(_ex, id, t) {
      Object.assign(tierOf(id), {
        TierName: t.tierName,
        TierRank: t.tierRank,
        MinYearlyPoints: t.minYearlyPoints,
        DiscountPercent: t.discountPercent,
      });
      return 1;
    },
    async deleteTier(_ex, id) {
      db.tiers = db.tiers.filter((t) => t.TierID !== id);
      return 1;
    },
    async countMembersInTier(_ex, id) {
      return [...db.members.values()].filter((m) => m.TierID === id).length;
    },
    async findMemberLoyalty(_ex, memberId) {
      const m = db.members.get(memberId);
      if (!m) return null;
      const t = tierOf(m.TierID);
      return {
        ...m,
        TierName: t.TierName,
        TierRank: t.TierRank,
        MinYearlyPoints: t.MinYearlyPoints,
        DiscountPercent: t.DiscountPercent,
      };
    },
    async addPoints(_ex, memberId, points) {
      db.members.get(memberId).LoyaltyPoints += points;
    },
    async setMemberTier(_ex, memberId, tierId) {
      db.members.get(memberId).TierID = tierId;
    },
    async countMembersBeforeYear(_ex, year) {
      return [...db.members.values()].filter((m) => m.PointsYear < year).length;
    },
    async applyYearStart(_ex, year, memberId) {
      db.yearStartCalls += 1;
      for (const m of db.members.values()) {
        if (m.PointsYear >= year || (memberId != null && m.MemberID !== memberId)) continue;
        m.TierID = reached(m.PointsYear === year - 1 ? m.LoyaltyPoints : 0).TierID;
        m.LoyaltyPoints = 0;
        m.PointsYear = year;
      }
    },
  };
  const addMember = (id, { points = 0, year = 2026, tierId = 1 } = {}) =>
    db.members.set(id, {
      MemberID: id,
      FullName: `Member ${id}`,
      LoyaltyPoints: points,
      PointsYear: year,
      TierID: tierId,
    });
  return { db, repo, addMember };
}

describe('Tier rule service for the invoice transaction (S3-17)', () => {
  let fake;
  let service;
  let clock;

  beforeEach(() => {
    fake = createFakeRepo();
    clock = at('2026-11-15 10:00:00');
    service = createLoyaltyService({ repo: fake.repo, withTransaction: fakeTransaction, now: () => clock });
  });

  it('TC-LOY-01 points = floor(total / 100,000) (LOY-02)', () => {
    assert.equal(pointsForAmount(0), 0);
    assert.equal(pointsForAmount(99999), 0);
    assert.equal(pointsForAmount(100000), 1);
    assert.equal(pointsForAmount(5_534_000), 55);
  });

  it('TC-LOY-02 the highest tier reached by the points (LOY-05)', () => {
    const tiers = DEFAULT_TIERS.map((t) => ({
      tierId: t.TierID,
      tierRank: t.TierRank,
      minYearlyPoints: t.MinYearlyPoints,
    }));
    assert.equal(findTierForPoints(tiers, 0).tierId, 1);
    assert.equal(findTierForPoints(tiers, 99).tierId, 1);
    assert.equal(findTierForPoints(tiers, 100).tierId, 2);
    assert.equal(findTierForPoints(tiers, 299).tierId, 2);
    assert.equal(findTierForPoints(tiers, 300).tierId, 3);
    assert.equal(findTierForPoints(tiers, 5000).tierId, 3);
  });

  it('TC-LOY-03 an invoice that reaches 100 points raises Silver to Gold', async () => {
    fake.addMember(1, { points: 95 });
    const r = await service.addInvoicePoints({}, { memberId: 1, totalAmount: 550_000, issuedAt: clock });
    assert.equal(r.pointsEarned, 5);
    assert.equal(r.loyaltyPoints, 100);
    assert.equal(r.upgraded, true);
    assert.equal(r.tierBefore.tierName, 'Silver');
    assert.equal(r.tierAfter.tierName, 'Gold');
    assert.equal(fake.db.members.get(1).TierID, 2);
  });

  it('TC-LOY-04 a big invoice can skip a tier (Silver -> Platinum)', async () => {
    fake.addMember(1, { points: 10 });
    const r = await service.addInvoicePoints({}, { memberId: 1, totalAmount: 30_000_000, issuedAt: clock });
    assert.equal(r.tierAfter.tierName, 'Platinum');
  });

  it('TC-LOY-05 the tier is never lowered during the year (LOY-04)', async () => {
    fake.addMember(1, { points: 20, tierId: 2 }); // Gold kept from last year with few points this year
    const r = await service.addInvoicePoints({}, { memberId: 1, totalAmount: 100_000, issuedAt: clock });
    assert.equal(r.upgraded, false);
    assert.equal(r.tierAfter.tierName, 'Gold');
  });

  it('TC-LOY-06 the invoice keeps the discount of the tier before its points (INV-09)', async () => {
    fake.addMember(1, { points: 99 });
    const before = await service.prepareMemberForInvoice({}, 1, clock);
    assert.equal(before.discountPercent, 0);
    await service.addInvoicePoints({}, { memberId: 1, totalAmount: 200_000, issuedAt: clock });
    assert.equal((await service.prepareMemberForInvoice({}, 1, clock)).discountPercent, 5); // next purchase
  });

  it('TC-LOY-07 an invoice of the new year applies the year-start rule first (LOY-06, UC 2.41 AF1)', async () => {
    fake.addMember(1, { points: 150, year: 2026, tierId: 3 }); // Platinum, but only 150 points in 2026
    clock = at('2027-01-01 08:00:00');
    const prep = await service.prepareMemberForInvoice({}, 1, clock);
    assert.equal(prep.tierName, 'Gold'); // lowered from Platinum to the tier of 150 points
    assert.equal(prep.discountPercent, 5);
    const r = await service.addInvoicePoints({}, { memberId: 1, totalAmount: 1_000_000, issuedAt: clock });
    assert.equal(r.loyaltyPoints, 10); // 0 after the reset + 10
    assert.equal(fake.db.members.get(1).PointsYear, 2027);
  });

  it('TC-LOY-08 unknown member gives 404', async () => {
    await rejectsWith(service.addInvoicePoints({}, { memberId: 9, totalAmount: 1, issuedAt: clock }), 404, 'NOT_FOUND');
  });
});

describe('Yearly loyalty job (UC 2.41)', () => {
  it('TC-LOY-09 sets the tier from last year points, resets points, and is safe to repeat', async () => {
    const fake = createFakeRepo();
    const clock = at('2027-01-01 00:05:00');
    const service = createLoyaltyService({ repo: fake.repo, withTransaction: fakeTransaction, now: () => clock });
    fake.addMember(1, { points: 320, tierId: 2 }); // raised to Platinum
    fake.addMember(2, { points: 40, tierId: 2 }); // lowered to Silver
    fake.addMember(3, { points: 150, tierId: 2 }); // Gold kept
    fake.addMember(4, { points: 7, year: 2027, tierId: 1 }); // already processed by an early invoice

    assert.deepEqual(await service.closeLoyaltyYear(2027), { year: 2027, processed: 3 });
    const tierOf = (id) => fake.db.members.get(id).TierID;
    assert.deepEqual([tierOf(1), tierOf(2), tierOf(3), tierOf(4)], [3, 1, 2, 1]);
    assert.deepEqual(
      [...fake.db.members.values()].map((m) => [m.LoyaltyPoints, m.PointsYear]),
      [
        [0, 2027],
        [0, 2027],
        [0, 2027],
        [7, 2027],
      ],
    );
    assert.deepEqual(await service.closeLoyaltyYear(2027), { year: 2027, processed: 0 }); // repeat: nothing
    assert.equal(fake.db.yearStartCalls, 1);
  });

  it('TC-LOY-10 loyalty view: stored tier and points, next tier; a member sees only their own', async () => {
    const fake = createFakeRepo();
    const service = createLoyaltyService({
      repo: fake.repo,
      withTransaction: fakeTransaction,
      now: () => at('2026-11-15 10:00:00'),
    });
    fake.addMember(1, { points: 120, year: 2026, tierId: 2 });
    const view = await service.getMemberLoyalty({ role: 'RECEPTIONIST', branchId: 1 }, 1);
    assert.deepEqual([view.tier.tierName, view.loyaltyPoints, view.pointsYear], ['Gold', 120, 2026]);
    assert.deepEqual([view.nextTier.tierName, view.pointsToNextTier], ['Platinum', 180]);
    await rejectsWith(service.getMemberLoyalty({ role: 'MEMBER', personId: 2 }, 1), 403, 'FORBIDDEN');
  });
});

describe('Tier management by the Admin (UC 2.40, LOY-01)', () => {
  let fake;
  let service;

  beforeEach(() => {
    fake = createFakeRepo();
    service = createLoyaltyService({
      repo: fake.repo,
      withTransaction: fakeTransaction,
      now: () => at('2026-11-15 10:00:00'),
    });
  });

  it('TC-TIER-01 default tiers are listed by rank with their member count', async () => {
    fake.addMember(1);
    const tiers = await service.listTiers();
    assert.deepEqual(
      tiers.map((t) => [t.tierName, t.minYearlyPoints, t.discountPercent, t.memberCount]),
      [
        ['Silver', 0, 0, 1],
        ['Gold', 100, 5, 0],
        ['Platinum', 300, 10, 0],
      ],
    );
  });

  it('TC-TIER-02 create a valid tier', async () => {
    const t = await service.createTier({ tierName: 'Diamond', tierRank: 4, minYearlyPoints: 600, discountPercent: 15 });
    assert.equal(t.tierName, 'Diamond');
  });

  it('TC-TIER-03 duplicate name, rank or threshold is 409 DUPLICATE_VALUE', async () => {
    await rejectsWith(
      service.createTier({ tierName: 'gold', tierRank: 4, minYearlyPoints: 600, discountPercent: 1 }),
      409,
      'DUPLICATE_VALUE',
    );
    await rejectsWith(
      service.createTier({ tierName: 'Diamond', tierRank: 2, minYearlyPoints: 600, discountPercent: 1 }),
      409,
      'DUPLICATE_VALUE',
    );
    await rejectsWith(
      service.createTier({ tierName: 'Diamond', tierRank: 4, minYearlyPoints: 300, discountPercent: 1 }),
      409,
      'DUPLICATE_VALUE',
    );
  });

  it('TC-TIER-04 a higher rank needs a higher threshold (422)', async () => {
    await rejectsWith(
      service.createTier({ tierName: 'Diamond', tierRank: 4, minYearlyPoints: 250, discountPercent: 15 }),
      422,
      'VALIDATION_ERROR',
    );
    await rejectsWith(service.updateTier(2, { minYearlyPoints: 400 }), 422, 'VALIDATION_ERROR'); // Gold above Platinum
  });

  it('TC-TIER-05 update the discount of a tier', async () => {
    const t = await service.updateTier(2, { discountPercent: 7 });
    assert.deepEqual([t.tierName, t.discountPercent], ['Gold', 7]);
    await rejectsWith(service.updateTier(99, { discountPercent: 7 }), 404, 'NOT_FOUND');
  });

  it('TC-TIER-06 a tier with members cannot be deleted (409 TIER_HAS_MEMBERS)', async () => {
    fake.addMember(1, { tierId: 2 });
    await rejectsWith(service.deleteTier(2), 409, 'TIER_HAS_MEMBERS');
  });

  it('TC-TIER-07 a tier without members can be deleted', async () => {
    await service.deleteTier(3);
    assert.deepEqual(
      (await service.listTiers()).map((t) => t.tierName),
      ['Silver', 'Gold'],
    );
    await rejectsWith(service.deleteTier(99), 404, 'NOT_FOUND');
  });

  it('TC-TIER-08 ladder check finds a higher rank with a lower threshold', () => {
    const issues = checkTierLadder([
      { tierName: 'A', tierRank: 1, minYearlyPoints: 10 },
      { tierName: 'B', tierRank: 2, minYearlyPoints: 5 },
    ]);
    assert.deepEqual(
      issues.map((i) => i.code),
      ['TIER_ORDER'],
    );
  });
});
