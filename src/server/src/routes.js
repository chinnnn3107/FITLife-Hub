'use strict';
const { Router } = require('express');

const router = Router();
router.use('/auth', require('./modules/identity/identity.routes'));
router.use(require('./modules/catalog/catalog.routes'));
router.use(require('./modules/sales/lookup.routes'));
router.use(require('./modules/sales/sales.routes'));
router.use(require('./modules/reporting/reporting.routes'));
router.use(require('./modules/inventory/inventory.routes'));

// Feature modules, mounted under /api/v1.
router.use('/auth', require('./modules/identity/identity.routes'));

// S3-18 (SCRUM-75): these routers declare full paths (/branches, /check-ins, /member-tiers, ...)
router.use(require('./modules/branch/branch.routes')); // /branches, /amenities
router.use(require('./modules/membership/check-in.routes')); // /check-ins, /branches/{id}/occupancy
router.use(require('./modules/sales/loyalty.routes')); // /member-tiers, /members/{id}/loyalty

// S3-16: packages, purchased packages, PT booking
const membership = require('./modules/membership/membership.routes');
const booking = require('./modules/booking/booking.routes');

router.use('/packages', require('./modules/catalogue/catalogue.routes'));
router.use('/members', membership.members);
router.use('/purchased-packages', membership.purchasedPackages, booking.purchasedPackages);
router.use('/pt-trainers', booking.trainers);
router.use('/pt-appointments', booking.appointments);
router.use('/pt-ratings', booking.ratings);

module.exports = router;
