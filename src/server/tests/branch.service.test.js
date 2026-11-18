'use strict';
const { assert, fakeTransaction, rejectsWith, useFakes, restoreFakes } = require('./helpers');
const { describe, it, beforeEach } = require('node:test');
const branchService = require('../src/modules/branch/branch.service');
const branchRepository = require('../src/modules/branch/branch.repository');
const checkInService = require('../src/modules/membership/check-in.service');
const unitOfWork = require('../src/db/unitOfWork');

/** Gives the real branch service the in-memory repository, occupancy and transaction of a test. */
function createBranchService({ repo, occupancy, withTransaction }) {
  restoreFakes();
  useFakes(branchRepository, repo);
  useFakes(checkInService, occupancy);
  useFakes(unitOfWork, { withTransaction });
  return branchService;
}

/** In-memory BRANCH, AMENITY and BRANCH_AMENITY. */
function createFakeRepo() {
  const db = {
    branches: [
      {
        BranchID: 1,
        BranchName: 'FITLife District 1',
        PhoneNumber: '028 3822 1001',
        Address: '12 Le Loi',
        OpenTime: '06:00',
        CloseTime: '22:00',
        MaxCapacity: 300,
        ManagerID: 1,
        ManagerName: 'Michael Turner',
      },
    ],
    amenities: [
      { AmenityID: 1, AmenityName: 'Gym Room', Description: null },
      { AmenityID: 2, AmenityName: 'Sauna', Description: null },
      { AmenityID: 5, AmenityName: 'Boxing Ring', Description: null },
    ],
    links: [{ BranchID: 1, AmenityID: 1 }],
  };
  const same = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase();
  const amenity = (id) => db.amenities.find((a) => a.AmenityID === id);
  const repo = {
    async listBranches() {
      return db.branches;
    },
    async findBranchById(_ex, id) {
      return db.branches.find((b) => b.BranchID === id) || null;
    },
    async findBranchDuplicates(_ex, d, excludeId) {
      const others = db.branches.filter((b) => b.BranchID !== excludeId);
      return {
        name: others.some((b) => same(b.BranchName, d.branchName)),
        phone: others.some((b) => same(b.PhoneNumber, d.phoneNumber)),
        address: others.some((b) => same(b.Address, d.address)),
      };
    },
    async insertBranch(_ex, b) {
      const id = db.branches.length + 1;
      db.branches.push({
        BranchID: id,
        BranchName: b.branchName,
        PhoneNumber: b.phoneNumber,
        Address: b.address,
        OpenTime: b.openTime,
        CloseTime: b.closeTime,
        MaxCapacity: b.maxCapacity,
        ManagerID: null,
        ManagerName: null,
      });
      return id;
    },
    async updateBranch(_ex, id, b) {
      const row = db.branches.find((x) => x.BranchID === id);
      const map = {
        branchName: 'BranchName',
        phoneNumber: 'PhoneNumber',
        address: 'Address',
        openTime: 'OpenTime',
        closeTime: 'CloseTime',
        maxCapacity: 'MaxCapacity',
      };
      for (const [k, col] of Object.entries(map)) if (b[k] !== undefined) row[col] = b[k];
      return 1;
    },
    async listBranchAmenities(_ex, ids) {
      return db.links
        .filter((l) => !ids || ids.includes(l.BranchID))
        .map((l) => ({ BranchID: l.BranchID, ...amenity(l.AmenityID) }));
    },
    async replaceBranchAmenities(_ex, id, ids) {
      db.links = db.links.filter((l) => l.BranchID !== id).concat(ids.map((a) => ({ BranchID: id, AmenityID: a })));
    },
    async findExistingAmenityIds(_ex, ids) {
      return ids.filter((id) => amenity(id));
    },
    async listAmenities() {
      return db.amenities;
    },
    async findAmenityById(_ex, id) {
      return amenity(id) || null;
    },
    async findAmenityByName(_ex, name, excludeId) {
      return db.amenities.find((a) => same(a.AmenityName, name) && a.AmenityID !== excludeId) || null;
    },
    async insertAmenity(_ex, a) {
      const id = 10 + db.amenities.length;
      db.amenities.push({ AmenityID: id, AmenityName: a.amenityName, Description: a.description ?? null });
      return id;
    },
    async updateAmenity(_ex, id, a) {
      if (a.amenityName !== undefined) amenity(id).AmenityName = a.amenityName;
      return 1;
    },
  };
  const occupancy = {
    async getLiveOccupancy(branchId) {
      return { branchId, currentCount: 43, maxCapacity: 300, occupancyRate: 14.3, isFull: false, crowdLevel: 'LOW' };
    },
    async listLiveOccupancy() {
      return db.branches.map((b) => ({ branchId: b.BranchID, currentCount: 0, maxCapacity: b.MaxCapacity }));
    },
  };
  return { db, repo, occupancy };
}

const NEW_BRANCH = {
  branchName: 'FITLife Thao Dien',
  phoneNumber: '028 3744 5566',
  address: '20 Thao Dien, Thu Duc',
  openTime: '05:30',
  closeTime: '22:00',
  maxCapacity: 80,
  amenityIds: [1, 2],
};

describe('Branch & amenity service (UC 2.6, UC 2.23)', () => {
  let fake;
  let service;

  beforeEach(() => {
    fake = createFakeRepo();
    service = createBranchService({ repo: fake.repo, occupancy: fake.occupancy, withTransaction: fakeTransaction });
  });

  it('TC-BRA-01 public list shows amenities, manager and crowd level', async () => {
    const [b] = await service.listBranches();
    assert.equal(b.branchName, 'FITLife District 1');
    assert.deepEqual(
      b.amenities.map((a) => a.amenityName),
      ['Gym Room'],
    );
    assert.equal(b.managerName, 'Michael Turner');
    assert.equal(b.occupancy.maxCapacity, 300);
    const detail = await service.getBranch(1);
    assert.equal(detail.occupancy.currentCount, 43);
    await rejectsWith(service.getBranch(99), 404, 'NOT_FOUND');
  });

  it('TC-BRA-02 the Admin creates a branch with amenities; no manager until one is assigned (BRA-03)', async () => {
    const b = await service.createBranch(NEW_BRANCH);
    assert.equal(b.branchId, 2);
    assert.deepEqual(b.amenities.map((a) => a.amenityId).sort(), [1, 2]);
    assert.equal(b.manager, null);
  });

  it('TC-BRA-03 name, phone or address used by another branch is 409 DUPLICATE_VALUE (BRA-01)', async () => {
    await rejectsWith(
      service.createBranch({ ...NEW_BRANCH, branchName: 'fitlife district 1' }),
      409,
      'DUPLICATE_VALUE',
    );
    await rejectsWith(service.createBranch({ ...NEW_BRANCH, phoneNumber: '028 3822 1001' }), 409, 'DUPLICATE_VALUE');
    await assert.rejects(service.createBranch({ ...NEW_BRANCH, address: '12 Le Loi' }), (err) => {
      assert.deepEqual(err.details, [{ field: 'address', code: 'DUPLICATE_VALUE' }]);
      return true;
    });
  });

  it('TC-BRA-04 an unknown amenity is 422', async () => {
    await rejectsWith(service.createBranch({ ...NEW_BRANCH, amenityIds: [1, 77] }), 422, 'VALIDATION_ERROR');
  });

  it('TC-BRA-05 PATCH checks opening < closing against the stored values (BRA-02)', async () => {
    await rejectsWith(service.updateBranch(1, { openTime: '22:30' }), 422, 'VALIDATION_ERROR');
    await rejectsWith(service.updateBranch(1, { closeTime: '06:00' }), 422, 'VALIDATION_ERROR');
    const b = await service.updateBranch(1, { closeTime: '23:00', maxCapacity: 320 });
    assert.deepEqual([b.closeTime, b.maxCapacity], ['23:00', 320]);
  });

  it('TC-BRA-06 a branch may keep its own name when updated', async () => {
    const b = await service.updateBranch(1, { branchName: 'FITLife District 1' });
    assert.equal(b.branchName, 'FITLife District 1');
  });

  it('TC-BRA-07 replace the amenities of a branch, also with an empty list', async () => {
    assert.equal((await service.setBranchAmenities(1, [2, 5])).length, 2);
    assert.equal((await service.setBranchAmenities(1, [])).length, 0);
    await rejectsWith(service.setBranchAmenities(99, []), 404, 'NOT_FOUND');
  });

  it('TC-BRA-08 an amenity may exist without any branch; names are unique (BRA-04)', async () => {
    const a = await service.createAmenity({ amenityName: 'Parking', description: 'Motorbike parking' });
    assert.equal(a.amenityName, 'Parking');
    assert.equal(
      fake.db.links.some((l) => l.AmenityID === a.amenityId),
      false,
    );
    await rejectsWith(service.createAmenity({ amenityName: 'sauna' }), 409, 'DUPLICATE_VALUE');
    await rejectsWith(service.updateAmenity(1, { amenityName: 'Sauna' }), 409, 'DUPLICATE_VALUE');
    assert.equal((await service.updateAmenity(1, { amenityName: 'Gym Floor' })).amenityName, 'Gym Floor');
  });
});
