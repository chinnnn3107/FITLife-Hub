'use strict';
// Who may read a purchased package (UC 2.8).
// A Branch Manager sees only the packages sold at their branch (the invoice was issued there).
// No database is needed: the repository is replaced by two fake functions (see beforeEach).
const { assert, rejectsWith, useFakes, restoreFakes } = require('./helpers');
const { describe, it, beforeEach } = require('node:test');
const membershipService = require('../src/modules/membership/membership.service');
const membershipRepository = require('../src/modules/membership/membership.repository');

// ---- Test data ----
// Package 1 was sold at branch 1, package 2 was sold at branch 2. Both belong to member 1.
const package1 = { purchasedPackageId: 1, member: { memberId: 1 }, soldAtBranchId: 1 };
const package2 = { purchasedPackageId: 2, member: { memberId: 1 }, soldAtBranchId: 2 };
const allPackages = [package1, package2];

// The users who call the service.
const managerOfBranch2 = { role: 'BRANCH_MANAGER', personId: 9, branchId: 2 };
const receptionist = { role: 'RECEPTIONIST', branchId: 2 };
const admin = { role: 'ADMIN', branchId: null };

// The paging value that the list function needs.
const firstPage = { page: 1, pageSize: 20 };

describe('Purchased packages: branch scope of the Branch Manager', () => {
  // The filters that the service sent to the repository in the last list call.
  let filtersSentToRepository;

  // Fake for membershipRepository.findById: look for a package by id.
  async function fakeFindById(executor, id) {
    for (const pkg of allPackages) {
      if (pkg.purchasedPackageId === id) {
        return pkg;
      }
    }
    return null;
  }

  // Fake for membershipRepository.list: remember the filters, then apply the branch filter.
  async function fakeList(executor, filters) {
    filtersSentToRepository = filters;

    const items = [];
    for (const pkg of allPackages) {
      const noBranchFilter = !filters.soldAtBranchId;
      const sameBranch = pkg.soldAtBranchId === filters.soldAtBranchId;
      if (noBranchFilter || sameBranch) {
        items.push(pkg);
      }
    }
    return { items: items, totalItems: items.length };
  }

  // Runs before every test, so each test starts clean.
  beforeEach(() => {
    filtersSentToRepository = null;
    restoreFakes();
    useFakes(membershipRepository, { findById: fakeFindById, list: fakeList });
  });

  // ---- get one package ----

  it('TC-PP-01 a Branch Manager reads a package sold at their branch', async () => {
    const pkg = await membershipService.get(2, managerOfBranch2);

    assert.equal(pkg.purchasedPackageId, 2);
  });

  it('TC-PP-02 a package sold at another branch is 404 for the Branch Manager', async () => {
    const promise = membershipService.get(1, managerOfBranch2);

    await rejectsWith(promise, 404, 'NOT_FOUND');
  });

  it('TC-PP-04a the Receptionist reads a package sold at any branch', async () => {
    const pkg = await membershipService.get(1, receptionist);

    assert.equal(pkg.purchasedPackageId, 1);
  });

  it('TC-PP-04b the Admin reads a package sold at any branch', async () => {
    const pkg = await membershipService.get(1, admin);

    assert.equal(pkg.purchasedPackageId, 1);
  });

  // ---- list the packages of a member ----

  it('TC-PP-03 the list of a Branch Manager keeps only the packages sold at their branch', async () => {
    const result = await membershipService.listForMember(1, firstPage, managerOfBranch2);

    // The service must ask the repository to filter by the branch of the manager.
    assert.equal(filtersSentToRepository.soldAtBranchId, 2);
    // Only package 2 is returned.
    assert.equal(result.data.length, 1);
    assert.equal(result.data[0].purchasedPackageId, 2);
  });

  it('TC-PP-04c the list of the Receptionist has no branch filter', async () => {
    const result = await membershipService.listForMember(1, firstPage, receptionist);

    assert.equal(filtersSentToRepository.soldAtBranchId, undefined);
    assert.equal(result.data.length, 2);
  });

  it('TC-PP-04d the list of the Admin has no branch filter', async () => {
    const result = await membershipService.listForMember(1, firstPage, admin);

    assert.equal(filtersSentToRepository.soldAtBranchId, undefined);
    assert.equal(result.data.length, 2);
  });
});
