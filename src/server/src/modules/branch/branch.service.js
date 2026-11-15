'use strict';
const { AppError, msg, notFound, validation } = require('../../shared/errors');

/**
 * BranchService (SAD 4.13, UC 2.6, UC 2.23): branches and the shared amenity list.
 *  - Branch name, address and phone number are unique (BRA-01): checked first for a precise 409, the
 *    UNIQUE constraints of BRANCH are the safety net.
 *  - OpenTime < CloseTime and MaxCapacity > 0 (BRA-02): 422, also enforced by CHECK constraints.
 *  - The manager is not stored: the employee with role BranchManager assigned to the branch (BRA-03).
 *  - An amenity may exist without any branch (BRA-04). Branches are never deleted (BRA-05).
 *  - The live crowd level comes from the Membership & Check-in service (UC 2.22).
 *
 * Built by createBranchService(deps) so the tests can pass in-memory repositories.
 */
function createBranchService(deps = {}) {
  const repo = deps.repo || require('./branch.repository');
  const withTransaction = deps.withTransaction || require('../../db/unitOfWork').withTransaction;
  const occupancy = deps.occupancy || require('../membership/check-in.service');

  const duplicateValue = (fields) =>
    new AppError(
      409,
      'DUPLICATE_VALUE',
      msg('Giá trị đã được chi nhánh khác sử dụng.', 'The value is already used by another branch.'),
      fields.map((field) => ({ field, code: 'DUPLICATE_VALUE' })),
    );

  const toAmenityDto = (a) => ({ amenityId: a.AmenityID, amenityName: a.AmenityName, description: a.Description });

  function toBranchDto(row, amenities, occ) {
    return {
      branchId: row.BranchID,
      branchName: row.BranchName,
      phoneNumber: row.PhoneNumber,
      address: row.Address,
      openTime: row.OpenTime,
      closeTime: row.CloseTime,
      maxCapacity: row.MaxCapacity,
      amenities: amenities.map(toAmenityDto),
      manager: row.ManagerID ? { employeeId: row.ManagerID, fullName: row.ManagerName } : null,
      managerName: row.ManagerName || null,
      occupancy: occ || null,
    };
  }

  async function listBranches() {
    const [rows, links, occ] = await Promise.all([
      repo.listBranches(null),
      repo.listBranchAmenities(null),
      occupancy.listLiveOccupancy(),
    ]);
    const occById = new Map(occ.map((o) => [o.branchId, o]));
    return rows.map((row) =>
      toBranchDto(
        row,
        links.filter((l) => l.BranchID === row.BranchID),
        occById.get(row.BranchID),
      ),
    );
  }

  async function getBranch(branchId, ex = null) {
    const row = await repo.findBranchById(ex, branchId);
    if (!row) throw notFound('branch');
    const [links, occ] = await Promise.all([
      repo.listBranchAmenities(ex, [branchId]),
      ex ? null : occupancy.getLiveOccupancy(branchId),
    ]);
    return toBranchDto(row, links, occ);
  }

  async function checkDuplicates(ex, data, excludeId) {
    const dup = await repo.findBranchDuplicates(ex, data, excludeId);
    const fields = [];
    if (dup.name) fields.push('branchName');
    if (dup.phone) fields.push('phoneNumber');
    if (dup.address) fields.push('address');
    if (fields.length) throw duplicateValue(fields);
  }

  async function checkAmenitiesExist(ex, amenityIds) {
    const unique = [...new Set(amenityIds)];
    const existing = new Set(await repo.findExistingAmenityIds(ex, unique));
    const missing = unique.filter((id) => !existing.has(id));
    if (missing.length) {
      throw validation([
        { field: 'amenityIds', code: 'INVALID_VALUE', message: `Unknown amenity: ${missing.join(', ')}` },
      ]);
    }
    return unique;
  }

  /** POST /branches (Admin). */
  async function createBranch(data) {
    const branchId = await withTransaction(async (tx) => {
      await checkDuplicates(tx, data, null);
      const amenityIds = await checkAmenitiesExist(tx, data.amenityIds || []);
      const id = await repo.insertBranch(tx, data);
      await repo.replaceBranchAmenities(tx, id, amenityIds);
      return id;
    });
    return getBranch(branchId);
  }

  /** PATCH /branches/{id} (Admin): any field of POST; open/close are checked against the stored values. */
  async function updateBranch(branchId, patch) {
    await withTransaction(async (tx) => {
      const current = await repo.findBranchById(tx, branchId);
      if (!current) throw notFound('branch');

      const openTime = patch.openTime ?? current.OpenTime;
      const closeTime = patch.closeTime ?? current.CloseTime;
      if (openTime >= closeTime) {
        throw validation([
          {
            field: patch.closeTime ? 'closeTime' : 'openTime',
            code: 'OUT_OF_RANGE',
            message: 'Opening time must be before closing time (BRA-02).',
          },
        ]);
      }
      await checkDuplicates(tx, patch, branchId);
      await repo.updateBranch(tx, branchId, patch);
      if (patch.amenityIds) {
        const amenityIds = await checkAmenitiesExist(tx, patch.amenityIds);
        await repo.replaceBranchAmenities(tx, branchId, amenityIds);
      }
    });
    return getBranch(branchId);
  }

  /** PUT /branches/{id}/amenities (Admin): the list may be empty. */
  async function setBranchAmenities(branchId, amenityIds) {
    await withTransaction(async (tx) => {
      if (!(await repo.findBranchById(tx, branchId))) throw notFound('branch');
      const ids = await checkAmenitiesExist(tx, amenityIds);
      await repo.replaceBranchAmenities(tx, branchId, ids);
    });
    const links = await repo.listBranchAmenities(null, [branchId]);
    return links.map(toAmenityDto);
  }

  async function listAmenities() {
    return (await repo.listAmenities(null)).map(toAmenityDto);
  }

  const amenityNameUsed = () =>
    new AppError(409, 'DUPLICATE_VALUE', msg('Tên tiện ích đã tồn tại.', 'The amenity name is already used.'), [
      { field: 'amenityName', code: 'DUPLICATE_VALUE' },
    ]);

  /** POST /amenities (Admin): an amenity may exist without any branch (BRA-04). */
  async function createAmenity(data) {
    if (await repo.findAmenityByName(null, data.amenityName)) throw amenityNameUsed();
    const id = await repo.insertAmenity(null, data);
    return toAmenityDto(await repo.findAmenityById(null, id));
  }

  /** PATCH /amenities/{id} (Admin). */
  async function updateAmenity(amenityId, patch) {
    if (!(await repo.findAmenityById(null, amenityId))) throw notFound('amenity');
    if (patch.amenityName !== undefined && (await repo.findAmenityByName(null, patch.amenityName, amenityId))) {
      throw amenityNameUsed();
    }
    await repo.updateAmenity(null, amenityId, patch);
    return toAmenityDto(await repo.findAmenityById(null, amenityId));
  }

  return {
    listBranches,
    getBranch,
    createBranch,
    updateBranch,
    setBranchAmenities,
    listAmenities,
    createAmenity,
    updateAmenity,
  };
}

// The app uses the default instance (real repository); tests call createBranchService({ repo, ... }).
module.exports = { createBranchService, ...createBranchService() };
