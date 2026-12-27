'use strict';
// Unit tests of modules/timeSlot/timeSlot.routes.js (S5-18, SCRUM-149): Admin only, HH:mm times, a valid id and
// a non-empty PATCH body. The router runs in a small Express app with the service stubbed: no database.
const { assert, useFakes, restoreFakes } = require('../../helpers');
const { describe, it, before, after, afterEach } = require('node:test');
const express = require('express');
const tokenService = require('../../../src/modules/identity/tokenService');
const identityRepository = require('../../../src/modules/identity/identity.repository');
const timeSlotService = require('../../../src/modules/timeSlot/timeSlot.service');
const router = require('../../../src/modules/timeSlot/timeSlot.routes');
const { errorHandler } = require('../../../src/middleware/errorHandler');
const { attachUser } = require('../../../src/middleware/auth');

const ACCOUNTS = {
  ADMIN: { AccountID: 5, Role: 'Admin', MemberID: null, EmployeeID: 12 },
  BRANCH_MANAGER: { AccountID: 4, Role: 'BranchManager', MemberID: null, EmployeeID: 11 },
};
const rowOf = (role) => ({
  ...ACCOUNTS[role], FullName: role, AccountStatus: 'Active', EmployeeStatus: 'Working', BranchID: 1, BranchName: 'B1', PasswordHash: `hash-${role}`,
});
const tokenOf = (role) => tokenService.signAccessToken({
  accountId: ACCOUNTS[role].AccountID, role, personId: ACCOUNTS[role].EmployeeID, branchId: 1, passwordHash: `hash-${role}`,
}).accessToken;

let server;
let base;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use(attachUser); // app.js reads the Bearer token for every /api/v1 route
  app.use('/time-slots', router);
  app.use(errorHandler);
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));
afterEach(() => restoreFakes());

async function call(method, path, { role, body } = {}) {
  useFakes(identityRepository, {
    findAccountById: async (id) => rowOf(Object.keys(ACCOUNTS).find((r) => ACCOUNTS[r].AccountID === id)),
  });
  const headers = { 'content-type': 'application/json' };
  if (role) headers.authorization = `Bearer ${tokenOf(role)}`;
  const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}

describe('time slot routes (UC 2.24)', () => {
  it('ADM: no login is 401 and a Branch Manager is 403', async () => {
    assert.equal((await call('POST', '/time-slots', { body: { startTime: '20:00', endTime: '21:00' } })).status, 401);
    assert.equal((await call('DELETE', '/time-slots/9', { role: 'BRANCH_MANAGER' })).status, 403);
  });

  it('POST: the Admin creates a slot; the times reach the service unchanged (201)', async () => {
    let body;
    useFakes(timeSlotService, { createTimeSlot: async (b) => { body = b; return { timeSlotId: 9 }; } });
    const res = await call('POST', '/time-slots', { role: 'ADMIN', body: { startTime: '20:00', endTime: '21:00' } });
    assert.equal(res.status, 201);
    assert.deepEqual(body, { startTime: '20:00', endTime: '21:00' });
  });

  it('BVA: 00:00 and 23:59 are valid times; 24:00, 7:00 and 08:60 are 422', async () => {
    useFakes(timeSlotService, { createTimeSlot: async () => ({ timeSlotId: 9 }) });
    assert.equal((await call('POST', '/time-slots', { role: 'ADMIN', body: { startTime: '00:00', endTime: '23:59' } })).status, 201);
    for (const startTime of ['24:00', '7:00', '08:60']) {
      const res = await call('POST', '/time-slots', { role: 'ADMIN', body: { startTime, endTime: '09:00' } });
      assert.equal(res.status, 422, startTime);
    }
  });

  it('PATCH: an empty body is 422; one field is enough and the id is a number', async () => {
    let args;
    useFakes(timeSlotService, { updateTimeSlot: async (...a) => { args = a; return { timeSlotId: 9 }; } });
    assert.equal((await call('PATCH', '/time-slots/9', { role: 'ADMIN', body: {} })).status, 422);
    assert.equal((await call('PATCH', '/time-slots/9', { role: 'ADMIN', body: { endTime: '22:00' } })).status, 200);
    assert.deepEqual(args, [9, { endTime: '22:00' }]);
  });

  it('DELETE: an id that is not a positive number is 422; a valid one answers 204', async () => {
    useFakes(timeSlotService, { deleteTimeSlot: async () => {} });
    assert.equal((await call('DELETE', '/time-slots/0', { role: 'ADMIN' })).status, 422);
    assert.equal((await call('DELETE', '/time-slots/abc', { role: 'ADMIN' })).status, 422);
    assert.equal((await call('DELETE', '/time-slots/9', { role: 'ADMIN' })).status, 204);
  });
});
