'use strict';
/**
 * Purchased packages (PURCHASED_PACKAGE). End date and state are derived on every read by
 * dbo.fn_PurchasedPackage_State(@asOf) (PKG-04, PKG-06); RemainingSessions is stored (PKG-05).
 */
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');
const { PackageType, PackageState } = require('../../shared/enums');
const { toIsoDate } = require('../../shared/dates');

// fn_PurchasedPackage_State + member, trainer and the appointment counters shown on the booking screen.
const SELECT_PACKAGES = `
  SELECT s.PurchasedPackageID, s.InvoiceID, s.MemberID, m.FullName AS MemberName, s.SoldAtBranchID,
         s.PackageID, s.PackageName, s.PackageType, s.DurationDays, s.TotalSessions,
         s.TrainerID, t.FullName AS TrainerName, tb.BranchID AS TrainerBranchID, tb.BranchName AS TrainerBranchName,
         s.PricePaid, s.StartDate, s.EndDate, s.RemainingSessions, s.State,
         ISNULL(c.Booked, 0) AS BookedSessions, ISNULL(c.Completed, 0) AS CompletedSessions,
         COUNT(*) OVER () AS TotalItems
    FROM dbo.fn_PurchasedPackage_State(ISNULL(CAST(@asOf AS DATE), CAST(GETDATE() AS DATE))) s
    JOIN dbo.MEMBER m ON m.MemberID = s.MemberID
    LEFT JOIN dbo.EMPLOYEE t ON t.EmployeeID = s.TrainerID
    LEFT JOIN dbo.vw_Employee_CurrentBranch tb ON tb.EmployeeID = s.TrainerID
    OUTER APPLY (SELECT SUM(CASE WHEN a.Status = 'Booked' THEN 1 ELSE 0 END)    AS Booked,
                        SUM(CASE WHEN a.Status = 'Completed' THEN 1 ELSE 0 END) AS Completed
                   FROM dbo.PT_APPOINTMENT a WHERE a.PurchasedPackageID = s.PurchasedPackageID) c`;

function toPurchasedPackage(r) {
  return {
    purchasedPackageId: r.PurchasedPackageID,
    invoiceId: r.InvoiceID,
    member: { memberId: r.MemberID, fullName: r.MemberName },
    package: {
      packageId: r.PackageID,
      packageName: r.PackageName,
      packageType: PackageType.toApi(r.PackageType),
      durationDays: r.DurationDays,
    },
    soldAtBranchId: r.SoldAtBranchID,
    pricePaid: Number(r.PricePaid),
    startDate: toIsoDate(r.StartDate),
    endDate: toIsoDate(r.EndDate),
    state: PackageState.toApi(r.State),
    totalSessions: r.TotalSessions,
    remainingSessions: r.RemainingSessions,
    bookedSessions: r.BookedSessions,
    completedSessions: r.CompletedSessions,
    trainer: r.TrainerID
      ? { trainerId: r.TrainerID, fullName: r.TrainerName, branchId: r.TrainerBranchID, branchName: r.TrainerBranchName }
      : null,
  };
}

/** Filters shared by both lists. Every value is a parameter (never concatenated). */
function filterSql(f) {
  const where = ['1 = 1'];
  const params = { asOf: [sql.VarChar(10), f.asOf || null] };
  if (f.memberId) {
    where.push('s.MemberID = @memberId');
    params.memberId = [sql.Int, f.memberId];
  }
  if (f.trainerId) {
    where.push('s.TrainerID = @trainerId');
    params.trainerId = [sql.Int, f.trainerId];
  }
  if (f.branchId) {
    // Branch of a PT package = current branch of its trainer (BM scope, API Contract Table 15).
    where.push('tb.BranchID = @branchId');
    params.branchId = [sql.Int, f.branchId];
  }
  if (f.packageType) {
    where.push('s.PackageType = @packageType');
    params.packageType = [sql.VarChar(10), PackageType.toDb(f.packageType)];
  }
  if (f.state) {
    where.push('s.State = @state');
    params.state = [sql.VarChar(10), PackageState.toDb(f.state)];
  }
  return { where: where.join(' AND '), params };
}

/** Paged list. asOf ('yyyy-MM-dd') null = today. */
async function list(executor, filters, { offset, limit }) {
  const { where, params } = filterSql(filters);
  const r = await query(
    executor,
    `${SELECT_PACKAGES}
      WHERE ${where}
      ORDER BY CASE s.State WHEN 'Valid' THEN 0 WHEN 'NotStarted' THEN 1 WHEN 'UsedUp' THEN 2 ELSE 3 END,
               s.StartDate DESC, s.PurchasedPackageID DESC
      OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    { ...params, offset: [sql.Int, offset], limit: [sql.Int, limit] },
  );
  return { items: r.recordset.map(toPurchasedPackage), totalItems: r.recordset[0]?.TotalItems ?? 0 };
}

async function findById(executor, purchasedPackageId, asOf = null) {
  const r = await query(
    executor,
    `${SELECT_PACKAGES} WHERE s.PurchasedPackageID = @id`,
    { asOf: [sql.VarChar(10), asOf], id: [sql.Int, purchasedPackageId] },
  );
  return r.recordset[0] ? toPurchasedPackage(r.recordset[0]) : null;
}

/**
 * Locks the purchased package row (UPDLOCK) for the rest of the transaction, so booking, cancellation
 * and reassignment of the same package run one after the other.
 */
async function lock(tx, purchasedPackageId) {
  await query(tx, 'SELECT PurchasedPackageID FROM dbo.PURCHASED_PACKAGE WITH (UPDLOCK, ROWLOCK) WHERE PurchasedPackageID = @id', {
    id: [sql.Int, purchasedPackageId],
  });
}

/** Packages of the member whose validity period covers the date (CHK-03: check-in; PT-02: booking). */
async function validOn(executor, memberId, date, packageType) {
  const r = await query(
    executor,
    `${SELECT_PACKAGES}
      WHERE s.MemberID = @memberId AND s.IsValid = 1 AND (@packageType IS NULL OR s.PackageType = @packageType)
      ORDER BY s.EndDate`,
    {
      asOf: [sql.VarChar(10), date || null],
      memberId: [sql.Int, memberId],
      packageType: [sql.VarChar(10), PackageType.toDb(packageType) ?? null],
    },
  );
  return r.recordset.map(toPurchasedPackage);
}

// ---------- Creation from an invoice (POS, S3-17) ----------

async function findPackagesForSale(tx, packageIds) {
  if (!packageIds.length) return [];
  const r = await query(
    tx,
    `SELECT p.PackageID, p.PackageName, p.PackageType, p.TotalSessions, p.Price, p.IsOnSale
       FROM dbo.PACKAGE p WITH (HOLDLOCK)
      WHERE p.PackageID IN (SELECT CAST(value AS INT) FROM STRING_SPLIT(@ids, ','))`,
    { ids: [sql.VarChar(sql.MAX), packageIds.join(',')] },
  );
  return r.recordset;
}

async function findWorkingTrainers(tx, trainerIds) {
  if (!trainerIds.length) return [];
  const r = await query(
    tx,
    `SELECT e.EmployeeID FROM dbo.EMPLOYEE e
      WHERE e.Role = 'PT' AND e.Status = 'Working'
        AND e.EmployeeID IN (SELECT CAST(value AS INT) FROM STRING_SPLIT(@ids, ','))`,
    { ids: [sql.VarChar(sql.MAX), trainerIds.join(',')] },
  );
  return r.recordset.map((x) => x.EmployeeID);
}

async function insert(tx, row) {
  const r = await query(
    tx,
    `INSERT INTO dbo.PURCHASED_PACKAGE (InvoiceID, PackageID, TrainerID, PricePaid, StartDate, RemainingSessions)
     VALUES (@invoiceId, @packageId, @trainerId, @pricePaid, @startDate, @remainingSessions);
     SELECT CAST(SCOPE_IDENTITY() AS INT) AS PurchasedPackageID;`,
    {
      invoiceId: [sql.Int, row.invoiceId],
      packageId: [sql.Int, row.packageId],
      trainerId: [sql.Int, row.trainerId ?? null],
      pricePaid: [sql.BigInt, row.pricePaid],
      startDate: [sql.VarChar(10), row.startDate],
      remainingSessions: [sql.Int, row.remainingSessions ?? null],
    },
  );
  return r.recordset[0].PurchasedPackageID;
}

module.exports = { list, findById, lock, validOn, findPackagesForSale, findWorkingTrainers, insert, toPurchasedPackage };
