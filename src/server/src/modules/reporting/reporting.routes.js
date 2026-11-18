'use strict';
// Endpoints of the revenue reports (API Contract v1.2, Tables 20 and 23).
const { Router } = require('express');
const schemas = require('../../shared/salesSchemas');
const { authenticate, allow } = require('../../middleware/authenticate');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../shared/response');
const reportingService = require('./reporting.service');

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

module.exports = router;
