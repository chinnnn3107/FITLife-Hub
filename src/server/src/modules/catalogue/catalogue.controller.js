'use strict';
// Express handlers of the packages (/packages).
const catalogueService = require('./catalogue.service');
const { ok, created } = require('../../shared/response');

// GET /packages
async function listPackages(req, res) {
  const packages = await catalogueService.list(req.validatedQuery, req.user);
  ok(res, packages);
}

// GET /packages/{packageId}
async function getPackage(req, res) {
  const pkg = await catalogueService.get(req.params.packageId, req.user);
  ok(res, pkg);
}

// POST /packages
async function createPackage(req, res) {
  const pkg = await catalogueService.create(req.body);
  created(res, pkg, req.baseUrl + '/' + pkg.packageId);
}

// PATCH /packages/{packageId}
async function updatePackage(req, res) {
  const pkg = await catalogueService.update(req.params.packageId, req.body);
  ok(res, pkg);
}

module.exports = { listPackages, getPackage, createPackage, updatePackage };
