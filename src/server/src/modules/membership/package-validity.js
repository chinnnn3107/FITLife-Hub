'use strict';
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');

// Database value -> API value (API Contract, Table 7)
const STATE = { NotStarted: 'NOT_STARTED', Valid: 'VALID', Expired: 'EXPIRED', UsedUp: 'USED_UP' };

/**
 * Purchased-package validity check used by check-in (CHK-03, PKG-06).
 *
 * TEMPORARY ADAPTER: the owner of this rule is the purchased-package service of S3-16 (PT Packages, Trinh).
 * Until it is merged, this file reads dbo.fn_PurchasedPackage_State (src/database/views/04-derived-views.sql),
 * which is the same rule as the check-in trigger TR_CheckIn_Rules: a package is valid on a date when
 * StartDate <= date <= StartDate + DurationDays - 1. When S3-16 is ready, replace the body of
 * listValidPackages() with a call to that service; check-in.service.js does not change.
 *
 * @returns {Promise<Array<{purchasedPackageId, packageName, packageType, startDate, endDate, state, remainingSessions}>>}
 */
async function listValidPackages(ex, memberId, dateString) {
  const r = await query(
    ex,
    `SELECT PurchasedPackageID, PackageName, PackageType,
            CONVERT(VARCHAR(10), StartDate, 23) AS StartDate,
            CONVERT(VARCHAR(10), EndDate, 23)   AS EndDate,
            State, RemainingSessions
     FROM dbo.fn_PurchasedPackage_State(CAST(@asOf AS DATE))
     WHERE MemberID = @memberId AND IsValid = 1
     ORDER BY EndDate DESC`,
    { memberId: [sql.Int, memberId], asOf: [sql.VarChar(10), dateString] },
  );
  return r.recordset.map((p) => ({
    purchasedPackageId: p.PurchasedPackageID,
    packageName: p.PackageName,
    packageType: String(p.PackageType).toUpperCase(),
    startDate: p.StartDate,
    endDate: p.EndDate,
    state: STATE[p.State] || p.State,
    remainingSessions: p.RemainingSessions,
  }));
}

module.exports = { listValidPackages };
