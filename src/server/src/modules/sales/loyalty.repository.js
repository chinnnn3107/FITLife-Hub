'use strict';
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');

/** SQL for MEMBER_TIER and the loyalty columns of MEMBER (LoyaltyPoints, PointsYear, TierID). */

const TIER_COLUMNS = 'TierID, TierName, TierRank, MinYearlyPoints, DiscountPercent';

/** All tiers by rank. withCounts adds MemberCount (reads MEMBER, so only for the Admin list). */
async function listTiers(ex, { withCounts = false } = {}) {
  const r = await query(
    ex,
    withCounts
      ? `SELECT t.TierID, t.TierName, t.TierRank, t.MinYearlyPoints, t.DiscountPercent, d.MemberCount
         FROM dbo.MEMBER_TIER t
         JOIN dbo.vw_MemberTier_Distribution d ON d.TierID = t.TierID
         ORDER BY t.TierRank`
      : `SELECT ${TIER_COLUMNS} FROM dbo.MEMBER_TIER ORDER BY TierRank`,
  );
  return r.recordset;
}

async function findTierById(ex, tierId) {
  const r = await query(ex, `SELECT ${TIER_COLUMNS} FROM dbo.MEMBER_TIER WHERE TierID = @tierId`, {
    tierId: [sql.Int, tierId],
  });
  return r.recordset[0] || null;
}

async function insertTier(ex, t) {
  const r = await query(
    ex,
    `INSERT INTO dbo.MEMBER_TIER (TierName, TierRank, MinYearlyPoints, DiscountPercent)
     OUTPUT INSERTED.TierID
     VALUES (@tierName, @tierRank, @minYearlyPoints, @discountPercent)`,
    {
      tierName: [sql.NVarChar(50), t.tierName],
      tierRank: [sql.Int, t.tierRank],
      minYearlyPoints: [sql.Int, t.minYearlyPoints],
      discountPercent: [sql.Int, t.discountPercent],
    },
  );
  return r.recordset[0].TierID;
}

async function updateTier(ex, tierId, t) {
  const r = await query(
    ex,
    `UPDATE dbo.MEMBER_TIER
        SET TierName = @tierName, TierRank = @tierRank, MinYearlyPoints = @minYearlyPoints, DiscountPercent = @discountPercent
      WHERE TierID = @tierId`,
    {
      tierId: [sql.Int, tierId],
      tierName: [sql.NVarChar(50), t.tierName],
      tierRank: [sql.Int, t.tierRank],
      minYearlyPoints: [sql.Int, t.minYearlyPoints],
      discountPercent: [sql.Int, t.discountPercent],
    },
  );
  return r.rowsAffected[0];
}

async function deleteTier(ex, tierId) {
  const r = await query(ex, 'DELETE FROM dbo.MEMBER_TIER WHERE TierID = @tierId', { tierId: [sql.Int, tierId] });
  return r.rowsAffected[0];
}

async function countMembersInTier(ex, tierId) {
  const r = await query(ex, 'SELECT COUNT(*) AS Total FROM dbo.MEMBER WHERE TierID = @tierId', {
    tierId: [sql.Int, tierId],
  });
  return r.recordset[0].Total;
}

/**
 * Loyalty data of one member. With { lock: true } (inside a transaction) the row is locked with
 * UPDLOCK, HOLDLOCK until commit, so two invoices of the same member add their points one after the other.
 */
async function findMemberLoyalty(ex, memberId, { lock = false } = {}) {
  const r = await query(
    ex,
    `SELECT m.MemberID, m.FullName, m.LoyaltyPoints, m.PointsYear,
            t.TierID, t.TierName, t.TierRank, t.MinYearlyPoints, t.DiscountPercent
     FROM dbo.MEMBER m ${lock ? 'WITH (UPDLOCK, HOLDLOCK)' : ''}
     JOIN dbo.MEMBER_TIER t ON t.TierID = m.TierID
     WHERE m.MemberID = @memberId`,
    { memberId: [sql.Int, memberId] },
  );
  return r.recordset[0] || null;
}

async function addPoints(ex, memberId, points) {
  await query(ex, 'UPDATE dbo.MEMBER SET LoyaltyPoints = LoyaltyPoints + @points WHERE MemberID = @memberId', {
    memberId: [sql.Int, memberId],
    points: [sql.Int, points],
  });
}

async function setMemberTier(ex, memberId, tierId) {
  await query(ex, 'UPDATE dbo.MEMBER SET TierID = @tierId WHERE MemberID = @memberId', {
    memberId: [sql.Int, memberId],
    tierId: [sql.Int, tierId],
  });
}

/** Members whose points year is older than `year` (still to be processed by the year-start rule). */
async function countMembersBeforeYear(ex, year) {
  const r = await query(ex, 'SELECT COUNT(*) AS Total FROM dbo.MEMBER WHERE PointsYear < @year', {
    year: [sql.Int, year],
  });
  return r.recordset[0].Total;
}

/**
 * Year-start rule of UC 2.41 / LOY-06 (sp_ApplyLoyaltyYearStart): tier from the previous year's points,
 * points to 0, PointsYear = year. Only members with PointsYear < year are touched, so running it twice
 * changes nothing. memberId = null runs it for every member (the 1 January job).
 */
async function applyYearStart(ex, year, memberId = null) {
  await query(ex, 'EXEC dbo.sp_ApplyLoyaltyYearStart @Year = @year, @MemberID = @memberId', {
    year: [sql.Int, year],
    memberId: [sql.Int, memberId],
  });
}

module.exports = {
  listTiers,
  findTierById,
  insertTier,
  updateTier,
  deleteTier,
  countMembersInTier,
  findMemberLoyalty,
  addPoints,
  setMemberTier,
  countMembersBeforeYear,
  applyYearStart,
};
