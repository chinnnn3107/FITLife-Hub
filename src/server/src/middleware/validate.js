'use strict';
const { validation } = require('../shared/errors');

const CODE_BY_ZOD = {
  invalid_type: 'INVALID_TYPE',
  invalid_format: 'INVALID_FORMAT',
  too_small: 'OUT_OF_RANGE',
  too_big: 'OUT_OF_RANGE',
  invalid_value: 'INVALID_VALUE',
};

/**
 * validate({ params, query, body }) -> middleware. Each value is a zod schema.
 * Parsed (coerced, unknown keys stripped) values replace req.params and req.body;
 * the parsed query goes to req.validatedQuery (Express 5 makes req.query read-only).
 * Failures become 422 VALIDATION_ERROR with details: [{ field, code, message }].
 */
function validate(schemas) {
  return (req, _res, next) => {
    const details = [];
    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part] ?? {});
      if (result.success) {
        if (part === 'query') req.validatedQuery = result.data;
        else req[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          details.push({
            field: issue.path.join('.'),
            code: CODE_BY_ZOD[issue.code] || 'INVALID_VALUE',
            message: issue.message,
          });
        }
      }
    }
    if (details.length) return next(validation(details));
    next();
  };
}

module.exports = { validate };
