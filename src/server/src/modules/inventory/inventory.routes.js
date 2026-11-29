'use strict';
// Endpoints of the branch stock (API Contract v1.2, Table 22; UC 2.30).
const { Router } = require('express');
const schemas = require('../../shared/salesSchemas');
const { validate } = require('../../middleware/validate');
const { authenticate, allow } = require('../../middleware/authenticate');
const { scope, pageMeta } = require('../../shared/salesUtils');
const { ok } = require('../../shared/response');
const inventoryRepository = require('./inventory.repository');
const inventoryService = require('./inventory.service');

const router = Router();
const z = schemas.z;

const params = z.object({ branchId: schemas.id, variantId: schemas.id.optional() });
const quantity = z.number().int().min(0).max(2147483647);
const restockBody = z.object({
  quantity: quantity.refine((n) => n > 0),
  minimumQuantity: quantity.optional(),
});
const correctBody = z.object({ quantityOnHand: quantity, minimumQuantity: quantity });

// GET /branches/{branchId}/inventory
async function listStock(req, res) {
  const filters = req.validatedQuery;
  scope(req.user, req.params.branchId);
  const result = await inventoryRepository.list(null, req.params.branchId, filters);
  ok(res, result.data, pageMeta(filters.page, filters.pageSize, result.total));
}

// POST /branches/{branchId}/inventory/{variantId}/restock
async function restock(req, res) {
  const result = await inventoryService.change(req.user, req.params.branchId, req.params.variantId, req.body, true);
  ok(res, result);
}

// PUT /branches/{branchId}/inventory/{variantId}
async function correctStock(req, res) {
  const result = await inventoryService.change(req.user, req.params.branchId, req.params.variantId, req.body, false);
  ok(res, result);
}

router.use('/branches/:branchId/inventory', authenticate);
router.get('/branches/:branchId/inventory', allow('RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN'), validate({ params: params, query: schemas.list }), listStock);
router.post('/branches/:branchId/inventory/:variantId/restock', allow('BRANCH_MANAGER', 'ADMIN'), validate({ params: params, body: restockBody }), restock);
router.put('/branches/:branchId/inventory/:variantId', allow('BRANCH_MANAGER', 'ADMIN'), validate({ params: params, body: correctBody }), correctStock);

module.exports = router;
