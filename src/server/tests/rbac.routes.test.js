'use strict';
// Role checks (RBAC) with a real login token, without a database:
//  - requireRole lets the Admin in wherever the Branch Manager is allowed (API Contract 3.2);
//  - the Branch Manager cannot read training plans (403);
//  - the Branch Manager sees only the packages sold at their branch.
// The account that authenticate reads and the purchased packages are replaced by fake functions.
const { assert, useFakes, restoreFakes } = require('./helpers');
const { describe, it, before, after, beforeEach } = require('node:test');
const app = require('../src/app');
const { requireRole } = require('../src/middleware/auth');
const tokenService = require('../src/modules/identity/tokenService');
const identityRepository = require('../src/modules/identity/identity.repository');
const membershipRepository = require('../src/modules/membership/membership.repository');

// ---- Test data ----
// Accounts as identity.repository returns them (database values).
const managerRow = {
  AccountID: 9, Role: 'BranchManager', MemberID: null, EmployeeID: 9, FullName: 'Manager of branch 2',
  AccountStatus: 'Active', EmployeeStatus: 'Working', BranchID: 2, BranchName: 'Branch 2', PasswordHash: 'hash-9',
};
const adminRow = {
  AccountID: 6, Role: 'Admin', MemberID: null, EmployeeID: 6, FullName: 'Admin',
  AccountStatus: 'Active', EmployeeStatus: 'Working', BranchID: null, BranchName: null, PasswordHash: 'hash-6',
};

// Login tokens of the two accounts.
const managerToken = tokenService.signAccessToken({
  accountId: 9, role: 'BRANCH_MANAGER', personId: 9, branchId: 2, passwordHash: 'hash-9',
}).accessToken;
const adminToken = tokenService.signAccessToken({
  accountId: 6, role: 'ADMIN', personId: 6, branchId: null, passwordHash: 'hash-6',
}).accessToken;

// Packages of member 1: package 1 was sold at branch 1, package 2 at branch 2. Both are PT packages.
const package1 = { purchasedPackageId: 1, member: { memberId: 1 }, soldAtBranchId: 1, package: { packageType: 'PT' } };
const package2 = { purchasedPackageId: 2, member: { memberId: 1 }, soldAtBranchId: 2, package: { packageType: 'PT' } };
const allPackages = [package1, package2];

// Fake for identityRepository.findAccountById (used by authenticate on every request).
async function fakeFindAccountById(id) {
  if (id === 9) return managerRow;
  if (id === 6) return adminRow;
  return null;
}

// Fake for membershipRepository.findById: look for a package by id.
async function fakeFindById(executor, id) {
  for (const pkg of allPackages) {
    if (pkg.purchasedPackageId === id) {
      return pkg;
    }
  }
  return null;
}

// Fake for membershipRepository.list: apply the branch filter.
async function fakeList(executor, filters) {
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

// Runs a requireRole middleware for a user with this role. Returns the error given to next(), or null.
function runMiddleware(middleware, role) {
  let error = null;
  const req = { user: { role: role } };
  function next(err) {
    if (err) error = err;
  }
  middleware(req, null, next);
  return error;
}

describe('RBAC with a login token (no database needed)', () => {
  let server;
  let base;

  // GET request with a token. Returns the HTTP status and the JSON body.
  async function get(path, token) {
    const res = await fetch(base + path, { headers: { Authorization: 'Bearer ' + token } });
    const body = await res.json();
    return { status: res.status, body: body };
  }

  before(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  });

  after(() => server.close());

  // Runs before every test, so each test starts clean.
  beforeEach(() => {
    restoreFakes();
    useFakes(identityRepository, { findAccountById: fakeFindAccountById });
    useFakes(membershipRepository, { findById: fakeFindById, list: fakeList });
  });

  // ---- requireRole ----

  it('TC-RBAC-01a a route that lists BRANCH_MANAGER also lets the Admin in', () => {
    const error = runMiddleware(requireRole('BRANCH_MANAGER'), 'ADMIN');

    assert.equal(error, null);
  });

  it('TC-RBAC-01b a route that lists BRANCH_MANAGER refuses the Receptionist (403)', () => {
    const error = runMiddleware(requireRole('BRANCH_MANAGER'), 'RECEPTIONIST');

    assert.equal(error.status, 403);
  });

  it('TC-RBAC-01c the Admin gets only the rights of the Branch Manager, not of other roles (403)', () => {
    const error = runMiddleware(requireRole('RECEPTIONIST'), 'ADMIN');

    assert.equal(error.status, 403);
  });

  // ---- training plan ----

  it('TC-RBAC-02a the Branch Manager cannot read a training plan (403)', async () => {
    // Package 2 was even sold at the manager's branch.
    const result = await get('/purchased-packages/2/training-plan', managerToken);

    assert.equal(result.status, 403);
  });

  it('TC-RBAC-02b the Branch Manager cannot download a training plan file (403)', async () => {
    const result = await get('/purchased-packages/2/training-plan/file', managerToken);

    assert.equal(result.status, 403);
  });

  // ---- purchased packages ----

  it('TC-RBAC-03a the list of the Branch Manager has only the packages sold at their branch', async () => {
    const result = await get('/members/1/purchased-packages', managerToken);

    assert.equal(result.status, 200);
    assert.equal(result.body.data.length, 1);
    assert.equal(result.body.data[0].purchasedPackageId, 2);
  });

  it('TC-RBAC-03b the Branch Manager gets 404 for a package sold at another branch', async () => {
    const result = await get('/purchased-packages/1', managerToken);

    assert.equal(result.status, 404);
  });

  it('TC-RBAC-03c the Branch Manager reads a package sold at their branch', async () => {
    const result = await get('/purchased-packages/2', managerToken);

    assert.equal(result.status, 200);
  });

  it('TC-RBAC-04 the list of the Admin has the packages of every branch', async () => {
    const result = await get('/members/1/purchased-packages', adminToken);

    assert.equal(result.status, 200);
    assert.equal(result.body.data.length, 2);
  });
});
