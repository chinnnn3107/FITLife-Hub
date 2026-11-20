'use strict';
// Express handlers of the group class endpoints (API Contract v1.2, Table 25).
const service = require('./groupClass.service');
const { ok, created, noContent } = require('../../shared/response');

// ---- /group-class-categories ----
async function listCategories(req, res) {
  ok(res, await service.listCategories());
}
async function createCategory(req, res) {
  const category = await service.createCategory(req.body);
  created(res, category, req.baseUrl + '/' + category.groupClassCategoryId);
}
async function renameCategory(req, res) {
  ok(res, await service.renameCategory(req.params.categoryId, req.body));
}
async function deleteCategory(req, res) {
  await service.deleteCategory(req.params.categoryId);
  noContent(res);
}

// ---- /group-classes ----
async function createClass(req, res) {
  const groupClass = await service.createClass(req.body);
  created(res, groupClass, req.baseUrl + '/' + groupClass.groupClassId);
}
async function updateClass(req, res) {
  ok(res, await service.updateClass(req.params.groupClassId, req.body));
}
async function deleteClass(req, res) {
  await service.deleteClass(req.params.groupClassId);
  noContent(res);
}

// ---- /group-sessions ----
async function listSessions(req, res) {
  const result = await service.listSessions(req.validatedQuery, req.user);
  ok(res, result.data, result.meta);
}
async function getSession(req, res) {
  ok(res, await service.getSession(req.params.groupSessionId, req.user));
}
async function createSession(req, res) {
  const session = await service.createSession(req.body, req.user);
  created(res, session, req.baseUrl + '/' + session.groupSessionId);
}
async function reassign(req, res) {
  ok(res, await service.reassign(req.params.groupSessionId, req.body, req.user));
}
async function cancelSession(req, res) {
  ok(res, await service.cancelSession(req.params.groupSessionId, req.user));
}
async function completeSession(req, res) {
  ok(res, await service.completeSession(req.params.groupSessionId, req.user));
}
async function register(req, res) {
  created(res, await service.register(req.params.groupSessionId, req.body, req.user));
}
async function cancelRegistration(req, res) {
  ok(res, await service.cancelRegistration(req.params.groupSessionId, req.body, req.user));
}

module.exports = {
  listCategories,
  createCategory,
  renameCategory,
  deleteCategory,
  createClass,
  updateClass,
  deleteClass,
  listSessions,
  getSession,
  createSession,
  reassign,
  cancelSession,
  completeSession,
  register,
  cancelRegistration,
};
