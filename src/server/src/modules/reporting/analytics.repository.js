'use strict';
const { query } = require('../../db/unitOfWork');
const { rows, today } = require('../../shared/salesUtils');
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
      SELECT DISTINCT p.MemberID, p.InvoiceID, p.SoldAtBranchID, m.RegisteredDate AS EventDate, 1 AS NewMember, 0 AS Renewal
      FROM purchases p JOIN dbo.MEMBER m ON m.MemberID = p.MemberID
      WHERE p.PurchaseNumber = 1 AND ${packageBranchFilter}
      UNION ALL
      SELECT DISTINCT MemberID, InvoiceID, SoldAtBranchID, StartDate, 0, 1
      FROM purchases WHERE PurchaseNumber > 1 AND ${packageBranchFilter}
    ), inPeriod AS (
      SELECT SoldAtBranchID, CONVERT(char(7), EventDate, 23) AS Month, NewMember, Renewal
      FROM events WHERE EventDate BETWEEN @from AND @to
    )
    SELECT Month, SoldAtBranchID AS BranchID, SUM(NewMember) AS NewMembers, SUM(Renewal) AS Renewals
    FROM inPeriod GROUP BY GROUPING SETS ((Month), (SoldAtBranchID))
    ORDER BY Month, BranchID;

    SELECT b.BranchID, b.BranchName, COUNT(p.PurchasedPackageID) AS ValidPurchasedPackages
    FROM dbo.BRANCH b
    LEFT JOIN dbo.fn_PurchasedPackage_State(@today) p ON p.SoldAtBranchID = b.BranchID AND p.State = 'Valid'
    WHERE (@branchId IS NULL OR b.BranchID = @branchId)
    GROUP BY b.BranchID, b.BranchName ORDER BY b.BranchName, b.BranchID;
  `, { ...filters, today: today() });
  const entries = rows(result);
  const byBranch = new Map(entries.filter((row) => row.branchId != null).map((row) => [row.branchId, row]));
  const branches = result.recordsets[1].map(({ BranchID, BranchName, ValidPurchasedPackages }) => ({
    branchId: BranchID, branchName: BranchName, validPurchasedPackages: ValidPurchasedPackages,
    newMembers: byBranch.get(BranchID)?.newMembers ?? 0,
    renewals: byBranch.get(BranchID)?.renewals ?? 0,
  }));
  const months = entries.filter((row) => row.month != null).map(({ month, newMembers, renewals }) => ({ month, newMembers, renewals }));
  return { validPurchasedPackages: branches.reduce((total, row) => total + row.validPurchasedPackages, 0), months, branches };
}

async function retention(filters, options) {
  // Gom MAX gói và MAX check-in một lần cho cả bảng (GROUP BY) thay vì APPLY từng hội viên, và lưu
  // candidates vào #candidates để đếm và lấy trang không phải tính lại (đo: 17 s xuống 1 s, cùng kết quả).
  const result = await query(null, `
    DECLARE @day date = CAST(@today AS date);

    -- Check-in gần nhất của từng hội viên, tính MỘT lần và có khóa MemberID. Nếu để làm bảng con trong
    -- JOIN, khi lọc theo chi nhánh SQL Server chuyển sang quét CHECK_IN lặp lại (đo: 22 s thay vì 1 s).
    SELECT MemberID, MAX(CheckInTime) AS LastCheckIn
    INTO #visit
    FROM dbo.CHECK_IN
    WHERE @kind = 'INACTIVE' AND CheckInTime < DATEADD(day, 1, @day)  -- EXPIRING không cần quét CHECK_IN
    GROUP BY MemberID;
    CREATE UNIQUE CLUSTERED INDEX IX_visit ON #visit (MemberID);

    SELECT m.MemberID, m.FullName, p.PackageEndDate, v.LastCheckIn
    INTO #candidates
    FROM (
      SELECT MemberID, MAX(EndDate) AS PackageEndDate
      FROM dbo.vw_PurchasedPackage
      WHERE StartDate <= @day AND ${packageBranchFilter}
      GROUP BY MemberID
      HAVING MAX(EndDate) >= @day
    ) p
    JOIN dbo.MEMBER m ON m.MemberID = p.MemberID
    JOIN dbo.ACCOUNT a ON a.AccountID = m.AccountID AND a.Status = 'Active'
    LEFT JOIN #visit v ON v.MemberID = m.MemberID
    WHERE (@kind = 'EXPIRING' AND p.PackageEndDate <= DATEADD(day, @endsWithinDays, @day))
       OR (@kind = 'INACTIVE' AND COALESCE(CAST(v.LastCheckIn AS date), m.RegisteredDate)
             <= DATEADD(day, -@inactiveDays, @day));

    SELECT p.MemberID, p.FullName, CONVERT(char(10), p.PackageEndDate, 23) AS PackageEndDate, p.LastCheckIn, totals.TotalItems
    FROM (SELECT COUNT(*) AS TotalItems FROM #candidates) totals
    OUTER APPLY (
      SELECT MemberID, FullName, PackageEndDate, LastCheckIn FROM #candidates
      ORDER BY PackageEndDate, MemberID OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY
    ) p
    ORDER BY p.PackageEndDate, p.MemberID;
  `, {
    branchId: filters.branchId,
    today: filters.to,
    kind: options.kind ?? 'EXPIRING',
    endsWithinDays: options.endsWithinDays,
    inactiveDays: options.inactiveDays,
    offset: (options.page - 1) * options.pageSize,
    pageSize: options.pageSize,
  });
  const entries = rows(result);
  return {
    total: entries[0]?.totalItems ?? 0,
    items: entries.filter(({ memberId }) => memberId != null).map(({ memberId, fullName, packageEndDate, lastCheckIn }) => ({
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
    WITH scopedVisits AS (
      SELECT ci.BranchID, CAST(ci.CheckInTime AS date) AS VisitDate, CAST(ci.CheckInTime AS time) AS VisitTime
      FROM dbo.CHECK_IN ci
      WHERE (@branchId IS NULL OR ci.BranchID = @branchId)
        AND ci.CheckInTime >= @from AND ci.CheckInTime < DATEADD(day, 1, CAST(@to AS date))
    ), visitDays AS (
      SELECT DISTINCT BranchID, VisitDate FROM scopedVisits
    ), slotCounts AS (
      SELECT v.BranchID, v.VisitDate, t.TimeSlotID, COUNT(*) AS CheckInCount
      FROM scopedVisits v
      JOIN dbo.TIME_SLOT t ON v.VisitTime >= t.StartTime AND v.VisitTime < t.EndTime
      GROUP BY v.BranchID, v.VisitDate, t.TimeSlotID
    )
    SELECT CONVERT(char(10), d.VisitDate, 23) AS [Date], t.TimeSlotID,
           CONVERT(char(5), t.StartTime, 108) AS StartTime, CONVERT(char(5), t.EndTime, 108) AS EndTime,
           d.BranchID, b.BranchName, COALESCE(c.CheckInCount, 0) AS CheckInCount,
           100.0 * COALESCE(c.CheckInCount, 0) / b.MaxCapacity AS OccupancyRate
    FROM visitDays d
    JOIN dbo.BRANCH b ON b.BranchID = d.BranchID
    JOIN dbo.TIME_SLOT t ON t.StartTime >= b.OpenTime AND t.EndTime <= b.CloseTime
    LEFT JOIN slotCounts c ON c.BranchID = d.BranchID AND c.VisitDate = d.VisitDate AND c.TimeSlotID = t.TimeSlotID
    ORDER BY OccupancyRate DESC, [Date], t.TimeSlotID, d.BranchID;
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
