'use strict';
/**
 * HTTP checks of the member profile endpoints that stop before the database:
 * login, role, validation and the routing next to the other /members routes (UC 2.5).
 * The caller is given with the DEV_AUTH header (middleware/devAuth.js).
 */
process.env.DEV_AUTH = 'true';
const { assert } = require('./helpers');
const { describe, it, before, after } = require('node:test');
const app = require('../src/app');

let server;
let base;

const user = (role, extra = {}) => ({ 'X-Dev-User': JSON.stringify({ role, personId: 5, branchId: 1, ...extra }) });

async function call(method, path, { headers = {}, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = res.status === 204 ? null : await res.json();
  return { status: res.status, code: json && json.error && json.error.code, json };
}

const fields = (r) => (r.json.error.details || []).map((d) => d.field);

describe('Member profile endpoints: login, role and validation (no database needed)', () => {
  before(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
  });
  after(() => server.close());

  it('TC-MEM-11 the profile needs a login (401); a PT or an Instructor has no member profile access (403)', async () => {
    assert.equal((await call('GET', '/members/me')).code, 'UNAUTHENTICATED');
    assert.equal((await call('PATCH', '/members/me', { body: { phoneNumber: '0909999999' } })).code, 'UNAUTHENTICATED');
    for (const role of ['PT', 'INSTRUCTOR']) {
      assert.equal((await call('GET', '/members/1', { headers: user(role) })).code, 'FORBIDDEN', role);
    }
  });

  it('TC-MEM-12 profile fields are validated (422): phone, email, national ID, gender, date of birth, empty body', async () => {
    const h = user('RECEPTIONIST');
    const r = await call('PATCH', '/members/1', { headers: h, body: { phoneNumber: 'abc', email: 'not-an-email', nationalId: '12', gender: 'X', dateOfBirth: '2999-01-01', fullName: '' } });
    assert.equal(r.status, 422);
    assert.deepEqual(fields(r).sort(), ['dateOfBirth', 'email', 'fullName', 'gender', 'nationalId', 'phoneNumber']);
    assert.equal((await call('PATCH', '/members/1', { headers: h, body: {} })).status, 422);
    assert.equal((await call('PATCH', '/members/abc', { headers: h, body: { phoneNumber: '0909999999' } })).status, 422);
    assert.equal((await call('GET', '/members/0', { headers: h })).status, 422);
  });

  it('a national ID (CCCD) must have exactly 12 digits: 9 digits is refused (422)', async () => {
    const r = await call('PATCH', '/members/1', { headers: user('RECEPTIONIST'), body: { nationalId: '079300025' } });
    assert.equal(r.status, 422);
    assert.deepEqual(fields(r), ['nationalId']);
  });

  it('TC-MEM-13 the profile router does not take over /members/{id}/purchased-packages or the desk search', async () => {
    assert.equal((await call('GET', '/members/1/purchased-packages')).code, 'UNAUTHENTICATED');
    assert.equal((await call('GET', '/members')).code, 'UNAUTHENTICATED');
  });
});
