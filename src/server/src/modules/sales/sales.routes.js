'use strict';
// Endpoints of POS & Invoice (API Contract v1.2, Table 20; UC 2.31, UC 2.32).
const { Router } = require('express');
const schemas = require('../../shared/salesSchemas');
const { authenticate, allow } = require('../../middleware/authenticate');
const { validate } = require('../../middleware/validate');
const { ok, created } = require('../../shared/response');
const { pageMeta } = require('../../shared/salesUtils');
const salesService = require('./sales.service');
const salesRepository = require('./sales.repository');
const reportingService = require('../reporting/reporting.service');
const idempotency = require('./idempotency');

const router = Router();
const invoiceIdParams = schemas.z.object({ invoiceId: schemas.id });

// POST /invoices/preview
async function previewInvoice(req, res) {
  const draft = await salesService.preview(req.user, req.body);
  ok(res, draft);
}

// POST /invoices (header Idempotency-Key is required)
async function createInvoice(req, res) {
  const key = req.get('Idempotency-Key');
  // The same key and body twice give the same answer and only one invoice.
  const result = await idempotency.runOnce(req.user.accountId, key, req.body, function () {
    return salesService.checkout(req.user, req.body);
  });
  created(res, result, '/api/v1/invoices/' + result.invoice.invoiceId);
}

// GET /invoices
async function listInvoices(req, res) {
  const query = req.validatedQuery;
  // The same branch and date rules as the reports: REC today at their branch, BM their branch, ADM all.
  const scopeFilters = reportingService.filters(req.user, query);
  const result = await salesRepository.list(null, { ...query, ...scopeFilters });
  ok(res, result.data, pageMeta(query.page, query.pageSize, result.total));
}

// GET /invoices/{invoiceId}
async function getInvoice(req, res) {
  const invoice = await salesService.detail(req.user, req.params.invoiceId);
  ok(res, invoice);
}

router.use('/invoices', authenticate);
router.post('/invoices/preview', allow('RECEPTIONIST'), validate({ body: schemas.preview }), previewInvoice);
router.post('/invoices', allow('RECEPTIONIST'), validate({ body: schemas.checkout }), createInvoice);
router.get('/invoices', allow('RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN'), validate({ query: schemas.invoiceQuery }), listInvoices);
router.get('/invoices/:invoiceId', allow('RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN'), validate({ params: invoiceIdParams }), getInvoice);

module.exports = router;
