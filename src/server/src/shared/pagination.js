'use strict';
// Paging of lists: ?page=1&pageSize=20 (API Contract, Section 2.6).
const { z } = require('zod');

// Query rules of every paged list: page (default 1), pageSize (default 20, at most 100).
// Add more fields with pageQuery.extend({ ... }).
const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

// The SQL OFFSET and FETCH values: page 3 of 20 rows skips 40 rows.
function offsetOf(pageInfo) {
  return {
    offset: (pageInfo.page - 1) * pageInfo.pageSize,
    limit: pageInfo.pageSize,
  };
}

// The "meta" part of a paged answer.
function buildMeta(pageInfo, totalItems) {
  return {
    page: pageInfo.page,
    pageSize: pageInfo.pageSize,
    totalItems: totalItems,
    totalPages: Math.max(1, Math.ceil(totalItems / pageInfo.pageSize)),
  };
}

module.exports = { pageQuery, offsetOf, buildMeta };
