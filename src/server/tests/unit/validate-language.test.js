'use strict';
// B011: the rule texts of a 422 VALIDATION_ERROR follow the language of the request.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { z } = require('zod');
const { validate } = require('../../src/middleware/validate');
const { resetPasswordBody } = require('../../src/modules/identity/identity.schemas');

// Runs the middleware and returns the details of the error it passes on.
function detailsFor(schema, body, lang) {
  const req = { body: body, lang: lang };
  let error = null;
  validate({ body: schema })(req, {}, function (err) {
    error = err;
  });
  return error.details;
}

test('Vietnamese request: a rule text of a schema is translated', () => {
  const details = detailsFor(resetPasswordBody, { resetToken: 'x', newPassword: 'abcdefgh' }, 'vi');
  assert.equal(details[0].field, 'newPassword');
  assert.equal(details[0].message, 'Mật khẩu phải có ít nhất một chữ số.');
});

test('Vietnamese request: an empty text gets a Vietnamese text, not the raw zod text', () => {
  const details = detailsFor(resetPasswordBody, { resetToken: '', newPassword: 'abcdefg1' }, 'vi');
  assert.equal(details[0].field, 'resetToken');
  assert.equal(details[0].message, 'Không được để trống.');
});

test('Vietnamese request: a missing field is reported as required', () => {
  const details = detailsFor(z.object({ fullName: z.string() }), {}, 'vi');
  assert.equal(details[0].message, 'Trường này là bắt buộc.');
});

test('Vietnamese request: a wrong email gets a Vietnamese text', () => {
  const details = detailsFor(z.object({ email: z.string().pipe(z.email()) }), { email: 'peter@' }, 'vi');
  assert.equal(details[0].message, 'Email không hợp lệ.');
});

test('English request: the English rule text is kept', () => {
  const details = detailsFor(resetPasswordBody, { resetToken: 'x', newPassword: 'abcdefgh' }, 'en');
  assert.equal(details[0].message, 'The password must contain a digit.');
});
