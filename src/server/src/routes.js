'use strict';
const { Router } = require('express');

const router = Router();

// Feature modules, mounted under /api/v1.
router.use('/auth', require('./modules/identity/identity.routes'));

module.exports = router;
