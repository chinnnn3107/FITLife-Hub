'use strict';
// Express handlers of the PT booking endpoints.
const bookingService = require('./booking.service');
const { ok, created } = require('../../shared/response');

// GET /pt-trainers
async function listTrainers(req, res) {
  ok(res, await bookingService.listTrainers(req.validatedQuery));
}

// GET /time-slots
async function listTimeSlots(req, res) {
  ok(res, await bookingService.listTimeSlots());
}

// GET /purchased-packages/{id}/available-slots
async function availableSlots(req, res) {
  ok(res, await bookingService.availableSlots(req.params.purchasedPackageId, req.validatedQuery, req.user));
}

// GET /purchased-packages/{id}/training-plan
async function getTrainingPlan(req, res) {
  ok(res, await bookingService.getTrainingPlan(req.params.purchasedPackageId, req.user));
}

// GET /purchased-packages/{id}/training-plan/file (the PDF itself)
async function downloadTrainingPlan(req, res) {
  const filePath = await bookingService.getTrainingPlanFile(req.params.purchasedPackageId, req.user);
  res.type('application/pdf');
  res.setHeader('Cache-Control', 'private, no-store');
  // The project or PLAN_UPLOAD_DIR may be below a folder that starts with a dot; send refuses those paths by default.
  res.sendFile(filePath, { dotfiles: 'allow' });
}

// PUT /purchased-packages/{id}/training-plan (multipart, field "file")
async function uploadTrainingPlan(req, res) {
  ok(res, await bookingService.uploadTrainingPlan(req.params.purchasedPackageId, req.file, req.user));
}

// POST /pt-appointments
async function book(req, res) {
  const appointment = await bookingService.book(req.body, req.user);
  created(res, appointment, req.baseUrl + '/' + appointment.appointmentId);
}

// GET /pt-appointments
async function list(req, res) {
  const result = await bookingService.list(req.validatedQuery, req.user);
  ok(res, result.data, result.meta);
}

// GET /pt-appointments/{appointmentId}
async function get(req, res) {
  ok(res, await bookingService.get(req.params.appointmentId, req.user));
}

// POST /pt-appointments/{appointmentId}/cancel
async function cancel(req, res) {
  ok(res, await bookingService.cancel(req.params.appointmentId, req.user));
}

// POST /pt-appointments/{appointmentId}/absence
async function recordAbsence(req, res) {
  ok(res, await bookingService.recordAbsence(req.params.appointmentId, req.body.absentParty, req.user));
}

// POST /pt-appointments/{appointmentId}/complete
async function complete(req, res) {
  ok(res, await bookingService.complete(req.params.appointmentId, req.body.note, req.user));
}

// POST /pt-appointments/{appointmentId}/rating
async function rate(req, res) {
  created(res, await bookingService.rate(req.params.appointmentId, req.body.rating, req.user));
}

// GET /pt-ratings
async function listRatings(req, res) {
  const result = await bookingService.listRatings(req.validatedQuery, req.user);
  ok(res, result.data, result.meta);
}

// POST /pt-booking-requests
async function createRequest(req, res) {
  const request = await bookingService.createRequest(req.body, req.user);
  created(res, request, req.baseUrl + '/' + request.requestId);
}

// GET /pt-booking-requests
async function listRequests(req, res) {
  const result = await bookingService.listRequests(req.validatedQuery, req.user);
  ok(res, result.data, result.meta);
}

// POST /pt-booking-requests/{requestId}/close
async function closeRequest(req, res) {
  ok(res, await bookingService.closeRequest(req.params.requestId, req.user));
}

module.exports = {
  listTrainers,
  listTimeSlots,
  availableSlots,
  getTrainingPlan,
  downloadTrainingPlan,
  uploadTrainingPlan,
  book,
  list,
  get,
  cancel,
  recordAbsence,
  complete,
  rate,
  listRatings,
  createRequest,
  listRequests,
  closeRequest,
};
