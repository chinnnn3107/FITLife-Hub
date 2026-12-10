'use strict';
// The rule texts thrown by the services (details of a 422) follow the language of the request, like the main message.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { errorHandler } = require('../../src/middleware/errorHandler');
const { msg, validation } = require('../../src/shared/errors');

// A response that only keeps what the handler sends.
function fakeResponse() {
  return {
    statusCode: 0,
    body: null,
    get: function () {
      return undefined;
    },
    set: function () {},
    status: function (code) {
      this.statusCode = code;
      return this;
    },
    json: function (body) {
      this.body = body;
    },
  };
}

const quietLog = { warn: function () {}, error: function () {} };

// The error of the time slot service for 22:00-22:30.
function oneHourError() {
  return validation([
    {
      field: 'endTime',
      code: 'OUT_OF_RANGE',
      message: msg('Một khung giờ dài đúng một tiếng (OCC-01).', 'A time slot lasts exactly one hour (OCC-01).'),
    },
  ]);
}

test('Vietnamese request: a rule text of a service is in Vietnamese', () => {
  const res = fakeResponse();
  errorHandler(oneHourError(), { lang: 'vi', log: quietLog }, res, null);
  assert.equal(res.statusCode, 422);
  assert.equal(res.body.error.details[0].field, 'endTime');
  assert.equal(res.body.error.details[0].message, 'Một khung giờ dài đúng một tiếng (OCC-01).');
});

test('English request: the same rule text is in English', () => {
  const res = fakeResponse();
  errorHandler(oneHourError(), { lang: 'en', log: quietLog }, res, null);
  assert.equal(res.body.error.details[0].message, 'A time slot lasts exactly one hour (OCC-01).');
});

test('A detail message that is a plain text is sent as it is', () => {
  const res = fakeResponse();
  const error = validation([{ field: 'groupSessionId', code: 'NOT_RESOLVED', message: '21' }]);
  errorHandler(error, { lang: 'vi', log: quietLog }, res, null);
  assert.equal(res.body.error.details[0].message, '21');
});
