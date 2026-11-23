'use strict';
// Lock / unlock an account (UC 2.5 alt. flow 4, UC 2.25 alt. flow 4, ACC-08, EMP-04). No database needed:
// the identity repository is replaced by an in-memory list of accounts.
const { assert, rejectsWith, useFakes, restoreFakes } = require('./helpers');
const { describe, it, beforeEach } = require('node:test');
const identityService = require('../src/modules/identity/identity.service');
const identityRepository = require('../src/modules/identity/identity.repository');

// Rows as identity.repository returns them (database values: 'Active', 'Working', ...).
function createAccounts() {
  return new Map([
    [1, { AccountID: 1, MemberID: 1, EmployeeID: null, AccountStatus: 'Active', EmployeeStatus: null }],
    [2, { AccountID: 2, MemberID: null, EmployeeID: 2, AccountStatus: 'Active', EmployeeStatus: 'Working' }],
    [3, { AccountID: 3, MemberID: null, EmployeeID: 3, AccountStatus: 'Disabled', EmployeeStatus: 'Left' }],
  ]);
}

describe('Lock and unlock an account (UC 2.5, UC 2.25)', () => {
  let accounts;

  beforeEach(() => {
    accounts = createAccounts();
    restoreFakes();
    useFakes(identityRepository, {
      findAccountById: async (id) => accounts.get(id) || null,
      updateAccountStatus: async (id, status) => {
        accounts.get(id).AccountStatus = status;
        return true;
      },
    });
  });

  it('TC-ACC-01 the Admin locks a member account; the member can no longer use the API', async () => {
    const result = await identityService.setAccountStatus(1, 'DISABLED');
    assert.deepEqual(result, { accountId: 1, status: 'DISABLED' });
    assert.equal(accounts.get(1).AccountStatus, 'Disabled'); // the database value
    assert.equal(identityService.isUsable(accounts.get(1)), false); // authenticate answers 401 SESSION_REVOKED
  });

  it('TC-ACC-02 a locked account of a working employee can be unlocked', async () => {
    await identityService.setAccountStatus(2, 'DISABLED');
    const result = await identityService.setAccountStatus(2, 'ACTIVE');
    assert.equal(result.status, 'ACTIVE');
    assert.equal(identityService.isUsable(accounts.get(2)), true);
  });

  it('TC-ACC-03 the account of an employee who has left cannot be unlocked (409, EMP-04)', async () => {
    await rejectsWith(identityService.setAccountStatus(3, 'ACTIVE'), 409, 'ACCOUNT_PERMANENTLY_DISABLED');
    assert.equal(accounts.get(3).AccountStatus, 'Disabled');
  });

  it('TC-ACC-04 an unknown account is 404', async () => {
    await rejectsWith(identityService.setAccountStatus(99, 'DISABLED'), 404, 'NOT_FOUND');
  });
});
