'use strict';
// Lock / unlock an account (UC 2.5 alt. flow 4, UC 2.25 alt. flow 4, ACC-08, EMP-04).
// No database is needed: the repository is replaced by two fake functions (see beforeEach).
const { assert, rejectsWith, useFakes, restoreFakes, fakeTransaction } = require('./helpers');
const { describe, it, beforeEach } = require('node:test');
const identityService = require('../src/modules/identity/identity.service');
const identityRepository = require('../src/modules/identity/identity.repository');
const unitOfWork = require('../src/db/unitOfWork');
const freedSlots = require('../src/modules/booking/freedSlots');

// The Admin who sends the requests (req.user).
const admin = { accountId: 6, role: 'ADMIN' };

describe('Lock and unlock an account (UC 2.5, UC 2.25)', () => {
  // ---- Test data ----
  // Rows as identity.repository returns them (database values: 'Active', 'Working', ...).
  // They are created again before every test, because the tests change them.
  let member;
  let receptionist;
  let employeeWhoLeft;
  let adminAccount;

  // Fake for identityRepository.findAccountById: look for an account by id.
  async function fakeFindAccountById(id) {
    for (const row of [member, receptionist, employeeWhoLeft, adminAccount]) {
      if (row.AccountID === id) {
        return row;
      }
    }
    return null;
  }

  // Fake for identityRepository.updateAccountStatus: change the status of the row.
  async function fakeUpdateAccountStatus(id, status) {
    const row = await fakeFindAccountById(id);
    row.AccountStatus = status;
    return true;
  }

  // The upcoming Booked PT appointments of each member: memberId -> number of appointments.
  let upcomingAppointments;
  // The member ids that cancelUpcomingAppointmentsOfMember was called with.
  let cancelCalls;

  // Fake for identityRepository.cancelUpcomingAppointmentsOfMember: cancel and return the freed slots.
  async function fakeCancelUpcomingAppointmentsOfMember(tx, memberId) {
    cancelCalls.push(memberId);
    const count = upcomingAppointments[memberId] || 0;
    upcomingAppointments[memberId] = 0;
    return Array.from({ length: count }, (_, i) => ({ timeSlotId: i + 1 }));
  }

  // The slots queued for the freed-slot email (UC 2.48).
  let queued;

  // Runs before every test, so each test starts clean.
  beforeEach(() => {
    upcomingAppointments = { 1: 2 };
    cancelCalls = [];
    queued = [];
    member = { AccountID: 1, MemberID: 1, EmployeeID: null, AccountStatus: 'Active', EmployeeStatus: null };
    receptionist = { AccountID: 2, MemberID: null, EmployeeID: 2, AccountStatus: 'Active', EmployeeStatus: 'Working' };
    employeeWhoLeft = { AccountID: 3, MemberID: null, EmployeeID: 3, AccountStatus: 'Disabled', EmployeeStatus: 'Left' };
    adminAccount = { AccountID: 6, MemberID: null, EmployeeID: 6, AccountStatus: 'Active', EmployeeStatus: 'Working' };

    restoreFakes();
    useFakes(identityRepository, {
      findAccountById: fakeFindAccountById,
      updateAccountStatus: fakeUpdateAccountStatus,
      cancelUpcomingAppointmentsOfMember: fakeCancelUpcomingAppointmentsOfMember,
    });
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    useFakes(freedSlots, { queueFreedSlot: (slot) => queued.push(slot) });
  });

  it('TC-ACC-01 the Admin locks a member account; the member can no longer use the API', async () => {
    const result = await identityService.setAccountStatus(1, 'DISABLED', admin);

    assert.equal(result.accountId, 1);
    assert.equal(result.status, 'DISABLED');
    assert.equal(member.AccountStatus, 'Disabled');
    // authenticate uses isUsable: the next request of the member gets 401 SESSION_REVOKED.
    assert.equal(identityService.isUsable(member), false);
  });

  it('TC-ACC-02 a locked account of a working employee can be unlocked', async () => {
    await identityService.setAccountStatus(2, 'DISABLED', admin);
    const result = await identityService.setAccountStatus(2, 'ACTIVE', admin);

    assert.equal(result.status, 'ACTIVE');
    assert.equal(identityService.isUsable(receptionist), true);
  });

  it('TC-ACC-03 the account of an employee who has left cannot be unlocked (409, EMP-04)', async () => {
    const promise = identityService.setAccountStatus(3, 'ACTIVE', admin);

    await rejectsWith(promise, 409, 'ACCOUNT_PERMANENTLY_DISABLED');
    assert.equal(employeeWhoLeft.AccountStatus, 'Disabled');
  });

  it('TC-ACC-04 an unknown account is 404', async () => {
    const promise = identityService.setAccountStatus(99, 'DISABLED', admin);

    await rejectsWith(promise, 404, 'NOT_FOUND');
  });

  it('TC-ACC-05 an Admin cannot lock their own account (409)', async () => {
    const promise = identityService.setAccountStatus(6, 'DISABLED', admin);

    await rejectsWith(promise, 409, 'CANNOT_DISABLE_OWN_ACCOUNT');
    assert.equal(adminAccount.AccountStatus, 'Active');
  });

  it('TC-ACC-06 locking a member cancels their upcoming PT appointments', async () => {
    const result = await identityService.setAccountStatus(1, 'DISABLED', admin);

    assert.equal(result.cancelledAppointments, 2);
    assert.deepEqual(cancelCalls, [1]);
    assert.equal(upcomingAppointments[1], 0);
    assert.equal(member.AccountStatus, 'Disabled');
  });

  it('TC-ACC-09 the slots freed by locking a member are queued for the freed-slot email (UC 2.48)', async () => {
    await identityService.setAccountStatus(1, 'DISABLED', admin);

    assert.deepEqual(queued.map((slot) => slot.timeSlotId), [1, 2]);
  });

  it('TC-ACC-07 unlocking a member cancels no appointment', async () => {
    member.AccountStatus = 'Disabled';

    const result = await identityService.setAccountStatus(1, 'ACTIVE', admin);

    assert.equal(result.status, 'ACTIVE');
    assert.deepEqual(cancelCalls, []);
  });

  it('TC-ACC-08 locking an employee cancels no member appointment', async () => {
    await identityService.setAccountStatus(2, 'DISABLED', admin);

    assert.deepEqual(cancelCalls, []);
    assert.equal(receptionist.AccountStatus, 'Disabled');
  });
});
