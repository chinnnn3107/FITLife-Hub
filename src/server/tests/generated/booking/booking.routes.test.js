'use strict';
// Unit tests of modules/booking/booking.routes.js (S5-18, SCRUM-149): login, roles and input validation of the
// PT booking endpoints. The routers run in a small Express app with the service stubbed: no database.
const { assert, useFakes, restoreFakes } = require('../../helpers');
const { describe, it, before, after, afterEach } = require('node:test');
const express = require('express');
const tokenService = require('../../../src/modules/identity/tokenService');
const identityRepository = require('../../../src/modules/identity/identity.repository');
const bookingService = require('../../../src/modules/booking/booking.service');
const routes = require('../../../src/modules/booking/booking.routes');
const { errorHandler } = require('../../../src/middleware/errorHandler');

let server;
let base;

before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/pt-trainers', routes.trainers);
  app.use('/time-slots', routes.timeSlots);
  app.use('/purchased-packages', routes.purchasedPackages);
  app.use('/pt-appointments', routes.appointments);
  app.use('/pt-ratings', routes.ratings);
  app.use('/pt-booking-requests', routes.requests);
  app.use(errorHandler);
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));
afterEach(() => restoreFakes());

// One active account per role, as identity.repository returns it (authenticate reads it on every request).
const ACCOUNTS = {
  MEMBER: { AccountID: 1, Role: 'Member', MemberID: 1, EmployeeID: null },
  PT: { AccountID: 2, Role: 'PT', MemberID: null, EmployeeID: 4 },
  RECEPTIONIST: { AccountID: 3, Role: 'Receptionist', MemberID: null, EmployeeID: 9 },
  BRANCH_MANAGER: { AccountID: 4, Role: 'BranchManager', MemberID: null, EmployeeID: 11 },
  ADMIN: { AccountID: 5, Role: 'Admin', MemberID: null, EmployeeID: 12 },
};
const rowOf = (role) => ({
  ...ACCOUNTS[role], FullName: role, AccountStatus: 'Active', EmployeeStatus: 'Working', BranchID: 1, BranchName: 'B1', PasswordHash: `hash-${role}`,
});
function tokenOf(role) {
  const row = rowOf(role);
  return tokenService.signAccessToken({
    accountId: row.AccountID, role, personId: row.MemberID || row.EmployeeID, branchId: 1, passwordHash: row.PasswordHash,
  }).accessToken;
}

async function call(method, path, { role, body } = {}) {
  useFakes(identityRepository, {
    findAccountById: async (id) => rowOf(Object.keys(ACCOUNTS).find((r) => ACCOUNTS[r].AccountID === id)),
  });
  const headers = { 'content-type': 'application/json' };
  if (role) headers.authorization = `Bearer ${tokenOf(role)}`;
  const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
}

describe('booking routes', () => {
  it('UC 2.11: POST /pt-appointments needs a login (401) and the MEMBER role (403)', async () => {
    assert.equal((await call('POST', '/pt-appointments', { body: {} })).status, 401);
    assert.equal((await call('POST', '/pt-appointments', { role: 'PT', body: {} })).status, 403);
  });

  it('UC 2.11: a booking body without valid ids is 422 and never reaches the service', async () => {
    let reached = false;
    useFakes(bookingService, { book: async () => { reached = true; return {}; } });
    const res = await call('POST', '/pt-appointments', { role: 'MEMBER', body: { purchasedPackageId: 0, workScheduleId: 'x' } });
    assert.equal(res.status, 422);
    assert.equal(reached, false);
  });

  it('UC 2.11: a valid booking reaches the service with numbers', async () => {
    let body;
    useFakes(bookingService, { book: async (b) => { body = b; return { appointmentId: 10 }; } });
    const res = await call('POST', '/pt-appointments', { role: 'MEMBER', body: { purchasedPackageId: '17', workScheduleId: 84, timeSlotId: 3 } });
    assert.equal(res.status, 201);
    assert.deepEqual(body, { purchasedPackageId: 17, workScheduleId: 84, timeSlotId: 3 });
  });

  it('PT-09 (BVA): a rating of 0 or 6 is 422; 1 and 5 are accepted', async () => {
    useFakes(bookingService, { rate: async (id, rating) => ({ appointmentId: id, rating }) });
    for (const [rating, status] of [[0, 422], [1, 201], [5, 201], [6, 422], [4.5, 422]]) {
      const res = await call('POST', '/pt-appointments/10/rating', { role: 'MEMBER', body: { rating } });
      assert.equal(res.status, status, `rating ${rating}`);
    }
  });

  it('UC 2.13: only a Receptionist records an absence, and the party is MEMBER or PT', async () => {
    useFakes(bookingService, { recordAbsence: async () => ({}) });
    assert.equal((await call('POST', '/pt-appointments/10/absence', { role: 'MEMBER', body: { absentParty: 'PT' } })).status, 403);
    assert.equal((await call('POST', '/pt-appointments/10/absence', { role: 'RECEPTIONIST', body: { absentParty: 'BOTH' } })).status, 422);
    assert.equal((await call('POST', '/pt-appointments/10/absence', { role: 'RECEPTIONIST', body: { absentParty: 'PT' } })).status, 200);
  });

  it('UC 2.17: only a PT completes, and a note over 1000 characters is 422', async () => {
    useFakes(bookingService, { complete: async () => ({}) });
    assert.equal((await call('POST', '/pt-appointments/10/complete', { role: 'MEMBER', body: {} })).status, 403);
    assert.equal((await call('POST', '/pt-appointments/10/complete', { role: 'PT', body: { note: 'x'.repeat(1001) } })).status, 422);
    assert.equal((await call('POST', '/pt-appointments/10/complete', { role: 'PT', body: { note: 'x'.repeat(1000) } })).status, 200);
  });

  it('PT-04: available slots need a yyyy-MM-dd date', async () => {
    useFakes(bookingService, { availableSlots: async () => ({ slots: [] }) });
    assert.equal((await call('GET', '/purchased-packages/17/available-slots?date=21/12/2026', { role: 'MEMBER' })).status, 422);
    assert.equal((await call('GET', '/purchased-packages/17/available-slots?date=2026-12-21', { role: 'MEMBER' })).status, 200);
  });

  it('UC 2.49: the Branch Manager may not read a training plan (403)', async () => {
    assert.equal((await call('GET', '/purchased-packages/17/training-plan', { role: 'BRANCH_MANAGER' })).status, 403);
  });

  it('UC 2.47: a request needs a date and a slot; only MEMBER, BM and Admin may close one', async () => {
    useFakes(bookingService, { closeRequest: async () => ({}) });
    assert.equal((await call('POST', '/pt-booking-requests', { role: 'MEMBER', body: { purchasedPackageId: 17 } })).status, 422);
    assert.equal((await call('POST', '/pt-booking-requests/7/close', { role: 'PT' })).status, 403);
    assert.equal((await call('POST', '/pt-booking-requests/7/close', { role: 'BRANCH_MANAGER' })).status, 200);
  });

  it('GET /time-slots and /pt-trainers need a login; a PT may not list trainers', async () => {
    useFakes(bookingService, { listTimeSlots: async () => [], listTrainers: async () => [] });
    assert.equal((await call('GET', '/time-slots')).status, 401);
    assert.equal((await call('GET', '/time-slots', { role: 'PT' })).status, 200);
    assert.equal((await call('GET', '/pt-trainers', { role: 'PT' })).status, 403);
    assert.equal((await call('GET', '/pt-trainers', { role: 'MEMBER' })).status, 200);
  });
});
