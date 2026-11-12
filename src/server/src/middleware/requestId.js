'use strict';
const { randomUUID } = require('node:crypto');

module.exports = (req, res, next) => {
  req.id = req.headers['x-request-id'] || randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
};
