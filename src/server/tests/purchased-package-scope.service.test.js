'use strict';
// Who may read a purchased package (UC 2.8). A Branch Manager sees only the packages sold at their branch,
// that is, whose invoice was issued there. No database needed: the repository is replaced by fakes.
const { assert, rejectsWith, useFakes, restoreFakes } = require('./helpers');
const { describe, it, beforeEach } = require('node:test');
const membershipService = require('../src/modules/membership/membership.service');
const membershipRepository = require('../src/modules/membership/membership.repository');

// Package 1 was sold at branch 1, package 2 at branch 2 (both belong to member 1).
const PACKAGES = [
  { purchasedPackageId: 1, member: { memberId: 1 }, soldAtBranchId: 1 },
  { purchasedPackageId: 2, member: { memberId: 1 }, soldAtBranchId: 2 },
];

const managerOfBranch2 = { role: 'BRANCH_MANAGER', personId: 9, branchId: 2 };

describe('Purchased packages: branch scope of the Branch Manager', () => {
  let listFilters;

  beforeEach(() => {
    listFilters = null;
    restoreFakes();
    useFakes(membershipRepository, {
      findById: async (_ex, id) => PACKAGES.find((p) => p.purchasedPackageId === id) || null,
      list: async (_ex, filters) => {
        listFilters = filters;
        const items = PACKAGES.filter((p) => !filters.soldAtBranchId || p.soldAtBranchId === filters.soldAtBranchId);
        return { items: items, totalItems: items.length };
      },
    });
  });

  it('TC-PP-01 a Branch Manager reads a package sold at their branch', async () => {
    const pkg = await membershipService.get(2, managerOfBranch2);
    assert.equal(pkg.purchasedPackageId, 2);
  });

  it('TC-PP-02 a package sold at another branch is 404 for the Branch Manager', async () => {
    await rejectsWith(membershipService.get(1, managerOfBranch2), 404, 'NOT_FOUND');
  });

  it('TC-PP-03 the list of a Branch Manager keeps only the packages sold at their branch', async () => {
    const result = await membershipService.listForMember(1, { page: 1, pageSize: 20 }, managerOfBranch2);
    assert.equal(listFilters.soldAtBranchId, 2);
    assert.deepEqual(result.data.map((p) => p.purchasedPackageId), [2]);
  });

  it('TC-PP-04 the Receptionist and the Admin see packages of every branch', async () => {
    for (const user of [{ role: 'RECEPTIONIST', branchId: 2 }, { role: 'ADMIN', branchId: null }]) {
      assert.equal((await membershipService.get(1, user)).purchasedPackageId, 1);
      const result = await membershipService.listForMember(1, { page: 1, pageSize: 20 }, user);
      assert.equal(listFilters.soldAtBranchId, undefined);
      assert.equal(result.data.length, 2);
    }
  });
});
