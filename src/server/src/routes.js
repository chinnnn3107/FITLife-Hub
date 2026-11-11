'use strict';
const { Router } = require('express');

const router = Router();

// Each feature module exposes its own router. Register new modules here, for example:
// router.use('/auth', require('./modules/identity/auth.routes'));
router.use('/health', require('./modules/health/health.routes'));

module.exports = router;
