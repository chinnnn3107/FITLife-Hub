'use strict';
/**
 * HTTP checks of the time-slot write endpoints that stop before the database: login, role and validation.
 * The caller is given with the DEV_AUTH header (middleware/devAuth.js).
 */
process.env.DEV_AUTH = 'true';
const { assert } = require('./helpers');
const { describe, it, before, after } = require('node:test');
const app = require('../src/app');

let server;
let base;

const user = (role) => ({ 'X-Dev-User': JSON.stringify({ role, personId: 2, branchId: null }) });

async function call(method, path, { headers = {}, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = res.status === 204 ? null : await res.json();
  return { status: res.status, code: json && json.error && json.error.code, json };
}

describe('Time slot endpoints: login, role and validation (no database needed)', () => {
  before(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
  });
  after(() => server.close());

  it('TC-SLOT-11 POST, PATCH and DELETE need a login (401) and the ADMIN role (403)', async () => {
    const body = { startTime: '09:00', endTime: '10:00' };
    assert.equal((await call('POST', '/time-slots', { body })).code, 'UNAUTHENTICATED');
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'BRANCH_MANAGER']) {
      assert.equal((await call('POST', '/time-slots', { headers: user(role), body })).code, 'FORBIDDEN', role);
      assert.equal((await call('PATCH', '/time-slots/1', { headers: user(role), body })).code, 'FORBIDDEN', role);
      assert.equal((await call('DELETE', '/time-slots/1', { headers: user(role) })).code, 'FORBIDDEN', role);
    }
  });

  it('TC-SLOT-12 times must be HH:mm and the body and the id must be valid (422)', async () => {
    const admin = user('ADMIN');
    const bad = await call('POST', '/time-slots', { headers: admin, body: { startTime: '9am', endTime: '25:00' } });
    assert.equal(bad.status, 422);
    assert.equal(bad.code, 'VALIDATION_ERROR');
    assert.deepEqual(bad.json.error.details.map((d) => d.field).sort(), ['endTime', 'startTime']);
    assert.equal((await call('POST', '/time-slots', { headers: admin, body: {} })).status, 422);
    assert.equal((await call('PATCH', '/time-slots/1', { headers: admin, body: {} })).status, 422);
    assert.equal((await call('PATCH', '/time-slots/abc', { headers: admin, body: { startTime: '09:00' } })).status, 422);
    assert.equal((await call('DELETE', '/time-slots/0', { headers: admin })).status, 422);
  });

  it('TC-SLOT-13 GET /time-slots still needs a login and is not taken over by the new router', async () => {
    assert.equal((await call('GET', '/time-slots')).code, 'UNAUTHENTICATED');
  });
});
