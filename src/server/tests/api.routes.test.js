'use strict';
/**
 * HTTP checks that stop before the database: authentication, roles and validation of the new endpoints.
 * The caller is given with the DEV_AUTH header (middleware/devAuth.js) until the JWT middleware of S3-15 exists.
 */
process.env.DEV_AUTH = 'true';
const { assert } = require('./helpers');
const { describe, it, before, after } = require('node:test');
const app = require('../src/app');

let server;
let base;

const user = (role, extra = {}) => ({ 'X-Dev-User': JSON.stringify({ role, personId: 2, branchId: 1, ...extra }) });

async function call(method, path, { headers = {}, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = res.status === 204 ? null : await res.json();
  return { status: res.status, code: json && json.error && json.error.code, json };
}

describe('API routes: authentication, roles and validation (no database needed)', () => {
  before(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
  });
  after(() => server.close());

  it('TC-API-01 Admin endpoints need a login (401) and the ADMIN role (403)', async () => {
    assert.equal((await call('POST', '/branches', { body: {} })).code, 'UNAUTHENTICATED');
    assert.equal((await call('POST', '/branches', { headers: user('RECEPTIONIST'), body: {} })).code, 'FORBIDDEN');
    assert.equal(
      (await call('POST', '/member-tiers', { headers: user('BRANCH_MANAGER'), body: {} })).code,
      'FORBIDDEN',
    );
    assert.equal((await call('DELETE', '/member-tiers/1', { headers: user('MEMBER') })).code, 'FORBIDDEN');
  });

  it('TC-API-02 branch fields are validated (422): times, capacity, phone', async () => {
    const r = await call('POST', '/branches', {
      headers: user('ADMIN', { branchId: null }),
      body: {
        branchName: 'X',
        phoneNumber: 'abc',
        address: 'Y',
        openTime: '22:00',
        closeTime: '06:00',
        maxCapacity: 0,
      },
    });
    assert.equal(r.status, 422);
    const fields = r.json.error.details.map((d) => d.field).sort();
    assert.deepEqual(fields, ['closeTime', 'maxCapacity', 'phoneNumber']); // every invalid field at once (UC 2.23 AF1)
    const r2 = await call('POST', '/branches', {
      headers: user('ADMIN', { branchId: null }),
      body: {
        branchName: 'X',
        phoneNumber: '0281234567',
        address: 'Y',
        openTime: '22:00',
        closeTime: '06:00',
        maxCapacity: 10,
      },
    });
    assert.deepEqual(
      r2.json.error.details.map((d) => d.field),
      ['closeTime'],
    );
  });

  it('TC-API-03 check-in endpoints: only the Receptionist, memberId or phone required', async () => {
    assert.equal((await call('GET', '/check-ins/eligibility?memberId=1')).code, 'UNAUTHENTICATED');
    assert.equal(
      (await call('GET', '/check-ins/eligibility?memberId=1', { headers: user('MEMBER') })).code,
      'FORBIDDEN',
    );
    assert.equal(
      (await call('POST', '/check-ins', { headers: user('BRANCH_MANAGER'), body: { memberId: 1 } })).code,
      'FORBIDDEN',
    );
    const r = await call('GET', '/check-ins/eligibility', { headers: user('RECEPTIONIST') });
    assert.equal(r.code, 'VALIDATION_ERROR');
    assert.equal(
      (await call('POST', '/check-ins', { headers: user('RECEPTIONIST'), body: { memberId: 'abc' } })).code,
      'VALIDATION_ERROR',
    );
    assert.equal(
      (await call('GET', '/check-ins?status=OPEN', { headers: user('RECEPTIONIST') })).code,
      'VALIDATION_ERROR',
    );
  });

  it('TC-API-04 tier fields are validated (discount 0-100, points >= 0)', async () => {
    const r = await call('POST', '/member-tiers', {
      headers: user('ADMIN', { branchId: null }),
      body: { tierName: 'Diamond', tierRank: 4, minYearlyPoints: -1, discountPercent: 120 },
    });
    assert.equal(r.status, 422);
    assert.deepEqual(r.json.error.details.map((d) => d.field).sort(), ['discountPercent', 'minYearlyPoints']);
  });

  it('TC-API-05 a broken X-Dev-User header is 400', async () => {
    assert.equal((await call('GET', '/member-tiers', { headers: { 'X-Dev-User': '{bad' } })).code, 'BAD_REQUEST');
  });

  it('TC-API-06 lock / unlock an account: Admin only, status ACTIVE or DISABLED', async () => {
    const body = { status: 'DISABLED' };
    assert.equal((await call('PATCH', '/accounts/1/status', { body })).code, 'UNAUTHENTICATED');
    assert.equal((await call('PATCH', '/accounts/1/status', { headers: user('BRANCH_MANAGER'), body })).code, 'FORBIDDEN');
    // The Instructor is one of the 6 roles: the header is accepted (not 400), then the role is refused.
    assert.equal((await call('PATCH', '/accounts/1/status', { headers: user('INSTRUCTOR'), body })).code, 'FORBIDDEN');

    const admin = user('ADMIN', { branchId: null });
    const r = await call('PATCH', '/accounts/abc/status', { headers: admin, body: { status: 'LOCKED' } });
    assert.equal(r.status, 422);
    assert.deepEqual(r.json.error.details.map((d) => d.field).sort(), ['accountId', 'status']);
  });

  it('TC-API-07 employees: only the Admin creates, changes, transfers and terminates (UC 2.1, 2.25, 2.37)', async () => {
    assert.equal((await call('POST', '/employees', { body: {} })).code, 'UNAUTHENTICATED');
    assert.equal((await call('POST', '/employees', { headers: user('BRANCH_MANAGER'), body: {} })).code, 'FORBIDDEN');
    assert.equal((await call('PATCH', '/employees/2', { headers: user('BRANCH_MANAGER'), body: {} })).code, 'FORBIDDEN');
    assert.equal((await call('POST', '/employees/2/branch-assignments', { headers: user('BRANCH_MANAGER'), body: {} })).code, 'FORBIDDEN');
    assert.equal((await call('POST', '/employees/2/terminate', { headers: user('BRANCH_MANAGER'), body: {} })).code, 'FORBIDDEN');
    // Reading the list: Branch Manager and Admin only. A member is not an employee.
    assert.equal((await call('GET', '/employees', { headers: user('RECEPTIONIST') })).code, 'FORBIDDEN');
    assert.equal((await call('GET', '/employees/me', { headers: user('MEMBER') })).code, 'FORBIDDEN');
  });

  it('TC-API-08 employee fields are validated (422): phone, email, date, PT commission', async () => {
    const admin = user('ADMIN', { personId: 6, branchId: null });

    const r = await call('POST', '/employees', {
      headers: admin,
      body: { fullName: 'Nora Diaz', phoneNumber: 'abc', email: 'nora', role: 'RECEPTIONIST', hireDate: '2026-02-31', branchId: 1 },
    });
    assert.equal(r.status, 422);
    assert.deepEqual(r.json.error.details.map((d) => d.field).sort(), ['email', 'hireDate', 'phoneNumber']);

    // EMP-02: a PT needs a session commission, other roles have none.
    const pt = { fullName: 'Nora Diaz', phoneNumber: '0908111020', email: 'nora@gmail.com', role: 'PT', hireDate: '2026-12-01', branchId: 1 };
    const r2 = await call('POST', '/employees', { headers: admin, body: pt });
    assert.equal(r2.status, 422);
    assert.equal(r2.json.error.details[0].field, 'sessionCommission');
    const receptionist = {
      fullName: 'Nora Diaz', phoneNumber: '0908111020', email: 'nora@gmail.com', role: 'RECEPTIONIST', hireDate: '2026-12-01', branchId: 1,
      sessionCommission: 100000,
    };
    const r3 = await call('POST', '/employees', { headers: admin, body: receptionist });
    assert.equal(r3.status, 422);
    assert.equal(r3.json.error.details[0].field, 'sessionCommission');

    // PATCH: a session commission only together with role PT.
    const r5 = await call('PATCH', '/employees/2', { headers: admin, body: { sessionCommission: 100000 } });
    assert.equal(r5.status, 422);
    assert.equal(r5.json.error.details[0].field, 'sessionCommission');

    const r4 = await call('POST', '/employees/abc/terminate', { headers: admin, body: { terminationDate: '01/12/2026' } });
    assert.equal(r4.status, 422);
    assert.deepEqual(r4.json.error.details.map((d) => d.field).sort(), ['employeeId', 'terminationDate']);
  });

  it('TC-API-09 work shifts: every employee reads, only the Admin writes (UC 2.24)', async () => {
    assert.equal((await call('GET', '/work-shifts')).code, 'UNAUTHENTICATED');
    assert.equal((await call('GET', '/work-shifts', { headers: user('MEMBER') })).code, 'FORBIDDEN');
    assert.equal((await call('POST', '/work-shifts', { headers: user('BRANCH_MANAGER'), body: {} })).code, 'FORBIDDEN');
    assert.equal((await call('DELETE', '/work-shifts/1', { headers: user('BRANCH_MANAGER') })).code, 'FORBIDDEN');

    const admin = user('ADMIN', { personId: 6, branchId: null });
    const r = await call('POST', '/work-shifts', { headers: admin, body: { shiftName: 'Late', startTime: '22:00', endTime: '20:00' } });
    assert.equal(r.status, 422);
    assert.equal(r.json.error.details[0].field, 'endTime');
    const r2 = await call('POST', '/work-shifts', { headers: admin, body: { shiftName: '', startTime: '06:0', endTime: '24:00' } });
    assert.equal(r2.status, 422);
    assert.deepEqual(r2.json.error.details.map((d) => d.field).sort(), ['endTime', 'shiftName', 'startTime']);
  });

  it('TC-API-10 work schedules: the Branch Manager and the Admin write; no Instructor or Member (UC 2.16, 2.26)', async () => {
    assert.equal((await call('GET', '/work-schedules', { headers: user('INSTRUCTOR') })).code, 'FORBIDDEN');
    assert.equal((await call('GET', '/work-schedules', { headers: user('MEMBER') })).code, 'FORBIDDEN');
    assert.equal((await call('POST', '/work-schedules', { headers: user('RECEPTIONIST'), body: {} })).code, 'FORBIDDEN');
    assert.equal((await call('POST', '/work-schedules/1/cancel', { headers: user('PT') })).code, 'FORBIDDEN');

    const manager = user('BRANCH_MANAGER', { personId: 1 });
    const r = await call('POST', '/work-schedules', { headers: manager, body: { employeeId: 2, workDate: '2099-02-30', shiftIds: [] } });
    assert.equal(r.status, 422);
    assert.deepEqual(r.json.error.details.map((d) => d.field).sort(), ['shiftIds', 'workDate']);
    const r2 = await call('GET', '/work-schedules?from=2099-02-01&to=2099-01-01', { headers: manager });
    assert.equal(r2.status, 422);
    assert.equal((await call('POST', '/work-schedules/abc/cancel', { headers: manager })).status, 422);
  });

  it('TC-API-11 salary and salary report: Admin only; base salary above 0, commission 0 or more (UC 2.27, 2.29)', async () => {
    assert.equal((await call('PATCH', '/employees/3/salary', { headers: user('BRANCH_MANAGER'), body: {} })).code, 'FORBIDDEN');
    assert.equal((await call('GET', '/salary-report?month=2026-11', { headers: user('BRANCH_MANAGER') })).code, 'FORBIDDEN');
    assert.equal((await call('GET', '/salary-report?month=2026-11', { headers: user('PT') })).code, 'FORBIDDEN');

    const admin = user('ADMIN', { personId: 6, branchId: null });
    const r = await call('PATCH', '/employees/3/salary', { headers: admin, body: { baseSalary: 0, sessionCommission: -1 } });
    assert.equal(r.status, 422);
    assert.deepEqual(r.json.error.details.map((d) => d.field).sort(), ['baseSalary', 'sessionCommission']);
    assert.equal((await call('PATCH', '/employees/3/salary', { headers: admin, body: {} })).status, 422);
    assert.equal((await call('GET', '/salary-report?month=2026-13', { headers: admin })).status, 422);
    assert.equal((await call('GET', '/salary-report', { headers: admin })).status, 422);
    // UC 2.28: PT (own) and Admin only
    assert.equal((await call('GET', '/pt-commissions?month=2026-11', { headers: user('RECEPTIONIST') })).code, 'FORBIDDEN');
    assert.equal((await call('GET', '/pt-commissions?month=2026-11', { headers: user('BRANCH_MANAGER') })).code, 'FORBIDDEN');
    assert.equal((await call('GET', '/pt-commissions?month=11-2026', { headers: admin })).status, 422);
  });

  it('TC-API-12 exercise library: Members browse, only the Admin changes, visitors cannot see it (UC 2.52, 2.53)', async () => {
    assert.equal((await call('GET', '/exercises')).code, 'UNAUTHENTICATED'); // EXE-03: a visitor must log in
    assert.equal((await call('GET', '/exercises', { headers: user('RECEPTIONIST') })).code, 'FORBIDDEN');
    assert.equal((await call('GET', '/exercises/1', { headers: user('PT') })).code, 'FORBIDDEN');
    assert.equal((await call('POST', '/exercises', { headers: user('MEMBER'), body: {} })).code, 'FORBIDDEN');
    assert.equal((await call('DELETE', '/exercises/1', { headers: user('MEMBER') })).code, 'FORBIDDEN');

    const admin = user('ADMIN', { personId: 6, branchId: null });
    const r = await call('POST', '/exercises', { headers: admin, body: { exerciseName: '', category: 'PILATES', level: 'EXPERT' } });
    assert.equal(r.status, 422);
    assert.deepEqual(r.json.error.details.map((d) => d.field).sort(), ['category', 'exerciseName', 'level']);
    assert.equal((await call('PATCH', '/exercises/1', { headers: admin, body: {} })).status, 422);
    assert.equal((await call('GET', '/exercises?q=ab', { headers: user('MEMBER') })).status, 422);
  });
});
