'use strict';
const { query } = require('../../shared/unitOfWork');

async function ping() {
  const r = await query(null, 'SELECT DB_NAME() AS databaseName, SYSDATETIME() AS serverTime');
  return r.recordset[0];
}

module.exports = { ping };
