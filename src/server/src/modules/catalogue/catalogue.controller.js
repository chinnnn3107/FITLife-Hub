'use strict';
const service = require('./catalogue.service');
const { ok, created } = require('../../shared/response');

async function listPackages(req, res) {
  ok(res, await service.list(req.validatedQuery, req.user));
}

async function getPackage(req, res) {
  ok(res, await service.get(req.params.packageId, req.user));
}

async function createPackage(req, res) {
  const pkg = await service.create(req.body);
  created(res, pkg, `${req.baseUrl}/${pkg.packageId}`);
}

async function updatePackage(req, res) {
  ok(res, await service.update(req.params.packageId, req.body));
}

module.exports = { listPackages, getPackage, createPackage, updatePackage };
