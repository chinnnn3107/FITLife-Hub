'use strict';
// GET /members: member search of the desk (API Contract v1.2, Table 15).
// A PT package has no assigned PT (PKG-07), so the checkout needs no list of trainers.
const { Router } = require('express');
const lookupRepository = require('./lookup.repository');
const { ok } = require('../../shared/response');
const { authenticate, allow } = require('../../middleware/authenticate');
const { validate } = require('../../middleware/validate');
const { pageMeta } = require('../../shared/salesUtils');
const schemas = require('../../shared/salesSchemas');

const router = Router();

const memberQuery = schemas.z.object({
  ...schemas.page,
  phone: schemas.z.string().max(15).optional(),
  memberId: schemas.id.optional(),
  q: schemas.z.string().max(100).optional(),
});

async function findMembers(req, res) {
  const filters = req.validatedQuery;
  const result = await lookupRepository.members(filters, { deskProfile: req.user.role === 'RECEPTIONIST' });
  ok(res, result.data, pageMeta(filters.page, filters.pageSize, result.total));
}

router.get('/members', authenticate, allow('RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN'), validate({ query: memberQuery }), findMembers);

module.exports = router;
