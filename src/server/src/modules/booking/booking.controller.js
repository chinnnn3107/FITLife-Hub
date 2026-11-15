'use strict';
const service = require('./booking.service');
const { ok, created } = require('../../shared/response');

const id = (req) => req.params.appointmentId;

module.exports = {
  async listTrainers(req, res) {
    ok(res, await service.listTrainers(req.validatedQuery, req.user));
  },
  async availableSlots(req, res) {
    ok(res, await service.availableSlots(req.params.purchasedPackageId, req.validatedQuery.date, req.user));
  },
  async previewReassignment(req, res) {
    ok(res, await service.previewReassignment(req.params.purchasedPackageId, req.body.trainerId, req.user));
  },
  async reassignTrainer(req, res) {
    ok(res, await service.reassignTrainer(req.params.purchasedPackageId, req.body.trainerId, req.user));
  },
  async book(req, res) {
    const a = await service.book(req.body, req.user);
    created(res, a, `${req.baseUrl}/${a.appointmentId}`);
  },
  async list(req, res) {
    const { data, meta } = await service.list(req.validatedQuery, req.user);
    ok(res, data, meta);
  },
  async get(req, res) {
    ok(res, await service.get(id(req), req.user));
  },
  async cancel(req, res) {
    ok(res, await service.cancel(id(req), req.user));
  },
  async noShow(req, res) {
    ok(res, await service.noShow(id(req), req.body.absentParty, req.user));
  },
  async complete(req, res) {
    ok(res, await service.complete(id(req), req.user));
  },
  async rate(req, res) {
    created(res, await service.rate(id(req), req.body.rating, req.user));
  },
  async listRatings(req, res) {
    const { data, meta } = await service.listRatings(req.validatedQuery, req.user);
    ok(res, data, meta);
  },
};
