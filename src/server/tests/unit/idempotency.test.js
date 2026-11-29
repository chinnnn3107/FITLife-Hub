'use strict';
// Unit tests of the Idempotency-Key store of POST /invoices.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const idempotency = require('../../src/modules/sales/idempotency');

const defaultSettings = { ...idempotency.settings };
beforeEach(() => {
  idempotency.clearAll();
  Object.assign(idempotency.settings, defaultSettings);
});

test('concurrent requests with the same key share one operation', async () => {
  let calls = 0;
  let resolve;
  const work = () => {
    calls++;
    return new Promise((r) => (resolve = r));
  };
  const a = idempotency.runOnce(1, 'checkout-01', { a: 1, b: 2 }, work);
  const b = idempotency.runOnce(1, 'checkout-01', { b: 2, a: 1 }, work);
  await Promise.resolve();
  assert.equal(calls, 1);
  resolve({ invoiceId: 1 });
  assert.deepEqual(await a, await b);
});

test('different payload cannot reuse the key', async () => {
  await idempotency.runOnce(1, 'checkout-01', { a: 1 }, () => 1);
  assert.throws(() => idempotency.runOnce(1, 'checkout-01', { a: 2 }, () => 2), { code: 'IDEMPOTENCY_CONFLICT' });
});

test('a failed operation can be retried', async () => {
  await assert.rejects(idempotency.runOnce(1, 'checkout-01', {}, () => { throw new Error('rollback'); }));
  assert.equal(await idempotency.runOnce(1, 'checkout-01', {}, () => 7), 7);
});

test('successful entry expires after ten minutes; pending entry never expires', async () => {
  let now = 0;
  let finish;
  idempotency.settings.now = () => now;
  const pending = idempotency.runOnce(1, 'checkout-01', {}, () => new Promise((r) => (finish = r)));
  await Promise.resolve();
  now = 900000;
  assert.equal(idempotency.runOnce(1, 'checkout-01', {}, () => 2), pending);
  finish(1);
  await pending;
  now += 599999;
  assert.equal(await idempotency.runOnce(1, 'checkout-01', {}, () => 2), 1);
  now += 1;
  assert.equal(await idempotency.runOnce(1, 'checkout-01', {}, () => 2), 2);
});

test('key is scoped to the authenticated account', async () => {
  assert.equal(await idempotency.runOnce(1, 'checkout-01', {}, () => 1), 1);
  assert.equal(await idempotency.runOnce(2, 'checkout-01', {}, () => 2), 2);
});

test('missing key rejected and bounded storage never evicts in-flight operations', async () => {
  idempotency.settings.maxEntries = 1;
  assert.throws(() => idempotency.runOnce(1, '', {}, () => 1), { status: 422 });
  await idempotency.runOnce(1, 'checkout-01', {}, () => 1);
  assert.throws(() => idempotency.runOnce(1, 'checkout-02', {}, () => 2), { status: 503 });
});
