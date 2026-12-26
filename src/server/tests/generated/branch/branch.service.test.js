'use strict';
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');
const { describe, it, afterEach } = require('node:test');

// The service keeps the module objects (not destructured functions), so the fakes can be installed per test.
const unitOfWork = require('../../../src/db/unitOfWork');
const branchRepository = require('../../../src/modules/branch/branch.repository');
const checkInService = require('../../../src/modules/membership/check-in.service');
const branchService = require('../../../src/modules/branch/branch.service');

const TX = { fake: 'tx' };

function branchRow(over) {
  return Object.assign(
    {
      BranchID: 3,
      BranchName: 'FITLife Quan 1',
      PhoneNumber: '02838000001',
      Address: '1 Le Loi, Quan 1',
      OpenTime: '06:00',
      CloseTime: '22:00',
      MaxCapacity: 120,
      ManagerID: 9,
      ManagerName: 'Tran Thi B',
    },
    over,
  );
}

function amenityRow(over) {
  return Object.assign({ AmenityID: 1, AmenityName: 'Sauna', Description: 'Dry sauna' }, over);
}

function defaultRepo() {
  return {
    listBranches: async () => [],
    findBranchById: async () => branchRow(),
    findBranchDuplicates: async () => ({ name: false, phone: false, address: false }),
    insertBranch: async () => 3,
    updateBranch: async () => undefined,
    listBranchAmenities: async () => [],
    replaceBranchAmenities: async () => undefined,
    listAmenities: async () => [],
    findAmenityById: async () => amenityRow(),
    findAmenityByName: async () => null,
    findExistingAmenityIds: async (tx, ids) => ids,
    insertAmenity: async () => 1,
    updateAmenity: async () => undefined,
  };
}

// Installs fakes for every dependency; repo and checkIn override the defaults of one test.
function setup(repo, checkIn) {
  useFakes(unitOfWork, { withTransaction: fakeTransaction });
  useFakes(branchRepository, Object.assign(defaultRepo(), repo || {}));
  useFakes(
    checkInService,
    Object.assign(
      {
        listLiveOccupancy: async () => [],
        getLiveOccupancy: async () => null,
      },
      checkIn || {},
    ),
  );
}

function calls(fn) {
  return fn.mock.calls.map((c) => c.arguments);
}

async function rejectsWithDetails(promise, status, code, details) {
  await assert.rejects(promise, (err) => {
    assert.equal(err.name, 'AppError');
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    assert.deepEqual(
      err.details.map((d) => {
        const copy = Object.assign({}, d);
        delete copy.message;
        return copy;
      }),
      details,
    );
    return true;
  });
}

afterEach(() => {
  restoreFakes();
});

describe('branchService.listBranches', () => {
  it('UC 2.6: reads branches and amenity links outside a transaction', async () => {
    setup();
    await branchService.listBranches();
    assert.deepEqual(calls(branchRepository.listBranches), [[null]]);
    assert.deepEqual(calls(branchRepository.listBranchAmenities), [[null]]);
    assert.equal(checkInService.listLiveOccupancy.mock.callCount(), 1);
  });

  it('UC 2.6: returns an empty list when there is no branch', async () => {
    setup();
    assert.deepEqual(await branchService.listBranches(), []);
  });
});

describe('branchService.getBranch', () => {
  it('UC 2.6: does not read the live occupancy inside a transaction', async () => {
    setup();
    const result = await branchService.getBranch(3, TX);
    assert.equal(result.occupancy, null);
    assert.deepEqual(calls(branchRepository.findBranchById), [[TX, 3]]);
    assert.deepEqual(calls(branchRepository.listBranchAmenities), [[TX, [3]]]);
    assert.equal(checkInService.getLiveOccupancy.mock.callCount(), 0);
  });

  it('UC 2.6: has no manager when no BranchManager is assigned (BRA-03)', async () => {
    setup({ findBranchById: async () => branchRow({ ManagerID: null, ManagerName: null }) });
    const result = await branchService.getBranch(3);
    assert.equal(result.manager, null);
    assert.equal(result.managerName, null);
  });

});

describe('branchService.createBranch', () => {
  const data = {
    branchName: 'FITLife Quan 7',
    phoneNumber: '02838000007',
    address: '7 Nguyen Thi Thap, Quan 7',
    openTime: '06:00',
    closeTime: '22:00',
    maxCapacity: 80,
    amenityIds: [1, 2, 1],
  };

  it('UC 2.23: inserts the branch with its amenities without repeats and returns it', async () => {
    setup({
      insertBranch: async () => 7,
      findBranchById: async (tx, id) => branchRow({ BranchID: id, BranchName: 'FITLife Quan 7' }),
    });

    const result = await branchService.createBranch(data);

    assert.deepEqual(calls(branchRepository.findBranchDuplicates), [[TX, data, null]]);
    assert.deepEqual(calls(branchRepository.findExistingAmenityIds), [[TX, [1, 2]]]);
    assert.deepEqual(calls(branchRepository.insertBranch), [[TX, data]]);
    assert.deepEqual(calls(branchRepository.replaceBranchAmenities), [[TX, 7, [1, 2]]]);
    // The new branch is read again after the commit, outside the transaction.
    assert.deepEqual(calls(branchRepository.findBranchById), [[null, 7]]);
    assert.deepEqual(calls(checkInService.getLiveOccupancy), [[7]]);
    assert.equal(result.branchId, 7);
    assert.equal(result.branchName, 'FITLife Quan 7');
  });

  it('UC 2.23: creates a branch without amenities when amenityIds is missing', async () => {
    setup({ insertBranch: async () => 8 });
    const noAmenities = Object.assign({}, data);
    delete noAmenities.amenityIds;

    await branchService.createBranch(noAmenities);

    assert.deepEqual(calls(branchRepository.findExistingAmenityIds), [[TX, []]]);
    assert.deepEqual(calls(branchRepository.replaceBranchAmenities), [[TX, 8, []]]);
  });

  it('UC 2.23: lists every duplicated field in one 409 error', async () => {
    setup({ findBranchDuplicates: async () => ({ name: true, phone: true, address: true }) });
    await rejectsWithDetails(branchService.createBranch(data), 409, 'DUPLICATE_VALUE', [
      { field: 'branchName', code: 'DUPLICATE_VALUE' },
      { field: 'phoneNumber', code: 'DUPLICATE_VALUE' },
      { field: 'address', code: 'DUPLICATE_VALUE' },
    ]);
  });

  it('UC 2.23: passes on a unique index violation of the database as 409 DUPLICATE_VALUE', async () => {
    setup({
      insertBranch: async () => {
        throw dbError(2627);
      },
    });
    await rejectsWith(branchService.createBranch(data), 409, 'DUPLICATE_VALUE');
    assert.equal(branchRepository.replaceBranchAmenities.mock.callCount(), 0);
  });
});

describe('branchService.updateBranch', () => {
  it('UC 2.23: updates the branch and returns it read again outside the transaction', async () => {
    setup();
    const changes = { branchName: 'FITLife Quan 1 New', maxCapacity: 150 };

    const result = await branchService.updateBranch(3, changes);

    assert.deepEqual(calls(branchRepository.findBranchDuplicates), [[TX, changes, 3]]);
    assert.deepEqual(calls(branchRepository.updateBranch), [[TX, 3, changes]]);
    assert.deepEqual(calls(branchRepository.findBranchById), [[TX, 3], [null, 3]]);
    assert.equal(branchRepository.replaceBranchAmenities.mock.callCount(), 0);
    assert.equal(result.branchId, 3);
  });

  it('UC 2.23: rejects an unknown branch with 404 NOT_FOUND', async () => {
    setup({ findBranchById: async () => null });
    await rejectsWithDetails(branchService.updateBranch(99, { maxCapacity: 10 }), 404, 'NOT_FOUND', [{ resource: 'branch' }]);
    assert.equal(branchRepository.updateBranch.mock.callCount(), 0);
  });

  it('UC 2.23: rejects an opening time equal to the closing time with 422 (BRA-02)', async () => {
    setup();
    await rejectsWith(branchService.updateBranch(3, { openTime: '22:00' }), 422, 'VALIDATION_ERROR');
  });

  it('UC 2.23: accepts new opening and closing times checked against each other', async () => {
    setup();
    await branchService.updateBranch(3, { openTime: '23:00', closeTime: '23:30' });
    assert.equal(branchRepository.updateBranch.mock.callCount(), 1);
  });

  it('UC 2.23: rejects a value used by another branch with 409 DUPLICATE_VALUE (BRA-01)', async () => {
    setup({ findBranchDuplicates: async () => ({ name: false, phone: true, address: false }) });
    await rejectsWithDetails(branchService.updateBranch(3, { phoneNumber: '02838000002' }), 409, 'DUPLICATE_VALUE', [
      { field: 'phoneNumber', code: 'DUPLICATE_VALUE' },
    ]);
    assert.equal(branchRepository.updateBranch.mock.callCount(), 0);
  });

  it('UC 2.23: replaces the amenities without repeats when amenityIds is sent', async () => {
    setup();
    await branchService.updateBranch(3, { amenityIds: [4, 4, 5] });
    assert.deepEqual(calls(branchRepository.findExistingAmenityIds), [[TX, [4, 5]]]);
    assert.deepEqual(calls(branchRepository.replaceBranchAmenities), [[TX, 3, [4, 5]]]);
  });

  it('UC 2.23: removes every amenity when amenityIds is an empty list', async () => {
    setup();
    await branchService.updateBranch(3, { amenityIds: [] });
    assert.deepEqual(calls(branchRepository.replaceBranchAmenities), [[TX, 3, []]]);
  });

  it('UC 2.23: rejects an unknown amenity with 422 VALIDATION_ERROR', async () => {
    setup({ findExistingAmenityIds: async () => [] });
    await rejectsWithDetails(branchService.updateBranch(3, { amenityIds: [42] }), 422, 'VALIDATION_ERROR', [
      { field: 'amenityIds', code: 'INVALID_VALUE' },
    ]);
    assert.equal(branchRepository.replaceBranchAmenities.mock.callCount(), 0);
  });
});

describe('branchService.setBranchAmenities', () => {
  it('UC 2.23: replaces the amenities without repeats and returns the new list', async () => {
    setup({
      listBranchAmenities: async () => [
        Object.assign({ BranchID: 3 }, amenityRow()),
        Object.assign({ BranchID: 3 }, amenityRow({ AmenityID: 2, AmenityName: 'Pool', Description: null })),
      ],
    });

    const result = await branchService.setBranchAmenities(3, [1, 2, 2]);

    assert.deepEqual(calls(branchRepository.findBranchById), [[TX, 3]]);
    assert.deepEqual(calls(branchRepository.findExistingAmenityIds), [[TX, [1, 2]]]);
    assert.deepEqual(calls(branchRepository.replaceBranchAmenities), [[TX, 3, [1, 2]]]);
    assert.deepEqual(calls(branchRepository.listBranchAmenities), [[null, [3]]]);
    assert.deepEqual(result, [
      { amenityId: 1, amenityName: 'Sauna', description: 'Dry sauna' },
      { amenityId: 2, amenityName: 'Pool', description: null },
    ]);
  });

  it('UC 2.23: rejects an unknown amenity with 422 VALIDATION_ERROR', async () => {
    setup({ findExistingAmenityIds: async () => [1] });
    await rejectsWithDetails(branchService.setBranchAmenities(3, [1, 9]), 422, 'VALIDATION_ERROR', [
      { field: 'amenityIds', code: 'INVALID_VALUE' },
    ]);
    assert.equal(branchRepository.replaceBranchAmenities.mock.callCount(), 0);
  });

  it('UC 2.23: passes on a foreign key violation of the database as 409 BUSINESS_RULE_VIOLATION', async () => {
    setup({
      replaceBranchAmenities: async () => {
        throw dbError(547);
      },
    });
    await rejectsWith(branchService.setBranchAmenities(3, [1]), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('branchService.listAmenities', () => {
  it('UC 2.6, 2.23: maps every amenity, including those without a branch (BRA-04)', async () => {
    setup({ listAmenities: async () => [amenityRow(), amenityRow({ AmenityID: 2, AmenityName: 'Pool', Description: null })] });
    const result = await branchService.listAmenities();
    assert.deepEqual(calls(branchRepository.listAmenities), [[null]]);
    assert.deepEqual(result, [
      { amenityId: 1, amenityName: 'Sauna', description: 'Dry sauna' },
      { amenityId: 2, amenityName: 'Pool', description: null },
    ]);
  });
});

describe('branchService.createAmenity', () => {
  const data = { amenityName: 'Steam room', description: 'Wet steam' };

  it('UC 2.23: passes on a unique index violation of the database as 409 DUPLICATE_VALUE', async () => {
    setup({
      insertAmenity: async () => {
        throw dbError(2601);
      },
    });
    await rejectsWith(branchService.createAmenity(data), 409, 'DUPLICATE_VALUE');
  });
});

describe('branchService.updateAmenity', () => {
  it('UC 2.23: checks a new name against the other amenities and returns the updated amenity', async () => {
    let updated = false;
    setup({
      updateAmenity: async () => {
        updated = true;
      },
      findAmenityById: async () => (updated ? amenityRow({ AmenityName: 'Finnish sauna' }) : amenityRow()),
    });
    const changes = { amenityName: 'Finnish sauna' };

    const result = await branchService.updateAmenity(1, changes);

    assert.deepEqual(calls(branchRepository.findAmenityByName), [[null, 'Finnish sauna', 1]]);
    assert.deepEqual(calls(branchRepository.updateAmenity), [[null, 1, changes]]);
    assert.deepEqual(result, { amenityId: 1, amenityName: 'Finnish sauna', description: 'Dry sauna' });
  });

  it('UC 2.23: does not check the name when only the description changes', async () => {
    setup();
    await branchService.updateAmenity(1, { description: 'New text' });
    assert.equal(branchRepository.findAmenityByName.mock.callCount(), 0);
    assert.deepEqual(calls(branchRepository.updateAmenity), [[null, 1, { description: 'New text' }]]);
  });

  it('UC 2.23: rejects an unknown amenity with 404 NOT_FOUND', async () => {
    setup({ findAmenityById: async () => null });
    await rejectsWithDetails(branchService.updateAmenity(99, { description: 'x' }), 404, 'NOT_FOUND', [{ resource: 'amenity' }]);
    assert.equal(branchRepository.updateAmenity.mock.callCount(), 0);
  });

});
