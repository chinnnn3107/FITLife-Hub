'use strict';
const { z } = require('zod');

/** Query schema for every paged list: page (default 1), pageSize (default 20, max 100). Merge with .extend(). */
const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** SQL OFFSET/FETCH values from a validated page query. */
const offsetOf = ({ page, pageSize }) => ({ offset: (page - 1) * pageSize, limit: pageSize });

/** The `meta` object of a paged response. */
const buildMeta = ({ page, pageSize }, totalItems) => ({
  page,
  pageSize,
  totalItems,
  totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
});

module.exports = { pageQuery, offsetOf, buildMeta };
