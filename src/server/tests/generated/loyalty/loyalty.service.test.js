"use strict";
const { describe, it, beforeEach, afterEach } = require("node:test");
const {
  assert,
  fakeTransaction,
  at,
  rejectsWith,
  dbError,
  useFakes,
  restoreFakes,
} = require("../../helpers");

// loyalty.repository destructures query from db/unitOfWork when it loads. Replace query first,
// so no test can reach SQL Server even if a repository function is not faked.
const unitOfWork = require("../../../src/db/unitOfWork");
unitOfWork.query = async function () {
  throw new Error("unit tests must not run SQL");
};

const loyaltyRepository = require("../../../src/modules/sales/loyalty.repository");
const clock = require("../../../src/shared/clock");
const loyaltyService = require("../../../src/modules/sales/loyalty.service");

const TX = { fake: "tx" };

// Database rows of the tier ladder (Bronze < Silver < Gold).
function bronzeRow() {
  return { TierID: 1, TierName: "Bronze", TierRank: 1, MinYearlyPoints: 0, DiscountPercent: 0 };
}
function silverRow() {
  return { TierID: 2, TierName: "Silver", TierRank: 2, MinYearlyPoints: 100, DiscountPercent: 5 };
}
function goldRow() {
  return { TierID: 3, TierName: "Gold", TierRank: 3, MinYearlyPoints: 300, DiscountPercent: 10 };
}
function tierRows() {
  return [bronzeRow(), silverRow(), goldRow()];
}

const BRONZE_REF = { tierId: 1, tierName: "Bronze", tierRank: 1 };
const SILVER_REF = { tierId: 2, tierName: "Silver", tierRank: 2 };
const GOLD_REF = { tierId: 3, tierName: "Gold", tierRank: 3 };

function memberRow(overrides) {
  return {
    MemberID: 7,
    TierID: 1,
    TierName: "Bronze",
    DiscountPercent: 0,
    LoyaltyPoints: 80,
    PointsYear: 2026,
    ...overrides,
  };
}

function apiTier(name, rank, points) {
  return { tierName: name, tierRank: rank, minYearlyPoints: points };
}

function fakeRepo(fakes) {
  useFakes(loyaltyRepository, fakes);
}

function calls(fn) {
  return fn.mock.calls.map((c) => c.arguments);
}

beforeEach(() => {
  useFakes(unitOfWork, { withTransaction: fakeTransaction });
});

afterEach(() => {
  restoreFakes();
});

// ---------------------------------------------------------------------------
describe("pointsForAmount (LOY-02: floor(TotalAmount / 100,000))", () => {
  it("UC 2.40: accepts an amount given as a string (SQL decimal)", () => {
    assert.equal(loyaltyService.pointsForAmount("250000"), 2);
  });

  it("UC 2.40: never gives negative points", () => {
    assert.equal(loyaltyService.pointsForAmount(-500000), 0);
  });
});

// ---------------------------------------------------------------------------
describe("findTierForPoints (LOY-05)", () => {
  const tiers = [
    { tierId: 3, tierRank: 3, minYearlyPoints: 300 },
    { tierId: 1, tierRank: 1, minYearlyPoints: 0 },
    { tierId: 2, tierRank: 2, minYearlyPoints: 100 },
  ];

  it("UC 2.40: returns null for an empty ladder", () => {
    assert.equal(loyaltyService.findTierForPoints([], 50), null);
  });

  it("UC 2.40: returns null when no threshold is reached", () => {
    const ladder = [{ tierId: 2, tierRank: 2, minYearlyPoints: 100 }];
    assert.equal(loyaltyService.findTierForPoints(ladder, 99), null);
  });

  it("UC 2.40: returns the highest threshold reached whatever the list order", () => {
    assert.equal(loyaltyService.findTierForPoints(tiers, 299).tierId, 2);
    assert.equal(loyaltyService.findTierForPoints(tiers, 1000).tierId, 3);
    assert.equal(loyaltyService.findTierForPoints(tiers, 0).tierId, 1);
  });
});

// ---------------------------------------------------------------------------
describe("checkTierLadder (UC 2.40, LOY-01)", () => {
  it("UC 2.40: returns no errors for a valid ladder in any order", () => {
    const details = loyaltyService.checkTierLadder([
      apiTier("Gold", 3, 300),
      apiTier("Bronze", 1, 0),
      apiTier("Silver", 2, 100),
    ]);
    assert.deepEqual(details, []);
  });

  it("UC 2.40: finds a duplicate name ignoring case and spaces", () => {
    const details = loyaltyService.checkTierLadder([
      apiTier("Gold", 1, 0),
      apiTier("  gOLD ", 2, 100),
    ]);
    assert.equal(details.length, 1);
    assert.equal(details[0].field, "tierName");
    assert.equal(details[0].code, "DUPLICATE_VALUE");
    assert.ok(details[0].message.vi);
    assert.ok(details[0].message.en.includes("gOLD"));
  });

  it("UC 2.40: finds a duplicate rank", () => {
    const details = loyaltyService.checkTierLadder([
      apiTier("Bronze", 1, 0),
      apiTier("Silver", 1, 100),
    ]);
    assert.deepEqual(
      details.map((d) => [d.field, d.code]),
      [["tierRank", "DUPLICATE_VALUE"]],
    );
  });

  it("UC 2.40: finds a duplicate threshold, which also breaks the rank order", () => {
    const details = loyaltyService.checkTierLadder([
      apiTier("Bronze", 1, 0),
      apiTier("Silver", 2, 0),
    ]);
    assert.deepEqual(
      details.map((d) => [d.field, d.code]),
      [
        ["minYearlyPoints", "DUPLICATE_VALUE"],
        ["minYearlyPoints", "TIER_ORDER"],
      ],
    );
  });

  it("UC 2.40: does not reorder the list it receives", () => {
    const tiers = [apiTier("Gold", 3, 300), apiTier("Bronze", 1, 0)];
    loyaltyService.checkTierLadder(tiers);
    assert.deepEqual(tiers.map((t) => t.tierName), ["Gold", "Bronze"]);
  });
});

// ---------------------------------------------------------------------------
describe("listTiers", () => {
  it("UC 2.40: leaves out memberCount when the row has no count", async () => {
    fakeRepo({ listTiers: async () => [goldRow()] });

    const [tier] = await loyaltyService.listTiers();

    assert.equal("memberCount" in tier, false);
  });
});

// ---------------------------------------------------------------------------
describe("createTier", () => {
  const platinum = { tierName: "Platinum", tierRank: 4, minYearlyPoints: 600, discountPercent: 15 };

  it("UC 2.40: lists only the duplicate fields in the 409 details", async () => {
    fakeRepo({ listTiers: async () => tierRows(), insertTier: async () => 4 });

    await assert.rejects(
      loyaltyService.createTier({ ...platinum, tierRank: 3 }),
      (err) => {
        assert.equal(err.status, 409);
        assert.deepEqual(
          err.details.map((d) => [d.field, d.code]),
          [["tierRank", "DUPLICATE_VALUE"]],
        );
        return true;
      },
    );
  });

  it("UC 2.40: reports duplicates (409) before an order error", async () => {
    fakeRepo({ listTiers: async () => tierRows(), insertTier: async () => 4 });

    // Duplicate threshold 100 and also not above Gold (300).
    await rejectsWith(
      loyaltyService.createTier({ ...platinum, minYearlyPoints: 100 }),
      409,
      "DUPLICATE_VALUE",
    );
  });

  it("UC 2.40: passes on a unique index error of the database", async () => {
    fakeRepo({
      listTiers: async () => tierRows(),
      insertTier: async () => {
        throw dbError(2627);
      },
    });

    await rejectsWith(loyaltyService.createTier(platinum), 409, "DUPLICATE_VALUE");
  });
});

// ---------------------------------------------------------------------------
describe("updateTier", () => {
  it("UC 2.40: merges the changes into the current tier and saves them", async () => {
    fakeRepo({
      listTiers: async () => tierRows(),
      updateTier: async () => {},
      findTierById: async () => ({ ...silverRow(), DiscountPercent: 7 }),
    });

    const result = await loyaltyService.updateTier(2, { discountPercent: 7 });

    assert.deepEqual(calls(loyaltyRepository.listTiers), [[TX]]);
    assert.deepEqual(calls(loyaltyRepository.updateTier), [
      [TX, 2, { tierId: 2, tierName: "Silver", tierRank: 2, minYearlyPoints: 100, discountPercent: 7 }],
    ]);
    assert.deepEqual(calls(loyaltyRepository.findTierById), [[null, 2]]);
    assert.deepEqual(result, {
      tierId: 2, tierName: "Silver", tierRank: 2, minYearlyPoints: 100, discountPercent: 7,
    });
  });

  it("UC 2.40: does not compare a tier with itself", async () => {
    fakeRepo({
      listTiers: async () => tierRows(),
      updateTier: async () => {},
      findTierById: async () => silverRow(),
    });

    await loyaltyService.updateTier(2, { tierName: "Silver", tierRank: 2, minYearlyPoints: 100 });

    assert.equal(loyaltyRepository.updateTier.mock.callCount(), 1);
  });

  it("UC 2.40: rejects the name of another tier with 409 DUPLICATE_VALUE", async () => {
    fakeRepo({ listTiers: async () => tierRows(), updateTier: async () => {} });

    await rejectsWith(loyaltyService.updateTier(2, { tierName: "GOLD" }), 409, "DUPLICATE_VALUE");
    assert.equal(loyaltyRepository.updateTier.mock.callCount(), 0);
  });

});

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
describe("prepareMemberForInvoice (INV-09, LOY-06)", () => {
  it("UC 2.40: returns 404 NOT_FOUND for an unknown member", async () => {
    fakeRepo({ findMemberLoyalty: async () => null });

    await assert.rejects(
      loyaltyService.prepareMemberForInvoice(TX, 7, at("2026-05-10 10:00")),
      (err) => {
        assert.equal(err.status, 404);
        assert.equal(err.code, "NOT_FOUND");
        assert.deepEqual(err.details, [{ resource: "member" }]);
        return true;
      },
    );
  });

  it("UC 2.40: locks the member and returns the current tier discount in the same year", async () => {
    fakeRepo({
      findMemberLoyalty: async () => memberRow({ TierID: 2, TierName: "Silver", DiscountPercent: 5 }),
      applyYearStart: async () => {},
    });

    const result = await loyaltyService.prepareMemberForInvoice(TX, 7, at("2026-05-10 10:00"));

    assert.deepEqual(calls(loyaltyRepository.findMemberLoyalty), [[TX, 7, { lock: true }]]);
    assert.equal(loyaltyRepository.applyYearStart.mock.callCount(), 0);
    assert.deepEqual(result, { memberId: 7, tierId: 2, tierName: "Silver", discountPercent: 5 });
  });

  it("UC 2.40: does not reset a member whose PointsYear is already later", async () => {
    fakeRepo({
      findMemberLoyalty: async () => memberRow({ PointsYear: 2027 }),
      applyYearStart: async () => {},
    });

    await loyaltyService.prepareMemberForInvoice(TX, 7, at("2026-12-31 23:00"));

    assert.equal(loyaltyRepository.applyYearStart.mock.callCount(), 0);
  });

  it("UC 2.40: uses clock.now when no issue time is given", async () => {
    useFakes(clock, { now: () => at("2027-01-01 00:05") });
    fakeRepo({
      findMemberLoyalty: async () => memberRow({ PointsYear: 2026 }),
      applyYearStart: async () => {},
    });

    await loyaltyService.prepareMemberForInvoice(TX, 7);

    assert.deepEqual(calls(loyaltyRepository.applyYearStart), [[TX, 2027, 7]]);
  });
});

// ---------------------------------------------------------------------------
describe("addInvoicePoints (LOY-02, LOY-04, LOY-05)", () => {
  it("UC 2.40: adds the invoice points without a tier change below the next threshold", async () => {
    fakeRepo({
      findMemberLoyalty: async () => memberRow({ LoyaltyPoints: 10 }),
      addPoints: async () => {},
      listTiers: async () => tierRows(),
      setMemberTier: async () => {},
    });

    const result = await loyaltyService.addInvoicePoints(TX, {
      memberId: 7, totalAmount: 500000, issuedAt: at("2026-05-10 10:00"),
    });

    assert.deepEqual(calls(loyaltyRepository.findMemberLoyalty), [[TX, 7, { lock: true }]]);
    assert.deepEqual(calls(loyaltyRepository.addPoints), [[TX, 7, 5]]);
    assert.deepEqual(calls(loyaltyRepository.listTiers), [[TX]]);
    assert.equal(loyaltyRepository.setMemberTier.mock.callCount(), 0);
    assert.deepEqual(result, {
      memberId: 7,
      pointsEarned: 5,
      loyaltyPoints: 15,
      pointsYear: 2026,
      tierBefore: BRONZE_REF,
      tierAfter: BRONZE_REF,
      upgraded: false,
    });
  });

  it("UC 2.40: does not write points for an invoice under 100,000 VND", async () => {
    fakeRepo({
      findMemberLoyalty: async () => memberRow({ LoyaltyPoints: 10 }),
      addPoints: async () => {},
      listTiers: async () => tierRows(),
      setMemberTier: async () => {},
    });

    const result = await loyaltyService.addInvoicePoints(TX, {
      memberId: 7, totalAmount: 99999, issuedAt: at("2026-05-10 10:00"),
    });

    assert.equal(loyaltyRepository.addPoints.mock.callCount(), 0);
    assert.equal(result.pointsEarned, 0);
    assert.equal(result.loyaltyPoints, 10);
  });

  it("UC 2.40: uses clock.now when the invoice has no issue time", async () => {
    useFakes(clock, { now: () => at("2028-03-01 12:00") });
    fakeRepo({
      findMemberLoyalty: async () => memberRow({ LoyaltyPoints: 0, PointsYear: 2028 }),
      applyYearStart: async () => {},
      addPoints: async () => {},
      listTiers: async () => tierRows(),
      setMemberTier: async () => {},
    });

    const result = await loyaltyService.addInvoicePoints(TX, { memberId: 7, totalAmount: 100000 });

    assert.equal(loyaltyRepository.applyYearStart.mock.callCount(), 0);
    assert.equal(result.pointsYear, 2028);
  });

  it("UC 2.40: does not upgrade a member whose stored tier is not in the ladder", async () => {
    fakeRepo({
      findMemberLoyalty: async () => memberRow({ TierID: 42, LoyaltyPoints: 0 }),
      addPoints: async () => {},
      listTiers: async () => tierRows(),
      setMemberTier: async () => {},
    });

    const result = await loyaltyService.addInvoicePoints(TX, {
      memberId: 7, totalAmount: 50000000, issuedAt: at("2026-05-10 10:00"),
    });

    assert.equal(loyaltyRepository.setMemberTier.mock.callCount(), 0);
    assert.equal(result.upgraded, false);
    assert.equal(result.tierBefore, null);
    assert.equal(result.tierAfter, null);
  });
});

// ---------------------------------------------------------------------------
describe("getMemberLoyalty (UC 2.8)", () => {
  it("UC 2.8: lets a member read their own loyalty when the ids differ only in type", async () => {
    fakeRepo({
      findMemberLoyalty: async () => memberRow(),
      listTiers: async () => tierRows(),
    });

    const result = await loyaltyService.getMemberLoyalty({ role: "MEMBER", personId: "7" }, 7);

    assert.equal(result.memberId, 7);
  });

  it("UC 2.8: returns 404 NOT_FOUND for an unknown member", async () => {
    fakeRepo({ findMemberLoyalty: async () => null, listTiers: async () => tierRows() });

    await rejectsWith(
      loyaltyService.getMemberLoyalty({ role: "RECEPTIONIST", personId: 2 }, 99),
      404,
      "NOT_FOUND",
    );
  });

  it("UC 2.8: returns no next tier for a member in the highest tier", async () => {
    fakeRepo({
      findMemberLoyalty: async () => memberRow({ TierID: 3, LoyaltyPoints: 450 }),
      listTiers: async () => tierRows(),
    });

    const result = await loyaltyService.getMemberLoyalty({ role: "ADMIN", personId: 1 }, 7);

    assert.deepEqual(result.tier, GOLD_REF);
    assert.equal(result.discountPercent, 10);
    assert.equal(result.nextTier, null);
    assert.equal(result.pointsToNextTier, null);
  });

  it("UC 2.8: never reports negative points to the next tier", async () => {
    fakeRepo({
      findMemberLoyalty: async () => memberRow({ TierID: 1, LoyaltyPoints: 150 }),
      listTiers: async () => tierRows(),
    });

    const result = await loyaltyService.getMemberLoyalty({ role: "BRANCH_MANAGER", personId: 3 }, 7);

    assert.deepEqual(result.nextTier, SILVER_REF);
    assert.equal(result.pointsToNextTier, 0);
  });
});

// ---------------------------------------------------------------------------
describe("closeLoyaltyYear (UC 2.41, LOY-06)", () => {
  it("UC 2.41: uses the year of clock.now when no year is given", async () => {
    useFakes(clock, { now: () => at("2029-01-01 00:00") });
    fakeRepo({ countMembersBeforeYear: async () => 4, applyYearStart: async () => {} });

    const result = await loyaltyService.closeLoyaltyYear();

    assert.deepEqual(calls(loyaltyRepository.countMembersBeforeYear), [[null, 2029]]);
    assert.deepEqual(result, { year: 2029, processed: 4 });
  });

  it("UC 2.41: passes on a database error of the yearly update", async () => {
    fakeRepo({
      countMembersBeforeYear: async () => 5,
      applyYearStart: async () => {
        throw dbError(1205);
      },
    });

    await rejectsWith(loyaltyService.closeLoyaltyYear(2027), 503, "SERVICE_UNAVAILABLE");
  });
});
