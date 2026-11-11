'use strict';
const { validation } = require('./errors');

/**
 * validate({ params, query, body }) -> middleware. Each value is a zod schema.
 * Parsed (coerced, unknown keys stripped) values replace req.params and req.body;
 * the parsed query is placed in req.validatedQuery (Express 5 makes req.query read-only).
 */
function validate(schemas) {
  return (req, _res, next) => {
    const fieldErrors = [];
    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part] ?? {});
      if (result.success) {
        if (part === 'query') req.validatedQuery = result.data;
        else req[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          fieldErrors.push({ in: part, field: issue.path.join('.'), message: issue.message });
        }
      }
    }
    if (fieldErrors.length) return next(validation(fieldErrors));
    next();
  };
}

module.exports = { validate };
