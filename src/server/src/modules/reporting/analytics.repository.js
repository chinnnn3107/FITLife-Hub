'use strict';
const { query } = require('../../db/unitOfWork');
const { rows } = require('../../shared/salesUtils');
const { toIsoDateTime } = require('../../shared/dates');

const branchFilter = '(@branchId IS NULL OR BranchID = @branchId)';
const packageBranchFilter = '(@branchId IS NULL OR SoldAtBranchID = @branchId)';

async function report(filters, sql) {
  return rows(await query(null, sql, filters));
}

async function growth(filters) {
  const result = await query(null, `
    WITH purchases AS (
      SELECT MemberID, InvoiceID, StartDate, SoldAtBranchID,
             DENSE_RANK() OVER (PARTITION BY MemberID ORDER BY IssuedAt, InvoiceID) AS PurchaseNumber
      FROM dbo.vw_PurchasedPackage
    ), events AS (
      SELECT DISTINCT p.MemberID, p.InvoiceID, m.RegisteredDate AS EventDate, 1 AS NewMember, 0 AS Renewal
      FROM purchases p JOIN dbo.MEMBER m ON m.MemberID = p.MemberID
      WHERE p.PurchaseNumber = 1 AND ${packageBranchFilter}
      UNION ALL
      SELECT DISTINCT MemberID, InvoiceID, StartDate, 0, 1
      FROM purchases WHERE PurchaseNumber > 1 AND ${packageBranchFilter}
    )
    SELECT CONVERT(char(7), EventDate, 23) AS Month, SUM(NewMember) AS NewMembers, SUM(Renewal) AS Renewals
    FROM events WHERE EventDate BETWEEN @from AND @to
    GROUP BY CONVERT(char(7), EventDate, 23) ORDER BY Month;

    SELECT COUNT(*) AS ValidPurchasedPackages
    FROM dbo.fn_PurchasedPackage_State(CAST(GETDATE() AS date))
    WHERE State = 'Valid' AND ${packageBranchFilter};
  `, filters);
  return { validPurchasedPackages: result.recordsets[1][0].ValidPurchasedPackages, months: rows(result) };
}

async function retention(filters, options) {
  const result = await query(null, `
    SELECT m.MemberID, m.FullName, CONVERT(char(10), p.PackageEndDate, 23) AS PackageEndDate,
           visit.LastCheckIn, COUNT(*) OVER () AS TotalItems
    FROM dbo.MEMBER m
    CROSS APPLY (
      SELECT MAX(EndDate) AS PackageEndDate FROM dbo.vw_PurchasedPackage
      WHERE MemberID = m.MemberID AND ${packageBranchFilter}
    ) p
    OUTER APPLY (
      SELECT MAX(CheckInTime) AS LastCheckIn FROM dbo.CHECK_IN WHERE MemberID = m.MemberID
    ) visit
    WHERE p.PackageEndDate IS NOT NULL AND (
      p.PackageEndDate BETWEEN CAST(GETDATE() AS date) AND DATEADD(day, @endsWithinDays, CAST(GETDATE() AS date))
      OR COALESCE(visit.LastCheckIn, m.RegisteredDate) <= DATEADD(day, -@inactiveDays, GETDATE())
    )
    ORDER BY p.PackageEndDate, m.MemberID OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY;
  `, {
    branchId: filters.branchId,
    endsWithinDays: options.endsWithinDays,
    inactiveDays: options.inactiveDays,
    offset: (options.page - 1) * options.pageSize,
    pageSize: options.pageSize,
  });
  const entries = rows(result);
  return {
    total: entries[0]?.totalItems ?? 0,
    items: entries.map(({ memberId, fullName, packageEndDate, lastCheckIn }) => ({
      member: { memberId, fullName }, packageEndDate, lastCheckIn: toIsoDateTime(lastCheckIn),
    })),
  };
}

function tiers() {
  return report({}, `
    SELECT TierName AS Tier, MemberCount,
           COALESCE(100.0 * MemberCount / NULLIF(SUM(MemberCount) OVER (), 0), 0) AS Percentage
    FROM dbo.vw_MemberTier_Distribution ORDER BY TierRank;
  `);
}

async function occupancy(filters) {
  const entries = await report(filters, `
    SELECT CONVERT(char(10), ci.CheckInTime, 23) AS [Date], t.TimeSlotID,
           CONVERT(char(5), t.StartTime, 108) AS StartTime, CONVERT(char(5), t.EndTime, 108) AS EndTime,
           ci.BranchID, b.BranchName, COUNT(*) AS CheckInCount,
           100.0 * COUNT(*) / b.MaxCapacity AS OccupancyRate
    FROM dbo.CHECK_IN ci
    JOIN dbo.BRANCH b ON b.BranchID = ci.BranchID
    JOIN dbo.TIME_SLOT t ON CAST(ci.CheckInTime AS time) >= t.StartTime AND CAST(ci.CheckInTime AS time) < t.EndTime
    WHERE (@branchId IS NULL OR ci.BranchID = @branchId)
      AND ci.CheckInTime >= @from AND ci.CheckInTime < DATEADD(day, 1, CAST(@to AS date))
    GROUP BY CONVERT(char(10), ci.CheckInTime, 23), t.TimeSlotID, t.StartTime, t.EndTime,
             ci.BranchID, b.BranchName, b.MaxCapacity
    ORDER BY OccupancyRate DESC, [Date], t.TimeSlotID, ci.BranchID;
  `);
  return entries.map(({ timeSlotId, startTime, endTime, branchId, branchName, ...metrics }) => ({
    ...metrics, branch: { branchId, branchName }, timeSlot: { timeSlotId, startTime, endTime },
  }));
}

async function utilisation(filters) {
  const entries = await report(filters, `
    SELECT TrainerID, TrainerName,
           SUM(CASE WHEN Status = 'Booked' THEN 1 ELSE 0 END) AS BookedCount,
           SUM(CASE WHEN Status = 'Completed' THEN 1 ELSE 0 END) AS CompletedCount,
           SUM(CASE WHEN Status = 'NoShow' THEN 1 ELSE 0 END) AS NoShowCount
    FROM dbo.vw_PTAppointment_Detail
    WHERE ${branchFilter} AND WorkDate BETWEEN @from AND @to
      AND Status IN ('Booked', 'Completed', 'NoShow')
    GROUP BY TrainerID, TrainerName ORDER BY TrainerName, TrainerID;
  `);
  return entries.map(({ trainerId, trainerName, ...metrics }) => ({
    ...metrics, trainer: { trainerId, fullName: trainerName },
  }));
}

async function demand(filters) {
  const entries = await report(filters, `
    SELECT CONVERT(char(10), RequestedDate, 23) AS [Date], TimeSlotID,
           CONVERT(char(5), StartTime, 108) AS StartTime, CONVERT(char(5), EndTime, 108) AS EndTime,
           BranchID, BranchName, COUNT(*) AS RequestCount
    FROM dbo.vw_BookingRequest_Detail
    WHERE ${branchFilter} AND RequestedDate BETWEEN @from AND @to
    GROUP BY RequestedDate, TimeSlotID, StartTime, EndTime, BranchID, BranchName
    ORDER BY [Date], TimeSlotID, BranchID;
  `);
  return entries.map(({ timeSlotId, startTime, endTime, branchId, branchName, ...metrics }) => ({
    ...metrics, timeSlot: { timeSlotId, startTime, endTime }, branch: branchId ? { branchId, branchName } : null,
  }));
}

async function groupFill(filters) {
  const entries = await report(filters, `
    SELECT GroupClassID, ClassName, InstructorID, InstructorName, COUNT(*) AS SessionCount,
           SUM(RegisteredCount) AS RegisteredCount, SUM(Capacity) AS Capacity,
           100.0 * SUM(RegisteredCount) / SUM(Capacity) AS FillRate
    FROM dbo.vw_GroupSession_Detail
    WHERE ${branchFilter} AND SessionDate BETWEEN @from AND @to AND Status <> 'Cancelled'
    GROUP BY GroupClassID, ClassName, InstructorID, InstructorName
    ORDER BY ClassName, InstructorName, GroupClassID, InstructorID;
  `);
  return entries.map(({ groupClassId, className, instructorId, instructorName, ...metrics }) => ({
    ...metrics, groupClass: { groupClassId, className }, instructor: { instructorId, fullName: instructorName },
  }));
}

async function ratings(filters) {
  const entries = await report(filters, `
    SELECT TrainerID, TrainerName, COUNT(*) AS SessionsTaught,
           AVG(CAST(Rating AS decimal(4, 2))) AS AverageRating,
           COUNT(CASE WHEN Rating = 1 THEN 1 END) AS Star1,
           COUNT(CASE WHEN Rating = 2 THEN 1 END) AS Star2,
           COUNT(CASE WHEN Rating = 3 THEN 1 END) AS Star3,
           COUNT(CASE WHEN Rating = 4 THEN 1 END) AS Star4,
           COUNT(CASE WHEN Rating = 5 THEN 1 END) AS Star5
    FROM dbo.vw_PTAppointment_Detail
    WHERE ${branchFilter} AND WorkDate BETWEEN @from AND @to AND Status = 'Completed'
    GROUP BY TrainerID, TrainerName ORDER BY TrainerName, TrainerID;
  `);
  return entries.map(({ trainerId, trainerName, sessionsTaught, averageRating, star1, star2, star3, star4, star5 }) => ({
    trainer: { trainerId, fullName: trainerName }, sessionsTaught, averageRating,
    distribution: { 1: star1, 2: star2, 3: star3, 4: star4, 5: star5 },
    hasReviews: averageRating !== null,
  }));
}

module.exports = { growth, retention, tiers, occupancy, utilisation, demand, groupFill, ratings };
