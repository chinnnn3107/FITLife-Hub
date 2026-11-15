'use strict';
// The retail routes (catalog, sales, inventory, reporting) use the same authentication as every other
// module: the JWT middleware of S3-15 (middleware/auth.js). `allow` is requireRole under the name used here.
const { authenticate, requireRole } = require('./auth');

module.exports = { authenticate, allow: requireRole };
