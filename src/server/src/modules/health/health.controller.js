'use strict';
const service = require('./health.service');

async function get(req, res) {
  const { ok, body } = await service.check();
  if (!ok) req.log.error('Health check: database unreachable');
  res.status(ok ? 200 : 503).json(body);
}

module.exports = { get };
