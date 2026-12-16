'use strict';
// S5-14: the parts that start and connect the API: transactions, the connection pool, scheduled jobs and /health.
const { test, afterEach, mock } = require('node:test');
const { assert, rejectsWith } = require('../helpers');
const { sql, getPool, closePool } = require('../../src/db/pool');

// A stand-in for SQL Server: records the calls, and `state.fail(step)` may throw at any of them.
const state = { steps: [], inputs: [], fail: () => {} };
const step = async (name) => { state.steps.push(name); state.fail(name); };
mock.method(sql.ConnectionPool.prototype, 'connect', async function connect() {
  await step('connect');
  Object.defineProperty(this, 'connected', { value: true });
  return this;
});
mock.method(sql.ConnectionPool.prototype, 'close', () => step('close'));
sql.Transaction = class { begin(level) { return step(`begin ${level}`); } commit() { return step('commit'); } rollback() { return step('rollback'); } };
sql.Request = class {
  constructor(target) { this.target = target; }
  input(...args) { state.inputs.push(args); }
  async query(text) { await step(text); return { recordset: [{ databaseName: 'fake' }], target: this.target }; }
};

const { query, withTransaction } = require('../../src/db/unitOfWork');
const scheduler = require('../../src/jobs/scheduler');
const checkInService = require('../../src/modules/membership/check-in.service');
const freedSlots = require('../../src/modules/booking/freedSlots');
const healthRepository = require('../../src/modules/health/health.repository');
const app = require('../../src/app');

const sqlError = (number) => Object.assign(new Error(`SQL error ${number}`), { number });

afterEach(async () => {
  state.fail = () => {};
  await closePool();
  Object.assign(state, { steps: [], inputs: [] });
});

test('pool: callers at the same time share one connection, a failed connection is tried again', async () => {
  state.fail = () => { throw new Error('no server'); };
  await assert.rejects(getPool(), /no server/);
  state.fail = () => {};
  const [a, b] = await Promise.all([getPool(), getPool()]);
  assert.equal(a, b);
  assert.equal(await getPool(), a);
  assert.deepEqual(state.steps, ['connect', 'connect']);
});

test('withTransaction: commits the result with the asked isolation level', async () => {
  assert.equal(await withTransaction(async () => 7, { isolation: 'SERIALIZABLE' }), 7);
  assert.deepEqual(state.steps, ['connect', `begin ${sql.ISOLATION_LEVEL.SERIALIZABLE}`, 'commit']);
});

test('withTransaction: rolls back on any error, even when the server has already rolled back', async () => {
  state.fail = (name) => { if (name === 'rollback') throw new Error('no transaction'); };
  await assert.rejects(withTransaction(async () => { throw new Error('rule'); }), /rule/);
  await rejectsWith(withTransaction(async () => { throw sqlError(547); }), 409, 'BUSINESS_RULE_VIOLATION');
  assert.ok(!state.steps.includes('commit'));
});

test('withTransaction: a deadlock victim is retried once, then answers 503', async () => {
  let runs = 0;
  assert.equal(await withTransaction(async () => { runs += 1; if (runs === 1) throw sqlError(1205); return 'ok'; }), 'ok');
  assert.equal(runs, 2);
  runs = 0;
  await rejectsWith(withTransaction(async () => { runs += 1; throw sqlError(1205); }), 503, 'SERVICE_UNAVAILABLE');
  assert.equal(runs, 2);
});

test('query: values are always parameters, a large number is BIGINT, and the given transaction is used', async () => {
  const result = await query('tx', 'SELECT 1', { a: 1, b: 3000000000, c: [sql.Int, null] });
  assert.equal(result.target, 'tx');
  assert.deepEqual(state.inputs, [['a', 1], ['b', sql.BigInt, 3000000000], ['c', sql.Int, null]]);
  assert.deepEqual(state.steps, ['SELECT 1']); // no pool is opened
});

test('query: SQL errors are mapped, but a deadlock keeps its number for withTransaction', async () => {
  const failWith = (err) => { state.fail = (name) => { if (name === 'X') throw err; }; return query(null, 'X'); };
  await rejectsWith(failWith(sqlError(2627)), 409, 'DUPLICATE_VALUE');
  await assert.rejects(failWith(sqlError(1205)), { number: 1205 });
  await assert.rejects(failWith(new Error('socket')), /socket/);
});

test('GET /health: 200 with the database, 503 degraded without it', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => { server.once('listening', resolve); });
    const call = async () => { const r = await fetch(`http://127.0.0.1:${server.address().port}/health`); return [r.status, await r.json()]; };
    const [status, body] = await call();
    assert.deepEqual([status, body.status, body.database], [200, 'ok', { status: 'up', name: 'fake' }]);
    t.mock.method(healthRepository, 'ping', async () => { throw new Error('secret host name'); });
    const [downStatus, down] = await call();
    assert.deepEqual([downStatus, down.status, down.database], [503, 'degraded', { status: 'down' }]);
    assert.ok(!JSON.stringify(down).includes('secret'));
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => { server.close(resolve); });
  }
});

test('scheduler: a job never runs twice at the same time', async () => {
  let runs = 0;
  let finish;
  const job = { name: 'slow', retry: false, run: () => { runs += 1; return new Promise((resolve) => { finish = resolve; }); } };
  const first = scheduler.runJob(job);
  await scheduler.runJob(job);
  assert.equal(runs, 1);
  finish();
  await first;
});

test('scheduler: a failed job is tried again after 5 minutes, at most 3 times, and only when it asks for it', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const count = async (retry) => {
    let runs = 0;
    await scheduler.runJob({ name: `fails-${retry}`, retry, run: async () => { runs += 1; throw new Error('x'); } });
    for (let i = 0; i < 6; i += 1) {
      t.mock.timers.tick(5 * 60 * 1000);
      await new Promise((resolve) => { setImmediate(resolve); });
    }
    return runs;
  };
  assert.equal(await count(true), 4);
  assert.equal(await count(false), 1);
});

test('scheduler: start does nothing when SCHEDULER_ENABLED=false, and stop is safe', () => {
  scheduler.start();
  scheduler.stop();
  assert.deepEqual(scheduler.JOBS.map((j) => j.name), ['auto-check-out', 'loyalty-cycle', 'freed-slot-notification']);
});

test('jobs: auto check-out and freed slots return how many they handled', async (t) => {
  const log = [];
  const logger = { info: (data) => log.push(data) };
  const [autoCheckOut, , freedSlotJob] = scheduler.JOBS;
  for (const n of [0, 2]) {
    t.mock.method(checkInService, 'autoCheckOutAtClosing', async () => n);
    t.mock.method(freedSlots, 'sendQueuedSlots', async () => n);
    assert.deepEqual(await autoCheckOut.run({ logger }), { closed: n });
    assert.deepEqual(await freedSlotJob.run({ logger }), { sent: n });
  }
  assert.deepEqual(log, [{ closed: 2 }, { sent: 2 }]); // nothing is logged on an empty minute
});
