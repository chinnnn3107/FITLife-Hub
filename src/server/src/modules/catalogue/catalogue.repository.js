'use strict';
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');
const { PackageType } = require('../../shared/enums');

const PACKAGE_COLUMNS = `p.PackageID, p.PackageName, p.PackageType, p.DurationDays, p.TotalSessions, p.Price, p.IsOnSale, p.ImageUrl,
  CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.PURCHASED_PACKAGE pp WHERE pp.PackageID = p.PackageID) THEN 1 ELSE 0 END AS BIT) AS IsSold`;

const toPackage = (r) => ({
  packageId: r.PackageID,
  packageName: r.PackageName,
  packageType: PackageType.toApi(r.PackageType),
  durationDays: r.DurationDays,
  totalSessions: r.TotalSessions,
  price: Number(r.Price),
  imageUrl: r.ImageUrl,
  isOnSale: r.IsOnSale,
  isSold: r.IsSold,
});

async function listPackages(executor, { packageType, includeOffSale }) {
  const r = await query(
    executor,
    `SELECT ${PACKAGE_COLUMNS} FROM dbo.PACKAGE p
      WHERE (@includeOffSale = 1 OR p.IsOnSale = 1)
        AND (@packageType IS NULL OR p.PackageType = @packageType)
      ORDER BY p.PackageType, p.Price, p.PackageID`,
    { includeOffSale: [sql.Bit, includeOffSale ? 1 : 0], packageType: [sql.VarChar(10), PackageType.toDb(packageType) ?? null] },
  );
  return r.recordset.map(toPackage);
}

async function findPackage(executor, packageId, { lock = false } = {}) {
  const r = await query(
    executor,
    `SELECT ${PACKAGE_COLUMNS} FROM dbo.PACKAGE p ${lock ? 'WITH (UPDLOCK, HOLDLOCK)' : ''} WHERE p.PackageID = @packageId`,
    { packageId: [sql.Int, packageId] },
  );
  return r.recordset[0] ? toPackage(r.recordset[0]) : null;
}

async function insertPackage(executor, p) {
  const r = await query(
    executor,
    `INSERT INTO dbo.PACKAGE (PackageName, DurationDays, TotalSessions, PackageType, Price, IsOnSale)
     VALUES (@packageName, @durationDays, @totalSessions, @packageType, @price, @isOnSale);
     SELECT CAST(SCOPE_IDENTITY() AS INT) AS PackageID;`,
    {
      packageName: [sql.NVarChar(100), p.packageName],
      durationDays: [sql.Int, p.durationDays],
      totalSessions: [sql.Int, p.totalSessions ?? null],
      packageType: [sql.VarChar(10), PackageType.toDb(p.packageType)],
      price: [sql.BigInt, p.price],
      isOnSale: [sql.Bit, p.isOnSale === false ? 0 : 1],
    },
  );
  return r.recordset[0].PackageID;
}

/** Updates only the given fields (PATCH). Price is updated in place (PRC-01). */
async function updatePackage(executor, packageId, fields) {
  const columns = {
    packageName: ['PackageName', sql.NVarChar(100)],
    price: ['Price', sql.BigInt],
    isOnSale: ['IsOnSale', sql.Bit],
    durationDays: ['DurationDays', sql.Int],
    totalSessions: ['TotalSessions', sql.Int],
  };
  const sets = [];
  const params = { packageId: [sql.Int, packageId] };
  for (const [key, [column, type]] of Object.entries(columns)) {
    if (fields[key] === undefined) continue;
    sets.push(`${column} = @${key}`);
    params[key] = [type, fields[key]];
  }
  if (!sets.length) return;
  await query(executor, `UPDATE dbo.PACKAGE SET ${sets.join(', ')} WHERE PackageID = @packageId`, params);
}

module.exports = { listPackages, findPackage, insertPackage, updatePackage };
