'use strict';
/** Success envelope (API Contract): { data } or { data, meta } for paged lists. Errors: { error: {...} }. */
const ok = (res, data, meta) => res.status(200).json(meta ? { data, meta } : { data });
const created = (res, data, location) => {
  if (location) res.setHeader('Location', location);
  return res.status(201).json({ data });
};
const noContent = (res) => res.status(204).end();

module.exports = { ok, created, noContent };
