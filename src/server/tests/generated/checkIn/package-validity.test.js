'use strict';
const {
  assert,
  fakeTransaction,
  rejectsWith,
  dbError,
  useFakes,
  restoreFakes,
} = require('../../helpers');
const { describe, it, afterEach } = require('node:test');

// package-validity.js destructures `query` from db/unitOfWork when it loads, so we put a stable
// function on the exports first. That function hands each call to `db.query`, which every test fakes with useFakes.
const unitOfWork = require('../../../src/db/unitOfWork');
const { sql } = require('../../../src/db/pool');

const db = {
  query: async () => {
    throw new Error('db.query was not faked for this test');
  },
};
unitOfWork.query = (...args) => db.query(...args);

const { listValidPackages } = require('../../../src/modules/membership/package-validity');

function row(overrides = {}) {
  return {
    PurchasedPackageID: 11,
    PackageName: 'Gym 3 months',
    PackageType: 'Gym',
    StartDate: '2026-11-01',
    EndDate: '2027-01-29',
    State: 'Valid',
    RemainingSessions: null,
    ...overrides,
  };
}

function fakeQuery(recordset, calls = []) {
  useFakes(db, {
    query: async (ex, text, params) => {
      calls.push({ ex, text, params });
      return { recordset };
    },
  });
  return calls;
}

describe('listValidPackages', () => {
  afterEach(() => restoreFakes());

  it('UC 2.20: passes the member id as Int and the date as VarChar(10)', async () => {
    const calls = fakeQuery([]);
    await listValidPackages(null, 42, '2026-11-15');
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].params, {
      memberId: [sql.Int, 42],
      asOf: [sql.VarChar(10), '2026-11-15'],
    });
  });

  it('UC 2.20: uses the pool when the executor is null', async () => {
    const calls = fakeQuery([]);
    await listValidPackages(null, 1, '2026-11-15');
    assert.equal(calls[0].ex, null);
  });

  it('UC 2.20: runs inside the given transaction', async () => {
    const calls = fakeQuery([]);
    await fakeTransaction((tx) => listValidPackages(tx, 1, '2026-11-15'));
    assert.deepEqual(calls[0].ex, { fake: 'tx' });
  });

  it('UC 2.20: reads only valid packages of the member from fn_PurchasedPackage_State', async () => {
    const calls = fakeQuery([]);
    await listValidPackages(null, 1, '2026-11-15');
    const text = calls[0].text;
    assert.match(text, /fn_PurchasedPackage_State\(\s*CAST\(@asOf AS DATE\)\s*\)/);
    assert.match(text, /MemberID\s*=\s*@memberId/);
    assert.match(text, /IsValid\s*=\s*1/);
    assert.match(text, /ORDER BY EndDate DESC/);
  });

  it('UC 2.20: returns an empty list when the member has no valid package', async () => {
    fakeQuery([]);
    assert.deepEqual(await listValidPackages(null, 1, '2026-11-15'), []);
  });

  it('UC 2.20: maps a database row to the API shape', async () => {
    fakeQuery([row()]);
    const result = await listValidPackages(null, 1, '2026-11-15');
    assert.deepEqual(result, [
      {
        purchasedPackageId: 11,
        packageName: 'Gym 3 months',
        packageType: 'GYM',
        startDate: '2026-11-01',
        endDate: '2027-01-29',
        state: 'VALID',
        remainingSessions: null,
      },
    ]);
  });

  it('UC 2.20: turns the package type into upper case', async () => {
    fakeQuery([row({ PackageType: 'pt' }), row({ PackageType: 'Spa' })]);
    const result = await listValidPackages(null, 1, '2026-11-15');
    assert.deepEqual(result.map((p) => p.packageType), ['PT', 'SPA']);
  });

  it('UC 2.20: keeps the remaining sessions of a session-based package', async () => {
    fakeQuery([row({ PackageType: 'PT', RemainingSessions: 7 })]);
    const [p] = await listValidPackages(null, 1, '2026-11-15');
    assert.equal(p.remainingSessions, 7);
  });

  it('UC 2.20: maps the database states to the API states (API Contract, Table 7)', async () => {
    fakeQuery([
      row({ State: 'Valid' }),
      row({ State: 'Expired' }),
      row({ State: 'UsedUp' }),
    ]);
    const result = await listValidPackages(null, 1, '2026-11-15');
    assert.deepEqual(result.map((p) => p.state), ['VALID', 'EXPIRED', 'USED_UP']);
  });

  it('UC 2.20: keeps an unknown state value unchanged', async () => {
    fakeQuery([row({ State: 'Frozen' })]);
    const [p] = await listValidPackages(null, 1, '2026-11-15');
    assert.equal(p.state, 'Frozen');
  });

  it('UC 2.20: keeps the order returned by the database (latest end date first)', async () => {
    fakeQuery([
      row({ PurchasedPackageID: 2, EndDate: '2027-03-01' }),
      row({ PurchasedPackageID: 1, EndDate: '2026-12-31' }),
    ]);
    const result = await listValidPackages(null, 1, '2026-11-15');
    assert.deepEqual(result.map((p) => p.purchasedPackageId), [2, 1]);
  });

  it('UC 2.20: passes on a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    useFakes(db, {
      query: async () => {
        throw dbError(1205);
      },
    });
    await rejectsWith(listValidPackages(null, 1, '2026-11-15'), 503, 'SERVICE_UNAVAILABLE');
  });

  it('UC 2.20: passes on a SQL rule error as 409 BUSINESS_RULE_VIOLATION', async () => {
    useFakes(db, {
      query: async () => {
        throw dbError(547);
      },
    });
    await rejectsWith(listValidPackages(null, 1, '2026-11-15'), 409, 'BUSINESS_RULE_VIOLATION');
  });
});
