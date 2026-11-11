'use strict';
/** Success envelope: { data, meta? }. Errors use { error: { code, message, fieldErrors?, requestId } }. */
const ok = (res, data, meta) => res.status(200).json(meta ? { data, meta } : { data });
const created = (res, data) => res.status(201).json({ data });
const noContent = (res) => res.status(204).end();

module.exports = { ok, created, noContent };
