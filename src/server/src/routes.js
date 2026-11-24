'use strict';
const { Router } = require('express');

const router = Router();

// Feature modules, mounted under /api/v1. The first router that matches a path answers it, so each
// path belongs to ONE module: /branches to S3-18, /packages to S3-16, the retail paths to S3-17.
const identity = require('./modules/identity/identity.routes');
router.use('/auth', identity.auth);
router.use('/accounts', identity.accounts); // lock / unlock (UC 2.5, UC 2.25)

// S3-15: employees, transfer, termination, salary, PT commissions (UC 2.1, 2.25, 2.27, 2.28, 2.29, 2.37)
const staff = require('./modules/staff/staff.routes');
router.use('/employees', staff.employees);
router.use('/salary-report', staff.salaryReport);
router.use('/pt-commissions', staff.ptCommissions);

// S3-15: work shifts and work schedules (UC 2.16, 2.24, 2.26)
const workSchedule = require('./modules/workSchedule/workSchedule.routes');
router.use('/work-shifts', workSchedule.shifts);
router.use('/work-schedules', workSchedule.schedules);

// S3-15: exercise library (UC 2.52, 2.53)
router.use('/exercises', require('./modules/exercise/exercise.routes'));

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
router.use('/pt-booking-requests', booking.requests);
router.use('/time-slots', booking.timeSlots);

// S4-02: group classes (categories, classes, sessions, registrations)
const groupClass = require('./modules/groupClass/groupClass.routes');
router.use('/group-class-categories', groupClass.categories);
router.use('/group-classes', groupClass.classes);
router.use('/group-sessions', groupClass.sessions);

// S3-17 (SCRUM-74): retail catalog (products, variants, package images), POS lookups, invoices, revenue, inventory.
// Each router authenticates only its own paths, so it never answers for a path of another module.
router.use(require('./modules/catalog/catalog.routes'));
router.use(require('./modules/sales/lookup.routes'));
router.use(require('./modules/sales/sales.routes'));
router.use(require('./modules/reporting/reporting.routes'));
router.use(require('./modules/inventory/inventory.routes'));

module.exports = router;
