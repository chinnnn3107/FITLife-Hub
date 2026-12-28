'use strict';
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');

/**
 * Read-only SQL of the AI assistant (UC 2.38, 2.39; SAD 4.15). SELECT only: the assistant never writes business data,
 * and tests/assistant.api.test.js fails if a write statement appears in this file.
 * Times and dates come back as 'HH:mm' and 'yyyy-MM-dd' strings. "Today" is the database date.
 */

// ClubInfoTool
async function listPackagesOnSale() {
  const r = await query(null, `SELECT PackageName, PackageType, Price FROM dbo.PACKAGE WHERE IsOnSale = 1 ORDER BY PackageType, Price`);
  return r.recordset;
}

async function listVariantsOnSale() {
  const r = await query(
    null,
    `SELECT p.ProductName, v.Size, v.Flavour, v.Colour, v.Price
       FROM dbo.PRODUCT_VARIANT v JOIN dbo.PRODUCT p ON p.ProductID = v.ProductID
      WHERE v.IsOnSale = 1
      ORDER BY p.ProductName, v.Price`,
  );
  return r.recordset;
}

async function listTiers() {
  const r = await query(null, `SELECT TierName, TierRank, MinYearlyPoints, DiscountPercent FROM dbo.MEMBER_TIER ORDER BY TierRank`);
  return r.recordset;
}

async function listBranchesWithAmenities() {
  const r = await query(
    null,
    `SELECT b.BranchName, CONVERT(VARCHAR(5), b.OpenTime, 108) AS OpenTime, CONVERT(VARCHAR(5), b.CloseTime, 108) AS CloseTime,
            (SELECT STRING_AGG(a.AmenityName, ', ') WITHIN GROUP (ORDER BY a.AmenityName)
               FROM dbo.BRANCH_AMENITY ba JOIN dbo.AMENITY a ON a.AmenityID = ba.AmenityID
              WHERE ba.BranchID = b.BranchID) AS Amenities
       FROM dbo.BRANCH b
      ORDER BY b.BranchID`,
  );
  return r.recordset;
}

// The published timetable of the next 14 days: scheduled sessions that have not started yet.
async function listUpcomingClasses() {
  const r = await query(
    null,
    `SELECT ClassName, CONVERT(VARCHAR(10), SessionDate, 23) AS SessionDate, CONVERT(VARCHAR(5), StartTime, 108) AS StartTime,
            CONVERT(VARCHAR(5), EndTime, 108) AS EndTime, BranchName, InstructorName
       FROM dbo.vw_GroupSession_Detail
      WHERE Status = 'Scheduled' AND StartsAt > DATEADD(HOUR, 7, GETUTCDATE()) AND SessionDate <= DATEADD(DAY, 14, CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE))
      ORDER BY StartsAt, BranchName`,
  );
  return r.recordset;
}

async function listExercises() {
  const r = await query(null, `SELECT ExerciseName, Category, Level, Description FROM dbo.EXERCISE ORDER BY ExerciseName`);
  return r.recordset;
}

// MyMembershipTool: every query is filtered by the member ID of the JWT.
async function findMemberLoyalty(memberId) {
  const r = await query(
    null,
    `SELECT t.TierName, t.DiscountPercent, m.LoyaltyPoints, m.PointsYear,
            nt.TierName AS NextTierName, nt.MinYearlyPoints AS NextTierPoints
       FROM dbo.MEMBER m
       JOIN dbo.MEMBER_TIER t ON t.TierID = m.TierID
       OUTER APPLY (SELECT TOP (1) n.TierName, n.MinYearlyPoints FROM dbo.MEMBER_TIER n
                     WHERE n.TierRank > t.TierRank ORDER BY n.TierRank) nt
      WHERE m.MemberID = @memberId`,
    { memberId: [sql.Int, memberId] },
  );
  return r.recordset[0] || null;
}

async function listPurchasedPackages(memberId) {
  const r = await query(
    null,
    `SELECT PackageName, PackageType, State, RemainingSessions, CONVERT(VARCHAR(10), EndDate, 23) AS EndDate
       FROM dbo.vw_PurchasedPackage_Today
      WHERE MemberID = @memberId
      ORDER BY EndDate DESC, PurchasedPackageID`,
    { memberId: [sql.Int, memberId] },
  );
  return r.recordset;
}

async function listUpcomingAppointments(memberId) {
  const r = await query(
    null,
    `SELECT CONVERT(VARCHAR(10), WorkDate, 23) AS WorkDate, CONVERT(VARCHAR(5), StartTime, 108) AS StartTime,
            TrainerName, BranchName
       FROM dbo.vw_PTAppointment_Detail
      WHERE MemberID = @memberId AND Status = 'Booked' AND WorkDate >= CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE)
      ORDER BY WorkDate, StartTime`,
    { memberId: [sql.Int, memberId] },
  );
  return r.recordset;
}

module.exports = {
  listPackagesOnSale,
  listVariantsOnSale,
  listTiers,
  listBranchesWithAmenities,
  listUpcomingClasses,
  listExercises,
  findMemberLoyalty,
  listPurchasedPackages,
  listUpcomingAppointments,
};
