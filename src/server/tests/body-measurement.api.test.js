'use strict';
/**
 * HTTP checks of the body measurement endpoints that stop before the database:
 * login, role and validation (UC 2.50, 2.51). The caller is given with the DEV_AUTH header (middleware/devAuth.js).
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

describe('Body measurement endpoints: login, role and validation (no database needed)', () => {
  before(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
  });
  after(() => server.close());

  it('TC-BODY-12 only a Receptionist records or corrects (401, 403); only a Member, a Receptionist and a PT read', async () => {
    const body = { weight: 70, height: 170 };
    assert.equal((await call('POST', '/members/1/body-measurements', { body })).code, 'UNAUTHENTICATED');
    for (const role of ['MEMBER', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN']) {
      assert.equal((await call('POST', '/members/1/body-measurements', { headers: user(role), body })).code, 'FORBIDDEN', `POST ${role}`);
      assert.equal((await call('PATCH', '/members/1/body-measurements/2026-11-24', { headers: user(role), body: { weight: 71 } })).code, 'FORBIDDEN', `PATCH ${role}`);
    }
    assert.equal((await call('GET', '/members/me/body-measurements')).code, 'UNAUTHENTICATED');
    // A PT passes the route; the service then checks the appointment (body-measurement.service.test.js).
    for (const role of ['INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN']) {
      assert.equal((await call('GET', '/members/1/body-measurements', { headers: user(role) })).code, 'FORBIDDEN', `GET ${role}`);
    }
  });

  it('TC-BODY-13 a measurement is validated (422): weight and height above 0, sizes, body fat 0-100', async () => {
    const h = user('RECEPTIONIST');
    const post = (body) => call('POST', '/members/1/body-measurements', { headers: h, body });
    assert.deepEqual(fields(await post({ weight: 0, height: -1 })).sort(), ['height', 'weight']);
    assert.deepEqual(fields(await post({ weight: 70 })), ['height']);
    assert.deepEqual(fields(await post({ weight: 70, height: 170, bodyFatPercent: 101, waistSize: 0, muscleMass: -3 })).sort(), ['bodyFatPercent', 'muscleMass', 'waistSize']);
    assert.deepEqual(fields(await post({ weight: 1000, height: 170 })), ['weight']);
    assert.equal((await call('POST', '/members/me/body-measurements', { headers: h, body: { weight: 70, height: 170 } })).status, 422, 'me is not allowed when recording');
  });

  it('TC-BODY-14 a correction cannot name the date or the member (422), and needs a real date and a value', async () => {
    const h = user('RECEPTIONIST');
    const patch = (path, body) => call('PATCH', path, { headers: h, body });
    assert.equal((await patch('/members/1/body-measurements/2026-11-24', { measureDate: '2026-11-01', weight: 70 })).status, 422);
    assert.equal((await patch('/members/1/body-measurements/2026-11-24', { memberId: 2, weight: 70 })).status, 422);
    assert.equal((await patch('/members/1/body-measurements/2026-11-24', {})).status, 422);
    assert.equal((await patch('/members/1/body-measurements/2026-13-45', { weight: 70 })).status, 422);
    assert.equal((await patch('/members/1/body-measurements/yesterday', { weight: 70 })).status, 422);
  });

  it('TC-BODY-15 the period of the history is validated (422): dates, and from not after to', async () => {
    const h = user('RECEPTIONIST');
    assert.equal((await call('GET', '/members/1/body-measurements?from=2026-12-01&to=2026-01-01', { headers: h })).status, 422);
    assert.equal((await call('GET', '/members/1/body-measurements?from=soon', { headers: h })).status, 422);
  });
});
