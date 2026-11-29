'use strict';
// Express handlers of /exercises: read the request, call the service, send the answer.
const exerciseService = require('./exercise.service');
const { ok, created, noContent } = require('../../shared/response');

// GET /exercises
async function listExercises(req, res) {
  const page = await exerciseService.listExercises(req.validatedQuery);
  ok(res, page.data, page.meta);
}

// GET /exercises/{exerciseId}
async function getExercise(req, res) {
  ok(res, await exerciseService.getExercise(req.params.exerciseId));
}

// POST /exercises
async function createExercise(req, res) {
  const exercise = await exerciseService.createExercise(req.body);
  created(res, exercise, '/api/v1/exercises/' + exercise.exerciseId);
}

// PATCH /exercises/{exerciseId}
async function updateExercise(req, res) {
  ok(res, await exerciseService.updateExercise(req.params.exerciseId, req.body));
}

// DELETE /exercises/{exerciseId}
async function deleteExercise(req, res) {
  await exerciseService.deleteExercise(req.params.exerciseId);
  noContent(res);
}

module.exports = { listExercises, getExercise, createExercise, updateExercise, deleteExercise };
