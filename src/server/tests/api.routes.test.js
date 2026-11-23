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
});
