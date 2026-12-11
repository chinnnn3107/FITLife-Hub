'use strict';
/**
 * S5-05 (SCRUM-114): UC 2.41, the loyalty year close, against a real SQL Server.
 * The S4-11D cases TC-UC2.41-01 to TC-UC2.41-08 were Blocked because they need the server date moved to
 * 01/01/2027. Here the date is given to the code instead: sp_CreateInvoice takes @IssuedAt and the job service
 * (closeLoyaltyYear) reads shared/clock.js, which the test sets. The server clock is never changed.
 *
 * Creates its own database FITLifeLoyalty_Test_<pid>_<timestamp> from src/database and drops it at the end
 * (the login needs CREATE DATABASE). Run from src/server:
 *   $env:SQL_TEST_ENABLED = '1'; npm run test:sql
 */
const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createMember, issueInvoice } = require('./fitlife/fixtures');

const TIER = { Silver: 1, Gold: 2, Platinum: 3 };

test('UC 2.41 loyalty year close on a real database (TC-UC2.41-01 to 08)', { skip: process.env.SQL_TEST_ENABLED !== '1', timeout: 180000 }, async (t) => {
  process.env.LOG_LEVEL ??= 'error';
  require('dotenv').config({ quiet: true });
  process.env.JWT_SECRET = require('node:crypto').randomBytes(48).toString('hex');
  process.env.SCHEDULER_ENABLED = 'false';
  const database = `FITLifeLoyalty_Test_${process.pid}_${Date.now()}`;
  process.env.DB_NAME = database;
  const env = require('../../src/config/env');
  const sql = require('mssql');
  const config = {
    server: env.db.server, port: env.db.port, user: env.db.user, password: env.db.password,
    options: { encrypt: env.db.encrypt, trustServerCertificate: env.db.trustServerCertificate, instanceName: env.db.instanceName, enableArithAbort: true, useUTC: false },
    requestTimeout: 30000,
  };
  const master = await new sql.ConnectionPool({ ...config, database: 'master' }).connect();
  let owned = false;
  let pool;
  try {
    assert.match(database, /^FITLifeLoyalty_Test_\d+_\d+$/);
    await master.request().query(`CREATE DATABASE [${database}]`);
    owned = true;
    pool = await new sql.ConnectionPool({ ...config, database }).connect();
    const dbRoot = path.resolve(__dirname, '../../../database');
    for (const folder of ['schema', 'triggers', 'views', 'procedures', 'seed']) {
      for (const file of (await fs.readdir(path.join(dbRoot, folder))).filter((x) => x.endsWith('.sql')).sort()) {
        const source = (await fs.readFile(path.join(dbRoot, folder, file), 'utf8')).replace(/^﻿/, '').replace(/USE FITLifeDB;/g, `USE [${database}];`);
        for (const [index, batch] of source.split(/^\s*GO\s*$/gim).entries()) {
          if (!batch.trim()) continue;
          try {
            await pool.request().batch(batch);
          } catch (error) {
            throw new Error(`${folder}/${file}, batch ${index + 1}: ${error.message}`, { cause: error });
          }
        }
      }
    }

    const clock = require('../../src/shared/clock');
    const loyaltyService = require('../../src/modules/sales/loyalty.service');
    const setNow = (iso) => {
      mock.restoreAll();
      mock.method(clock, 'now', () => new Date(iso));
    };

    // Members LY-1 .. LY-10 of the S4-11D script, in points year 2026.
    const setLoyalty = (memberId, tierId, points, year = 2026) =>
      pool.request().input('m', memberId).input('t', tierId).input('p', points).input('y', year)
        .query('UPDATE dbo.MEMBER SET TierID = @t, LoyaltyPoints = @p, PointsYear = @y WHERE MemberID = @m');
    const read = async (memberId) =>
      (await pool.request().input('m', memberId).query('SELECT TierID, LoyaltyPoints, PointsYear FROM dbo.MEMBER WHERE MemberID = @m')).recordset[0];
    const ly = {};
    const setup = {
      1: [TIER.Silver, 99], 2: [TIER.Silver, 100], 3: [TIER.Silver, 299], 4: [TIER.Silver, 300],
      5: [TIER.Gold, 150], 6: [TIER.Gold, 80], 7: [TIER.Silver, 320], 8: [TIER.Silver, 0], 9: [TIER.Gold, 0], 10: [TIER.Silver, 140],
    };
    for (const [n, [tier, points]] of Object.entries(setup)) {
      ly[n] = await createMember(pool, 410 + Number(n), '2026-06-01');
      await setLoyalty(ly[n], tier, points);
    }
    // Every member starts in points year 2026, as on 31/12/2026.
    await pool.request().query('UPDATE dbo.MEMBER SET PointsYear = 2026 WHERE PointsYear <> 2026');

    await t.test('TC-UC2.41-01 on 31/12/2026 nobody is processed', async () => {
      setNow('2026-12-31T23:59:00');
      const before = (await pool.request().query('SELECT COUNT(*) AS N FROM dbo.MEMBER WHERE PointsYear = 2026')).recordset[0].N;
      assert.deepEqual(await loyaltyService.closeLoyaltyYear(), { year: 2026, processed: 0 });
      assert.equal((await pool.request().query('SELECT COUNT(*) AS N FROM dbo.MEMBER WHERE PointsYear = 2026')).recordset[0].N, before);
    });

    await t.test('TC-UC2.41-02 an invoice on 01/01/2027 00:01 applies the year close to the member first (AF1)', async () => {
      const invoice = await issueInvoice(pool, { date: '2027-01-01', member: ly[10], packages: [1] });
      const row = (await pool.request().input('i', invoice.InvoiceID).query('SELECT TierDiscountPercent, TotalAmount FROM dbo.INVOICE WHERE InvoiceID = @i')).recordset[0];
      assert.equal(row.TierDiscountPercent, 5, 'Gold discount from the 140 points of 2026');
      const m = await read(ly[10]);
      assert.equal(m.TierID, TIER.Gold);
      assert.equal(m.PointsYear, 2027);
      assert.equal(m.LoyaltyPoints, Math.floor(Number(row.TotalAmount) / 100000), 'only the points of the new invoice, not 140 + new');
    });

    let firstRun;
    let pointsOf2027 = 0;
    await t.test('TC-UC2.41-03 the job of 01/01/2027 sets the tiers and resets the points (basic flow)', async () => {
      setNow('2027-01-01T00:05:00');
      const pending = (await pool.request().query('SELECT COUNT(*) AS N FROM dbo.MEMBER WHERE PointsYear < 2027')).recordset[0].N;
      firstRun = await loyaltyService.closeLoyaltyYear();
      assert.deepEqual(firstRun, { year: 2027, processed: pending }, 'LY-10 was already closed by its invoice');
      const left = (await pool.request().input('m', ly[10]).query('SELECT COUNT(*) AS N FROM dbo.MEMBER WHERE MemberID <> @m AND (PointsYear <> 2027 OR LoyaltyPoints <> 0)')).recordset[0].N;
      assert.equal(left, 0, 'every member has points year 2027 and 0 points');
    });

    await t.test('TC-UC2.41-04 tier boundaries 99 / 100 / 299 / 300', async () => {
      assert.equal((await read(ly[1])).TierID, TIER.Silver);
      assert.equal((await read(ly[2])).TierID, TIER.Gold);
      assert.equal((await read(ly[3])).TierID, TIER.Gold);
      assert.equal((await read(ly[4])).TierID, TIER.Platinum);
    });

    await t.test('TC-UC2.41-05 tier kept, lowered and raised', async () => {
      assert.equal((await read(ly[5])).TierID, TIER.Gold);
      assert.equal((await read(ly[6])).TierID, TIER.Silver);
      assert.equal((await read(ly[7])).TierID, TIER.Platinum);
    });

    await t.test('TC-UC2.41-06 members with no points get the lowest tier', async () => {
      for (const n of [8, 9]) {
        const m = await read(ly[n]);
        assert.deepEqual([m.TierID, m.LoyaltyPoints, m.PointsYear], [TIER.Silver, 0, 2027]);
      }
    });

    await t.test('TC-UC2.41-07 a second run processes nobody and keeps the new points (AF2)', async () => {
      const invoice = await issueInvoice(pool, { date: '2027-01-01', member: ly[2], packages: [1] });
      const points = Math.floor(Number(invoice.TotalAmount) / 100000);
      pointsOf2027 = points;
      assert.deepEqual(await loyaltyService.closeLoyaltyYear(), { year: 2027, processed: 0 });
      const m = await read(ly[2]);
      assert.deepEqual([m.TierID, m.LoyaltyPoints], [TIER.Gold, points]);
    });

    await t.test('TC-UC2.41-08 on 01/01/2028 the 2027 points decide the tier', async () => {
      setNow('2028-01-01T00:05:00');
      const result = await loyaltyService.closeLoyaltyYear();
      assert.equal(result.year, 2028);
      assert.ok(result.processed > 0);
      const m = await read(ly[2]);
      assert.deepEqual([m.LoyaltyPoints, m.PointsYear], [0, 2028]);
      const expected = pointsOf2027 >= 300 ? TIER.Platinum : pointsOf2027 >= 100 ? TIER.Gold : TIER.Silver;
      assert.equal(m.TierID, expected, `tier from the ${pointsOf2027} points of 2027`);
      assert.deepEqual(await loyaltyService.closeLoyaltyYear(), { year: 2028, processed: 0 }, 'a retry after success changes nothing');
    });
  } finally {
    mock.restoreAll();
    try {
      await require('../../src/db/pool').closePool();
    } catch {
      /* the pool may never have opened */
    }
    if (pool) await pool.close();
    if (owned) await master.request().query(`ALTER DATABASE [${database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [${database}]`);
    await master.close();
  }
});
