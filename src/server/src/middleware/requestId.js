"use strict";
// Gives every request an id (header X-Request-Id). The id is written in the log and in every error answer.
const { randomUUID } = require("node:crypto");

function requestId(req, res, next) {
  let id = req.headers["x-request-id"];
  if (!id) id = randomUUID();
  req.id = id;
  res.setHeader("X-Request-Id", id);
  next();
}

module.exports = requestId;
