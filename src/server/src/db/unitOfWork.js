'use strict';
const { sql, getPool } = require('./pool');
const { mapDbError, isDeadlock } = require('../shared/dbErrors');

/**
 * Runs `work(tx)` in one SQL transaction: commit on success, rollback on any error.
 * Repositories receive `tx` as their executor (or null to use the pool), see query().
 * A transaction chosen as a deadlock victim is retried once, then fails with 503 (API Contract, Section 5).
 *
 *   await withTransaction(async (tx) => {
 *     const id = await invoiceRepo.insert(tx, data);
 *     await stockRepo.decrease(tx, items);
 *     return id;
 *   }, { isolation: 'SERIALIZABLE' });
 *
 * `work` may run twice after a deadlock, so keep it free of side effects outside the database.
 */
async function withTransaction(work, { isolation = 'READ_COMMITTED' } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    const pool = await getPool();
    const tx = new sql.Transaction(pool);
    await tx.begin(sql.ISOLATION_LEVEL[isolation]);
    try {
      const result = await work(tx);
      await tx.commit();
      return result;
    } catch (err) {
      try {
        await tx.rollback();
      } catch (_) {
        // already rolled back by the server (e.g. a trigger's ROLLBACK + THROW)
      }
      if (isDeadlock(err) && attempt < 2) continue;
      throw mapDbError(err) || err;
    }
  }
}

/**
 * Runs a parameterised query. `executor` is a Transaction (inside withTransaction) or null (pool).
 * `params` = { name: value } or { name: [sql.Type, value] }. Always use parameters, never string concatenation.
 */
async function query(executor, text, params = {}) {
  const target = executor || (await getPool());
  const request = new sql.Request(target);
  for (const [name, p] of Object.entries(params)) {
    if (Array.isArray(p)) request.input(name, p[0], p[1]);
    else if (typeof p === 'number' && Number.isSafeInteger(p) && (p > 2147483647 || p < -2147483648)) request.input(name, sql.BigInt, p);
    else request.input(name, p);
  }
  try {
    return await request.query(text);
  } catch (err) {
    if (isDeadlock(err)) throw err; // withTransaction must see the SQL number to retry
    throw mapDbError(err) || err;
  }
}

module.exports = { withTransaction, query };
