'use strict';
// SQL of the purchased packages (PURCHASED_PACKAGE). The start date (= invoice date), the end date and the
// state are derived on every read by dbo.fn_PurchasedPackage_State(@asOf) (PKG-04, PKG-06);
// RemainingSessions and PlanURL are stored (PKG-05, PLN-01). A PT package has no assigned PT (PKG-07).
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');
const { PackageType, PackageState } = require('../../shared/enums');
const { toIsoDate } = require('../../shared/dates');

// fn_PurchasedPackage_State + member + the appointment counters shown on the booking screen.
const SELECT_PACKAGES = `
  SELECT s.PurchasedPackageID, s.InvoiceID, s.MemberID, m.FullName AS MemberName, s.SoldAtBranchID,
         s.PackageID, s.PackageName, s.PackageType, s.DurationDays, s.TotalSessions,
         s.PricePaid, s.StartDate, s.EndDate, s.RemainingSessions, s.State,
         CAST(CASE WHEN s.PlanURL IS NULL THEN 0 ELSE 1 END AS BIT) AS HasTrainingPlan,
         ISNULL(c.Booked, 0) AS BookedSessions, ISNULL(c.Completed, 0) AS CompletedSessions,
         COUNT(*) OVER () AS TotalItems
    FROM dbo.fn_PurchasedPackage_State(ISNULL(CAST(@asOf AS DATE), CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE))) s
    JOIN dbo.MEMBER m ON m.MemberID = s.MemberID
    OUTER APPLY (SELECT SUM(CASE WHEN a.Status = 'Booked' THEN 1 ELSE 0 END)    AS Booked,
                        SUM(CASE WHEN a.Status = 'Completed' THEN 1 ELSE 0 END) AS Completed
                   FROM dbo.PT_APPOINTMENT a WHERE a.PurchasedPackageID = s.PurchasedPackageID) c`;

function toPurchasedPackage(row) {
  return {
    purchasedPackageId: row.PurchasedPackageID,
    invoiceId: row.InvoiceID,
    member: { memberId: row.MemberID, fullName: row.MemberName },
    package: {
      packageId: row.PackageID,
      packageName: row.PackageName,
      packageType: PackageType.toApi(row.PackageType),
      durationDays: row.DurationDays,
    },
    soldAtBranchId: row.SoldAtBranchID,
    pricePaid: Number(row.PricePaid),
    startDate: toIsoDate(row.StartDate),
    endDate: toIsoDate(row.EndDate),
    state: PackageState.toApi(row.State),
    totalSessions: row.TotalSessions,
    remainingSessions: row.RemainingSessions,
    bookedSessions: row.BookedSessions,
    completedSessions: row.CompletedSessions,
    hasTrainingPlan: row.HasTrainingPlan,
  };
}

// GET /members/{id}/purchased-packages. filters: { memberId, state?, packageType?, soldAtBranchId? }
async function list(executor, filters, paging) {
  const where = ['s.MemberID = @memberId'];
  const params = {
    asOf: [sql.VarChar(10), null],
    memberId: [sql.Int, filters.memberId],
    offset: [sql.Int, paging.offset],
    limit: [sql.Int, paging.limit],
  };
  if (filters.packageType) {
    where.push('s.PackageType = @packageType');
    params.packageType = [sql.VarChar(10), PackageType.toDb(filters.packageType)];
  }
  if (filters.state) {
    where.push('s.State = @state');
    params.state = [sql.VarChar(10), PackageState.toDb(filters.state)];
  }
  // Branch Manager: only the packages whose invoice was issued at this branch.
  if (filters.soldAtBranchId) {
    where.push('s.SoldAtBranchID = @soldAtBranchId');
    params.soldAtBranchId = [sql.Int, filters.soldAtBranchId];
  }
  const result = await query(
    executor,
    `${SELECT_PACKAGES}
      WHERE ${where.join(' AND ')}
      ORDER BY CASE s.State WHEN 'Valid' THEN 0 WHEN 'UsedUp' THEN 1 ELSE 2 END,
               s.StartDate DESC, s.PurchasedPackageID DESC
      OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    params,
  );
  const totalItems = result.recordset.length > 0 ? result.recordset[0].TotalItems : 0;
  return { items: result.recordset.map(toPurchasedPackage), totalItems: totalItems };
}

// One purchased package, or null. asOf ('yyyy-MM-dd') null = today.
async function findById(executor, purchasedPackageId, asOf) {
  const result = await query(executor, `${SELECT_PACKAGES} WHERE s.PurchasedPackageID = @id`, {
    asOf: [sql.VarChar(10), asOf || null],
    id: [sql.Int, purchasedPackageId],
  });
  return result.recordset[0] ? toPurchasedPackage(result.recordset[0]) : null;
}

// Locks the row until the transaction ends, so booking and cancelling of one package run one after the other.
async function lock(tx, purchasedPackageId) {
  await query(tx, 'SELECT PurchasedPackageID FROM dbo.PURCHASED_PACKAGE WITH (UPDLOCK, ROWLOCK) WHERE PurchasedPackageID = @id', {
    id: [sql.Int, purchasedPackageId],
  });
}

// What a PT has done with a package: taught (a Completed appointment), booked (a Booked appointment),
// and started (a Booked appointment whose time slot has begun, for example the assessment session).
async function trainerActivity(executor, purchasedPackageId, trainerId) {
  const result = await query(
    executor,
    `SELECT ISNULL(SUM(CASE WHEN d.Status = 'Completed' THEN 1 ELSE 0 END), 0) AS Taught,
            ISNULL(SUM(CASE WHEN d.Status = 'Booked' THEN 1 ELSE 0 END), 0) AS Booked,
            ISNULL(SUM(CASE WHEN d.Status = 'Booked' AND d.StartsAt <= DATEADD(HOUR, 7, GETUTCDATE()) THEN 1 ELSE 0 END), 0) AS Started
       FROM dbo.vw_PTAppointment_Detail d
      WHERE d.PurchasedPackageID = @pp AND d.TrainerID = @trainerId`,
    { pp: [sql.Int, purchasedPackageId], trainerId: [sql.Int, trainerId] },
  );
  const row = result.recordset[0];
  return { taught: row.Taught > 0, booked: row.Booked > 0, started: row.Started > 0 };
}

// The storage key of the training plan (PlanURL), or null.
async function findPlanKey(executor, purchasedPackageId) {
  const result = await query(executor, 'SELECT PlanURL FROM dbo.PURCHASED_PACKAGE WHERE PurchasedPackageID = @id', {
    id: [sql.Int, purchasedPackageId],
  });
  return result.recordset[0] ? result.recordset[0].PlanURL : null;
}

async function setPlanKey(executor, purchasedPackageId, planKey) {
  await query(executor, 'UPDATE dbo.PURCHASED_PACKAGE SET PlanURL = @key WHERE PurchasedPackageID = @id', {
    id: [sql.Int, purchasedPackageId],
    key: [sql.NVarChar(500), planKey],
  });
}

async function confirmSpaVisit(purchasedPackageId) {
  const result = await query(null, 'EXEC dbo.sp_ConfirmSpaVisit @PurchasedPackageID = @id', {
    id: [sql.Int, purchasedPackageId],
  });
  const visit = result.recordset[0];
  return { purchasedPackageId: visit.PurchasedPackageID, remainingSessions: visit.RemainingSessions };
}

module.exports = { list, findById, lock, trainerActivity, findPlanKey, setPlanKey, toPurchasedPackage, confirmSpaVisit };
