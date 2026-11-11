'use strict';
const { sql, getPool } = require('../config/db');
const { mapDbError } = require('./dbErrors');

/**
 * Runs `work(tx)` in one SQL transaction: commit on success, rollback on any error.
 * Repositories receive `tx` as their executor (or null to use the pool), see query().
 *
 *   await withTransaction(async (tx) => {
 *     const id = await invoiceRepo.insert(tx, data);
 *     await stockRepo.decrease(tx, items);
 *     return id;
 *   }, { isolation: 'SERIALIZABLE' });
 */
async function withTransaction(work, { isolation = 'READ_COMMITTED' } = {}) {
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
    throw mapDbError(err) || err;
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
    else request.input(name, p);
  }
  try {
    return await request.query(text);
  } catch (err) {
    throw mapDbError(err) || err;
  }
}

module.exports = { withTransaction, query };
