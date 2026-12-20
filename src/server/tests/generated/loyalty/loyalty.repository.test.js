'use strict';
const { assert, fakeTransaction, rejectsWith, dbError, restoreFakes } = require('../../helpers');
const { describe, it, beforeEach, afterEach, after } = require('node:test');

const { sql } = require('../../../src/db/pool');
const unitOfWork = require('../../../src/db/unitOfWork');

// loyalty.repository destructures `query` when it loads, so replace it on the exports first.
const realQuery = unitOfWork.query;
let calls = [];
let responses = [];
unitOfWork.query = async (ex, text, params) => {
  calls.push({ ex, text, params });
  const next = responses.shift();
  if (next instanceof Error) throw next;
  if (typeof next === 'function') return next(ex, text, params);
  return next || { recordset: [], rowsAffected: [0] };
};

const repo = require('../../../src/modules/sales/loyalty.repository');

const TX = { fake: 'tx' };
const reply = (...r) => {
  responses.push(...r);
};
const rows = (recordset) => ({ recordset, rowsAffected: [recordset.length] });
const affected = (n) => ({ recordset: [], rowsAffected: [n] });

/** Asserts a [sql.NVarChar(n), value] parameter. */
function assertNVarChar(param, length, value) {
  assert.ok(Array.isArray(param));
  assert.equal(param[0].type, sql.NVarChar);
  assert.equal(param[0].length, length);
  assert.equal(param[1], value);
}

const TIER_INPUT = { tierName: 'Gold', tierRank: 3, minYearlyPoints: 5000, discountPercent: 10 };

beforeEach(() => {
  calls = [];
  responses = [];
});

afterEach(() => {
  restoreFakes();
});

after(() => {
  unitOfWork.query = realQuery;
});

describe('listTiers', () => {
  it('UC 2.40: listTiers without options returns the tiers by rank with no parameters', async () => {
    const data = [
      { TierID: 1, TierName: 'Standard', TierRank: 1, MinYearlyPoints: 0, DiscountPercent: 0 },
      { TierID: 2, TierName: 'Silver', TierRank: 2, MinYearlyPoints: 1000, DiscountPercent: 5 },
    ];
    reply(rows(data));
    const result = await repo.listTiers(null);
    assert.deepEqual(result, data);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].ex, null);
    assert.equal(calls[0].params, undefined);
    assert.match(calls[0].text, /ORDER BY TierRank/);
    assert.doesNotMatch(calls[0].text, /MemberCount/);
    assert.doesNotMatch(calls[0].text, /vw_MemberTier_Distribution/);
  });

  it('UC 2.40: listTiers with withCounts false reads only MEMBER_TIER', async () => {
    reply(rows([]));
    await repo.listTiers(null, { withCounts: false });
    assert.doesNotMatch(calls[0].text, /MemberCount/);
  });

  it('UC 2.40: listTiers with withCounts adds MemberCount from the distribution view', async () => {
    const data = [{ TierID: 1, TierName: 'Standard', TierRank: 1, MinYearlyPoints: 0, DiscountPercent: 0, MemberCount: 12 }];
    reply(rows(data));
    const result = await repo.listTiers(null, { withCounts: true });
    assert.deepEqual(result, data);
    assert.match(calls[0].text, /MemberCount/);
    assert.match(calls[0].text, /vw_MemberTier_Distribution/);
    assert.match(calls[0].text, /ORDER BY t\.TierRank/);
    assert.equal(calls[0].params, undefined);
  });

  it('UC 2.40: listTiers passes the transaction to query', async () => {
    reply(rows([]));
    await fakeTransaction((tx) => repo.listTiers(tx));
    assert.deepEqual(calls[0].ex, TX);
  });

  it('UC 2.40: listTiers returns an empty list when there are no tiers', async () => {
    reply(rows([]));
    assert.deepEqual(await repo.listTiers(null), []);
  });

  it('UC 2.40: listTiers rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.listTiers(null), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findTierById', () => {
  it('UC 2.40: findTierById sends the id as an Int and returns the first row', async () => {
    const row = { TierID: 2, TierName: 'Silver', TierRank: 2, MinYearlyPoints: 1000, DiscountPercent: 5 };
    reply(rows([row]));
    const result = await repo.findTierById(TX, 2);
    assert.deepEqual(result, row);
    assert.deepEqual(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, { tierId: [sql.Int, 2] });
  });

  it('UC 2.40: findTierById returns null when the tier does not exist', async () => {
    reply(rows([]));
    assert.equal(await repo.findTierById(null, 999), null);
  });

  it('UC 2.40: findTierById rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.findTierById(null, 1), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('insertTier', () => {
  it('UC 2.40: insertTier sends the tier fields with their SQL types and returns the new TierID', async () => {
    reply(rows([{ TierID: 7 }]));
    const id = await repo.insertTier(TX, TIER_INPUT);
    assert.equal(id, 7);
    assert.deepEqual(calls[0].ex, TX);
    const p = calls[0].params;
    assert.deepEqual(Object.keys(p).sort(), ['discountPercent', 'minYearlyPoints', 'tierName', 'tierRank']);
    assertNVarChar(p.tierName, 50, 'Gold');
    assert.deepEqual(p.tierRank, [sql.Int, 3]);
    assert.deepEqual(p.minYearlyPoints, [sql.Int, 5000]);
    assert.deepEqual(p.discountPercent, [sql.Int, 10]);
    assert.match(calls[0].text, /OUTPUT INSERTED\.TierID/);
  });

  it('UC 2.40: insertTier rejects a duplicate tier name or rank with 409 DUPLICATE_VALUE', async () => {
    reply(dbError(2627));
    await rejectsWith(repo.insertTier(null, TIER_INPUT), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.40: insertTier rejects a unique index violation 2601 with 409 DUPLICATE_VALUE', async () => {
    reply(dbError(2601));
    await rejectsWith(repo.insertTier(null, TIER_INPUT), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.40: insertTier rejects a CHECK violation with 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(dbError(547));
    await rejectsWith(repo.insertTier(null, TIER_INPUT), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('updateTier', () => {
  it('UC 2.40: updateTier sends the id and the tier fields and returns the affected row count', async () => {
    reply(affected(1));
    const n = await repo.updateTier(TX, 4, TIER_INPUT);
    assert.equal(n, 1);
    assert.deepEqual(calls[0].ex, TX);
    const p = calls[0].params;
    assert.deepEqual(Object.keys(p).sort(), ['discountPercent', 'minYearlyPoints', 'tierId', 'tierName', 'tierRank']);
    assert.deepEqual(p.tierId, [sql.Int, 4]);
    assertNVarChar(p.tierName, 50, 'Gold');
    assert.deepEqual(p.tierRank, [sql.Int, 3]);
    assert.deepEqual(p.minYearlyPoints, [sql.Int, 5000]);
    assert.deepEqual(p.discountPercent, [sql.Int, 10]);
  });

  it('UC 2.40: updateTier returns 0 when the tier does not exist', async () => {
    reply(affected(0));
    assert.equal(await repo.updateTier(null, 999, TIER_INPUT), 0);
  });

  it('UC 2.40: updateTier rejects a duplicate value with 409 DUPLICATE_VALUE', async () => {
    reply(dbError(2627));
    await rejectsWith(repo.updateTier(null, 4, TIER_INPUT), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.40: updateTier rejects a CHECK violation with 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(dbError(547));
    await rejectsWith(repo.updateTier(null, 4, TIER_INPUT), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('deleteTier', () => {
  it('UC 2.40: deleteTier sends the id as an Int and returns the affected row count', async () => {
    reply(affected(1));
    const n = await repo.deleteTier(TX, 5);
    assert.equal(n, 1);
    assert.deepEqual(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, { tierId: [sql.Int, 5] });
    assert.match(calls[0].text, /DELETE FROM dbo\.MEMBER_TIER/);
  });

  it('UC 2.40: deleteTier returns 0 when the tier does not exist', async () => {
    reply(affected(0));
    assert.equal(await repo.deleteTier(null, 999), 0);
  });

  it('UC 2.40: deleteTier of a tier still used by members fails with 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(dbError(547));
    await rejectsWith(repo.deleteTier(null, 5), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('countMembersInTier', () => {
  it('UC 2.40: countMembersInTier sends the id as an Int and returns Total', async () => {
    reply(rows([{ Total: 8 }]));
    const total = await repo.countMembersInTier(TX, 2);
    assert.equal(total, 8);
    assert.deepEqual(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, { tierId: [sql.Int, 2] });
  });

  it('UC 2.40: countMembersInTier returns 0 for an unused tier', async () => {
    reply(rows([{ Total: 0 }]));
    assert.equal(await repo.countMembersInTier(null, 3), 0);
  });

  it('UC 2.40: countMembersInTier rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.countMembersInTier(null, 3), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findMemberLoyalty', () => {
  const ROW = {
    MemberID: 10,
    FullName: 'Nguyen Van A',
    LoyaltyPoints: 1200,
    PointsYear: 2026,
    TierID: 2,
    TierName: 'Silver',
    TierRank: 2,
    MinYearlyPoints: 1000,
    DiscountPercent: 5,
  };

  it('UC 2.8: findMemberLoyalty sends the member id as an Int and returns the first row', async () => {
    reply(rows([ROW]));
    const result = await repo.findMemberLoyalty(null, 10);
    assert.deepEqual(result, ROW);
    assert.deepEqual(calls[0].params, { memberId: [sql.Int, 10] });
  });

  it('UC 2.8: findMemberLoyalty does not lock the row by default', async () => {
    reply(rows([ROW]));
    await repo.findMemberLoyalty(null, 10);
    assert.doesNotMatch(calls[0].text, /UPDLOCK/);
    assert.doesNotMatch(calls[0].text, /HOLDLOCK/);
  });

  it('UC 2.8: findMemberLoyalty with lock false does not lock the row', async () => {
    reply(rows([ROW]));
    await repo.findMemberLoyalty(null, 10, { lock: false });
    assert.doesNotMatch(calls[0].text, /UPDLOCK/);
  });

  it('UC 2.8: findMemberLoyalty with lock locks the member row with UPDLOCK, HOLDLOCK inside the transaction', async () => {
    reply(rows([ROW]));
    await fakeTransaction((tx) => repo.findMemberLoyalty(tx, 10, { lock: true }));
    assert.deepEqual(calls[0].ex, TX);
    assert.match(calls[0].text, /WITH \(UPDLOCK, HOLDLOCK\)/);
    assert.deepEqual(calls[0].params, { memberId: [sql.Int, 10] });
  });

  it('UC 2.8: findMemberLoyalty returns null when the member does not exist', async () => {
    reply(rows([]));
    assert.equal(await repo.findMemberLoyalty(null, 999), null);
  });

  it('UC 2.8: findMemberLoyalty rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.findMemberLoyalty(TX, 10, { lock: true }), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('addPoints', () => {
  it('UC 2.40: addPoints sends the member id and the points as Int and returns nothing', async () => {
    reply(affected(1));
    const result = await repo.addPoints(TX, 10, 150);
    assert.equal(result, undefined);
    assert.deepEqual(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, { memberId: [sql.Int, 10], points: [sql.Int, 150] });
  });

  it('UC 2.40: addPoints adds to the current points instead of overwriting them', async () => {
    reply(affected(1));
    await repo.addPoints(null, 10, 150);
    assert.match(calls[0].text, /LoyaltyPoints = LoyaltyPoints \+ @points/);
  });

  it('UC 2.40: addPoints rejects a CHECK violation with 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(dbError(547));
    await rejectsWith(repo.addPoints(null, 10, -99999), 409, 'BUSINESS_RULE_VIOLATION');
  });

  it('UC 2.40: addPoints rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.addPoints(TX, 10, 150), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('setMemberTier', () => {
  it('UC 2.40: setMemberTier sends the member id and the tier id as Int and returns nothing', async () => {
    reply(affected(1));
    const result = await repo.setMemberTier(TX, 10, 3);
    assert.equal(result, undefined);
    assert.deepEqual(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, { memberId: [sql.Int, 10], tierId: [sql.Int, 3] });
  });

  it('UC 2.40: setMemberTier to an unknown tier fails with 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(dbError(547));
    await rejectsWith(repo.setMemberTier(null, 10, 999), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('countMembersBeforeYear', () => {
  it('UC 2.41: countMembersBeforeYear sends the year as an Int and returns Total', async () => {
    reply(rows([{ Total: 42 }]));
    const total = await repo.countMembersBeforeYear(null, 2027);
    assert.equal(total, 42);
    assert.deepEqual(calls[0].params, { year: [sql.Int, 2027] });
    assert.match(calls[0].text, /PointsYear < @year/);
  });

  it('UC 2.41: countMembersBeforeYear returns 0 when every member is already in that year', async () => {
    reply(rows([{ Total: 0 }]));
    assert.equal(await repo.countMembersBeforeYear(TX, 2026), 0);
    assert.deepEqual(calls[0].ex, TX);
  });

  it('UC 2.41: countMembersBeforeYear rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.countMembersBeforeYear(null, 2027), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('applyYearStart', () => {
  it('UC 2.41: LOY-06: applyYearStart runs sp_ApplyLoyaltyYearStart for one member', async () => {
    reply(affected(1));
    const result = await repo.applyYearStart(TX, 2027, 10);
    assert.equal(result, undefined);
    assert.deepEqual(calls[0].ex, TX);
    assert.match(calls[0].text, /sp_ApplyLoyaltyYearStart/);
    assert.deepEqual(calls[0].params, { year: [sql.Int, 2027], memberId: [sql.Int, 10] });
  });

  it('UC 2.41: LOY-06: applyYearStart without a member id runs for every member with memberId null', async () => {
    reply(affected(0));
    await repo.applyYearStart(null, 2027);
    assert.equal(calls[0].ex, null);
    assert.deepEqual(calls[0].params, { year: [sql.Int, 2027], memberId: [sql.Int, null] });
  });

  it('UC 2.41: LOY-06: applyYearStart with an explicit null member id runs for every member', async () => {
    reply(affected(0));
    await repo.applyYearStart(null, 2027, null);
    assert.deepEqual(calls[0].params.memberId, [sql.Int, null]);
  });

  it('UC 2.41: LOY-06: applyYearStart rejects a THROW from the procedure with 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(dbError(50000));
    await rejectsWith(repo.applyYearStart(null, 2027), 409, 'BUSINESS_RULE_VIOLATION');
  });

  it('UC 2.41: LOY-06: applyYearStart rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.applyYearStart(TX, 2027, 10), 503, 'SERVICE_UNAVAILABLE');
  });
});
