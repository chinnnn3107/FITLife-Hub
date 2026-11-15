'use strict';
const { Router } = require('express');

const router = Router();
router.use('/auth', require('./modules/identity/identity.routes'));
router.use(require('./modules/catalog/catalog.routes'));
router.use(require('./modules/sales/lookup.routes'));
router.use(require('./modules/sales/sales.routes'));
router.use(require('./modules/reporting/reporting.routes'));
router.use(require('./modules/inventory/inventory.routes'));

// Feature modules, mounted under /api/v1. Register each module's router here, for example:
// router.use('/auth', require('./modules/identity/identity.routes'));

// S3-18 (SCRUM-75): these routers declare full paths (/branches, /check-ins, /member-tiers, ...)
router.use(require('./modules/branch/branch.routes')); // /branches, /amenities
router.use(require('./modules/membership/check-in.routes')); // /check-ins, /branches/{id}/occupancy
router.use(require('./modules/sales/loyalty.routes')); // /member-tiers, /members/{id}/loyalty

module.exports = router;
