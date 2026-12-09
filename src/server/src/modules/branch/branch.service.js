'use strict';
// Branches and the shared amenity list (SAD 4.13, UC 2.6, UC 2.23).
//  - Branch name, address and phone number are unique (BRA-01): checked first to give a precise 409.
//  - OpenTime < CloseTime and MaxCapacity > 0 (BRA-02): 422.
//  - The manager is not stored: it is the employee with role BranchManager assigned to the branch (BRA-03).
//  - An amenity may exist without any branch (BRA-04). Branches are never deleted (BRA-05).
//  - The live crowd level comes from the check-in service (UC 2.22).
const branchRepository = require('./branch.repository');
const checkInService = require('../membership/check-in.service');
const unitOfWork = require('../../db/unitOfWork');
const { AppError, msg, notFound, validation } = require('../../shared/errors');

// ---------- Converting database rows to API objects ----------

function toAmenity(row) {
  return {
    amenityId: row.AmenityID,
    amenityName: row.AmenityName,
    description: row.Description,
  };
}

// row: a BRANCH row; amenityRows: its amenities; occupancy: its live crowd level (or null).
function toBranch(row, amenityRows, occupancy) {
  let manager = null;
  if (row.ManagerID) {
    manager = { employeeId: row.ManagerID, fullName: row.ManagerName };
  }
  return {
    branchId: row.BranchID,
    branchName: row.BranchName,
    phoneNumber: row.PhoneNumber,
    address: row.Address,
    openTime: row.OpenTime,
    closeTime: row.CloseTime,
    maxCapacity: row.MaxCapacity,
    amenities: amenityRows.map(toAmenity),
    manager: manager,
    managerName: row.ManagerName || null,
    occupancy: occupancy || null,
  };
}

// ---------- Errors ----------

function duplicateBranchValue(fields) {
  const details = fields.map(function (field) {
    return { field: field, code: 'DUPLICATE_VALUE' };
  });
  return new AppError(409, 'DUPLICATE_VALUE', msg('Giá trị đã được chi nhánh khác sử dụng.', 'The value is already used by another branch.'), details);
}

function amenityNameUsed() {
  return new AppError(409, 'DUPLICATE_VALUE', msg('Tên tiện ích đã tồn tại.', 'The amenity name is already used.'), [
    { field: 'amenityName', code: 'DUPLICATE_VALUE' },
  ]);
}

// ---------- Checks ----------

// BRA-01: name, phone number and address may not be used by another branch.
async function checkDuplicates(tx, data, excludeBranchId) {
  const used = await branchRepository.findBranchDuplicates(tx, data, excludeBranchId);
  const fields = [];
  if (used.name) fields.push('branchName');
  if (used.phone) fields.push('phoneNumber');
  if (used.address) fields.push('address');
  if (fields.length > 0) {
    throw duplicateBranchValue(fields);
  }
}

// Every amenity id must exist. Returns the ids without repeats.
async function checkAmenitiesExist(tx, amenityIds) {
  const uniqueIds = [];
  for (const id of amenityIds) {
    if (!uniqueIds.includes(id)) uniqueIds.push(id);
  }
  const existingIds = await branchRepository.findExistingAmenityIds(tx, uniqueIds);
  const missingIds = uniqueIds.filter((id) => !existingIds.includes(id));
  if (missingIds.length > 0) {
    throw validation([{ field: 'amenityIds', code: 'INVALID_VALUE', message: msg('Tiện ích không tồn tại: ' + missingIds.join(', '), 'Unknown amenity: ' + missingIds.join(', ')) }]);
  }
  return uniqueIds;
}

// ---------- Branches ----------

// GET /branches (public)
async function listBranches() {
  const branchRows = await branchRepository.listBranches(null);
  const amenityLinks = await branchRepository.listBranchAmenities(null);
  const occupancies = await checkInService.listLiveOccupancy();

  return branchRows.map(function (row) {
    const amenities = amenityLinks.filter((link) => link.BranchID === row.BranchID);
    const occupancy = occupancies.find((o) => o.branchId === row.BranchID);
    return toBranch(row, amenities, occupancy);
  });
}

// GET /branches/{id} (public). Inside a transaction (tx) the live occupancy is not read.
async function getBranch(branchId, tx) {
  if (tx === undefined) tx = null;
  const row = await branchRepository.findBranchById(tx, branchId);
  if (!row) {
    throw notFound('branch');
  }
  const amenities = await branchRepository.listBranchAmenities(tx, [branchId]);
  let occupancy = null;
  if (!tx) {
    occupancy = await checkInService.getLiveOccupancy(branchId);
  }
  return toBranch(row, amenities, occupancy);
}

// POST /branches (Admin)
async function createBranch(data) {
  const branchId = await unitOfWork.withTransaction(async function (tx) {
    await checkDuplicates(tx, data, null);
    const amenityIds = await checkAmenitiesExist(tx, data.amenityIds || []);
    const newId = await branchRepository.insertBranch(tx, data);
    await branchRepository.replaceBranchAmenities(tx, newId, amenityIds);
    return newId;
  });
  return getBranch(branchId);
}

// PATCH /branches/{id} (Admin): any field of POST. Open and close time are checked with the stored values.
async function updateBranch(branchId, changes) {
  await unitOfWork.withTransaction(async function (tx) {
    const current = await branchRepository.findBranchById(tx, branchId);
    if (!current) {
      throw notFound('branch');
    }

    const openTime = changes.openTime ?? current.OpenTime;
    const closeTime = changes.closeTime ?? current.CloseTime;
    if (openTime >= closeTime) {
      const field = changes.closeTime ? 'closeTime' : 'openTime';
      throw validation([{ field: field, code: 'OUT_OF_RANGE', message: msg('Giờ mở cửa phải trước giờ đóng cửa (BRA-02).', 'Opening time must be before closing time (BRA-02).') }]);
    }

    await checkDuplicates(tx, changes, branchId);
    await branchRepository.updateBranch(tx, branchId, changes);

    if (changes.amenityIds) {
      const amenityIds = await checkAmenitiesExist(tx, changes.amenityIds);
      await branchRepository.replaceBranchAmenities(tx, branchId, amenityIds);
    }
  });
  return getBranch(branchId);
}

// PUT /branches/{id}/amenities (Admin). The list may be empty.
async function setBranchAmenities(branchId, amenityIds) {
  await unitOfWork.withTransaction(async function (tx) {
    const branch = await branchRepository.findBranchById(tx, branchId);
    if (!branch) {
      throw notFound('branch');
    }
    const ids = await checkAmenitiesExist(tx, amenityIds);
    await branchRepository.replaceBranchAmenities(tx, branchId, ids);
  });
  const links = await branchRepository.listBranchAmenities(null, [branchId]);
  return links.map(toAmenity);
}

// ---------- Amenities ----------

// GET /amenities (public)
async function listAmenities() {
  const rows = await branchRepository.listAmenities(null);
  return rows.map(toAmenity);
}

// POST /amenities (Admin). An amenity may exist without any branch (BRA-04).
async function createAmenity(data) {
  const sameName = await branchRepository.findAmenityByName(null, data.amenityName);
  if (sameName) {
    throw amenityNameUsed();
  }
  const amenityId = await branchRepository.insertAmenity(null, data);
  const row = await branchRepository.findAmenityById(null, amenityId);
  return toAmenity(row);
}

// PATCH /amenities/{id} (Admin)
async function updateAmenity(amenityId, changes) {
  const current = await branchRepository.findAmenityById(null, amenityId);
  if (!current) {
    throw notFound('amenity');
  }
  if (changes.amenityName !== undefined) {
    const sameName = await branchRepository.findAmenityByName(null, changes.amenityName, amenityId);
    if (sameName) {
      throw amenityNameUsed();
    }
  }
  await branchRepository.updateAmenity(null, amenityId, changes);
  const row = await branchRepository.findAmenityById(null, amenityId);
  return toAmenity(row);
}

module.exports = {
  listBranches,
  getBranch,
  createBranch,
  updateBranch,
  setBranchAmenities,
  listAmenities,
  createAmenity,
  updateAmenity,
};
