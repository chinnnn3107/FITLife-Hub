"use strict";
// Success answers of the API (API Contract, Section 2.5):
//   { data }            one resource or a short list
//   { data, meta }      one page of a longer list
// Errors are sent by middleware/errorHandler.js as { error: {...} }.

// 200 OK
function ok(res, data, meta) {
  if (meta) return res.status(200).json({ data: data, meta: meta });
  return res.status(200).json({ data: data });
}

// 201 Created. location is the URL of the new resource (optional).
function created(res, data, location) {
  if (location) res.setHeader("Location", location);
  return res.status(201).json({ data: data });
}

// 204 No Content
function noContent(res) {
  return res.status(204).end();
}

module.exports = { ok, created, noContent };
