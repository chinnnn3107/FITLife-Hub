'use strict';
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');

/**
 * SQL for BRANCH, AMENITY and BRANCH_AMENITY (Conceptual and Logical Design v1.0, Section 1).
 * `ex` is a Transaction from withTransaction() or null for the pool. No business rule lives here.
 * Times are returned as 'HH:mm' strings so they do not depend on the driver's TIME conversion.
 */

const BRANCH_COLUMNS = `
  b.BranchID, b.BranchName, b.PhoneNumber, b.Address,
  CONVERT(VARCHAR(5), b.OpenTime, 108)  AS OpenTime,
  CONVERT(VARCHAR(5), b.CloseTime, 108) AS CloseTime,
  b.MaxCapacity,
  mgr.ManagerID, mgr.ManagerName`;

// vw_Branch_Manager: the employee with role BranchManager whose active assignment is at the branch (BRA-03)
const BRANCH_FROM = `
  FROM dbo.BRANCH b
  LEFT JOIN dbo.vw_Branch_Manager mgr ON mgr.BranchID = b.BranchID`;

async function listBranches(ex) {
  const r = await query(ex, `SELECT ${BRANCH_COLUMNS} ${BRANCH_FROM} ORDER BY b.BranchID`);
  return r.recordset;
}

async function findBranchById(ex, branchId) {
  const r = await query(ex, `SELECT ${BRANCH_COLUMNS} ${BRANCH_FROM} WHERE b.BranchID = @branchId`, {
    branchId: [sql.Int, branchId],
  });
  return r.recordset[0] || null;
}

/** Which of name / phone / address are already used by another branch (BRA-01). */
async function findBranchDuplicates(ex, { branchName, phoneNumber, address }, excludeBranchId = null) {
  const r = await query(
    ex,
    `SELECT
       MAX(CASE WHEN BranchName  = @branchName  THEN 1 ELSE 0 END) AS NameUsed,
       MAX(CASE WHEN PhoneNumber = @phoneNumber THEN 1 ELSE 0 END) AS PhoneUsed,
       MAX(CASE WHEN Address     = @address     THEN 1 ELSE 0 END) AS AddressUsed
     FROM dbo.BRANCH
     WHERE (@excludeId IS NULL OR BranchID <> @excludeId)
       AND (BranchName = @branchName OR PhoneNumber = @phoneNumber OR Address = @address)`,
    {
      branchName: [sql.NVarChar(100), branchName ?? null],
      phoneNumber: [sql.VarChar(15), phoneNumber ?? null],
      address: [sql.NVarChar(255), address ?? null],
      excludeId: [sql.Int, excludeBranchId],
    },
  );
  const row = r.recordset[0] || {};
  return { name: row.NameUsed === 1, phone: row.PhoneUsed === 1, address: row.AddressUsed === 1 };
}

async function insertBranch(ex, b) {
  const r = await query(
    ex,
    `INSERT INTO dbo.BRANCH (BranchName, PhoneNumber, Address, OpenTime, CloseTime, MaxCapacity)
     OUTPUT INSERTED.BranchID
     VALUES (@branchName, @phoneNumber, @address, CAST(@openTime AS TIME(0)), CAST(@closeTime AS TIME(0)), @maxCapacity)`,
    {
      branchName: [sql.NVarChar(100), b.branchName],
      phoneNumber: [sql.VarChar(15), b.phoneNumber],
      address: [sql.NVarChar(255), b.address],
      openTime: [sql.VarChar(8), b.openTime],
      closeTime: [sql.VarChar(8), b.closeTime],
      maxCapacity: [sql.Int, b.maxCapacity],
    },
  );
  return r.recordset[0].BranchID;
}

/** Updates only the given fields (PATCH). Branches are never deleted (BRA-05). */
async function updateBranch(ex, branchId, b) {
  const sets = [];
  const params = { branchId: [sql.Int, branchId] };
  if (b.branchName !== undefined) {
    sets.push('BranchName = @branchName');
    params.branchName = [sql.NVarChar(100), b.branchName];
  }
  if (b.phoneNumber !== undefined) {
    sets.push('PhoneNumber = @phoneNumber');
    params.phoneNumber = [sql.VarChar(15), b.phoneNumber];
  }
  if (b.address !== undefined) {
    sets.push('Address = @address');
    params.address = [sql.NVarChar(255), b.address];
  }
  if (b.openTime !== undefined) {
    sets.push('OpenTime = CAST(@openTime AS TIME(0))');
    params.openTime = [sql.VarChar(8), b.openTime];
  }
  if (b.closeTime !== undefined) {
    sets.push('CloseTime = CAST(@closeTime AS TIME(0))');
    params.closeTime = [sql.VarChar(8), b.closeTime];
  }
  if (b.maxCapacity !== undefined) {
    sets.push('MaxCapacity = @maxCapacity');
    params.maxCapacity = [sql.Int, b.maxCapacity];
  }
  if (!sets.length) return 0;
  const r = await query(ex, `UPDATE dbo.BRANCH SET ${sets.join(', ')} WHERE BranchID = @branchId`, params);
  return r.rowsAffected[0];
}

/** Amenities of the given branches (all branches when branchIds is omitted). */
async function listBranchAmenities(ex, branchIds) {
  const params = {};
  let where = '';
  if (branchIds && branchIds.length) {
    const names = branchIds.map((id, i) => {
      params[`b${i}`] = [sql.Int, id];
      return `@b${i}`;
    });
    where = `WHERE ba.BranchID IN (${names.join(', ')})`;
  }
  const r = await query(
    ex,
    `SELECT ba.BranchID, a.AmenityID, a.AmenityName, a.Description
     FROM dbo.BRANCH_AMENITY ba
     JOIN dbo.AMENITY a ON a.AmenityID = ba.AmenityID
     ${where}
     ORDER BY a.AmenityName`,
    params,
  );
  return r.recordset;
}

/** Replaces the amenity links of a branch (PUT /branches/{id}/amenities). Run inside a transaction. */
async function replaceBranchAmenities(ex, branchId, amenityIds) {
  await query(ex, 'DELETE FROM dbo.BRANCH_AMENITY WHERE BranchID = @branchId', { branchId: [sql.Int, branchId] });
  if (!amenityIds.length) return;
  const params = { branchId: [sql.Int, branchId] };
  const values = amenityIds.map((id, i) => {
    params[`a${i}`] = [sql.Int, id];
    return `(@branchId, @a${i})`;
  });
  await query(ex, `INSERT INTO dbo.BRANCH_AMENITY (BranchID, AmenityID) VALUES ${values.join(', ')}`, params);
}

async function listAmenities(ex) {
  const r = await query(ex, 'SELECT AmenityID, AmenityName, Description FROM dbo.AMENITY ORDER BY AmenityName');
  return r.recordset;
}

async function findAmenityById(ex, amenityId) {
  const r = await query(ex, 'SELECT AmenityID, AmenityName, Description FROM dbo.AMENITY WHERE AmenityID = @id', {
    id: [sql.Int, amenityId],
  });
  return r.recordset[0] || null;
}

async function findAmenityByName(ex, amenityName, excludeAmenityId = null) {
  const r = await query(
    ex,
    `SELECT AmenityID FROM dbo.AMENITY
     WHERE AmenityName = @name AND (@excludeId IS NULL OR AmenityID <> @excludeId)`,
    { name: [sql.NVarChar(100), amenityName], excludeId: [sql.Int, excludeAmenityId] },
  );
  return r.recordset[0] || null;
}

/** The ids among `amenityIds` that exist. */
async function findExistingAmenityIds(ex, amenityIds) {
  if (!amenityIds.length) return [];
  const params = {};
  const names = amenityIds.map((id, i) => {
    params[`a${i}`] = [sql.Int, id];
    return `@a${i}`;
  });
  const r = await query(ex, `SELECT AmenityID FROM dbo.AMENITY WHERE AmenityID IN (${names.join(', ')})`, params);
  return r.recordset.map((row) => row.AmenityID);
}

async function insertAmenity(ex, { amenityName, description }) {
  const r = await query(
    ex,
    `INSERT INTO dbo.AMENITY (AmenityName, Description) OUTPUT INSERTED.AmenityID VALUES (@name, @description)`,
    { name: [sql.NVarChar(100), amenityName], description: [sql.NVarChar(255), description ?? null] },
  );
  return r.recordset[0].AmenityID;
}

async function updateAmenity(ex, amenityId, { amenityName, description }) {
  const sets = [];
  const params = { id: [sql.Int, amenityId] };
  if (amenityName !== undefined) {
    sets.push('AmenityName = @name');
    params.name = [sql.NVarChar(100), amenityName];
  }
  if (description !== undefined) {
    sets.push('Description = @description');
    params.description = [sql.NVarChar(255), description];
  }
  if (!sets.length) return 0;
  const r = await query(ex, `UPDATE dbo.AMENITY SET ${sets.join(', ')} WHERE AmenityID = @id`, params);
  return r.rowsAffected[0];
}

module.exports = {
  listBranches,
  findBranchById,
  findBranchDuplicates,
  insertBranch,
  updateBranch,
  listBranchAmenities,
  replaceBranchAmenities,
  listAmenities,
  findAmenityById,
  findAmenityByName,
  findExistingAmenityIds,
  insertAmenity,
  updateAmenity,
};
