'use strict';
// Endpoints of the revenue reports (API Contract v1.2, Tables 20 and 23).
const { Router } = require('express');
const schemas = require('../../shared/salesSchemas');
const { authenticate, allow } = require('../../middleware/authenticate');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../shared/response');
const reportingService = require('./reporting.service');
const analytics = require('./analytics.repository');
const { pageMeta } = require('../../shared/salesUtils');

const router = Router();
const z = schemas.z;

const dailyParams = z.object({ branchId: schemas.id });
const dailyQuery = z.object({ date: schemas.date.optional() });
const topPackagesQuery = z.object({
  months: z.coerce.number().int().min(1).max(120).default(6),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

// GET /branches/{branchId}/daily-revenue
async function dailyRevenue(req, res) {
  ok(res, await reportingService.daily(req.user, req.params.branchId, req.validatedQuery.date));
}

// GET /reports/revenue
async function revenue(req, res) {
  ok(res, await reportingService.revenue(req.user, req.validatedQuery));
}

// GET /reports/revenue/branch-comparison
async function branchComparison(req, res) {
  ok(res, await reportingService.comparison(req.user, req.validatedQuery));
}

// GET /reports/best-sellers
async function bestSellers(req, res) {
  ok(res, await reportingService.bestSellers(req.user, req.validatedQuery));
}

// GET /reports/top-packages
async function topPackages(req, res) {
  ok(res, await reportingService.topPackages(req.user, req.validatedQuery));
}

router.get('/branches/:branchId/daily-revenue', authenticate, allow('RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN'), validate({ params: dailyParams, query: dailyQuery }), dailyRevenue);

// Every /reports endpoint is for the Branch Manager and the Admin.
router.use('/reports', authenticate, allow('BRANCH_MANAGER', 'ADMIN'));
router.get('/reports/revenue', validate({ query: schemas.reportQuery }), revenue);
router.get('/reports/revenue/branch-comparison', allow('ADMIN'), validate({ query: schemas.reportQuery }), branchComparison);
router.get('/reports/best-sellers', validate({ query: schemas.reportQuery }), bestSellers);
router.get('/reports/top-packages', allow('ADMIN'), validate({ query: topPackagesQuery }), topPackages);

const analyticsQuery = schemas.reportQuery.pick({ branchId: true, from: true, to: true });
for (const [path, run] of Object.entries({
  'membership-growth': analytics.growth,
  occupancy: analytics.occupancy,
  'pt-utilisation': analytics.utilisation,
  'booking-demand': analytics.demand,
  'group-fill-rate': analytics.groupFill,
  'pt-ratings': analytics.ratings,
})) {
  router.get('/reports/' + path, validate({ query: analyticsQuery }), async (req, res) => {
    ok(res, await run(reportingService.filters(req.user, req.validatedQuery)));
  });
}

const retentionQuery = z.object({
  ...schemas.page,
  branchId: schemas.id.optional(),
  endsWithinDays: z.coerce.number().int().nonnegative().max(3650).default(30),
  inactiveDays: z.coerce.number().int().positive().max(3650).default(30),
});
router.get('/reports/retention', validate({ query: retentionQuery }), async (req, res) => {
  const options = req.validatedQuery;
  const scope = reportingService.filters(req.user, { branchId: options.branchId });
  const { items, total } = await analytics.retention(scope, options);
  ok(res, items, pageMeta(options.page, options.pageSize, total));
});
router.get('/reports/tier-distribution', allow('ADMIN'), async (_req, res) => {
  ok(res, await analytics.tiers());
});

module.exports = router;
