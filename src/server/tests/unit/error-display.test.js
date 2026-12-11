'use strict';
// B012: the toast of a 503 shows the API message; other 5xx keep our generic text.
// The client modules read a few browser globals when they load, so the test gives them small fakes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const fakeStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};
globalThis.localStorage = fakeStorage;
globalThis.window = {
  location: { hostname: 'localhost', origin: 'http://localhost:3000', href: 'http://localhost:3000/', pathname: '/', search: '', hash: '' },
  localStorage: fakeStorage,
  addEventListener: () => {},
};
globalThis.document = {
  documentElement: { lang: 'vi', setAttribute: () => {} },
  addEventListener: () => {},
  querySelector: () => null,
  querySelectorAll: () => [],
};

// The client files are ES modules without a package.json: load a copy marked as "type": "module".
const clientJs = fs.mkdtempSync(path.join(os.tmpdir(), 'fitlife-client-'));
fs.cpSync(path.join(__dirname, '../../../client/js'), clientJs, { recursive: true });
fs.writeFileSync(path.join(clientJs, 'package.json'), '{"type":"module"}');
process.on('exit', () => fs.rmSync(clientJs, { recursive: true, force: true }));
const load = (file) => import(pathToFileURL(path.join(clientJs, file)).href);

test('503 with a message from the API: the message is shown', async () => {
  const { getErrorMessage } = await load('utils/errorDisplay.js');
  const { ApiError } = await load('api/apiClient.js');
  const error = new ApiError({ status: 503, code: 'SERVICE_UNAVAILABLE', message: 'Không gửi được email lúc này, vui lòng thử lại sau.' });
  assert.equal(getErrorMessage(error), 'Không gửi được email lúc này, vui lòng thử lại sau.');
});

test('503 without a message (a proxy): the generic busy text is shown', async () => {
  const { getErrorMessage } = await load('utils/errorDisplay.js');
  const { ApiError } = await load('api/apiClient.js');
  const error = new ApiError({ status: 503, code: 'SERVICE_UNAVAILABLE', message: '' });
  assert.equal(getErrorMessage(error), 'Hệ thống đang bận. Vui lòng thử lại sau ít phút.');
});

test('500: the API message is never shown', async () => {
  const { getErrorMessage } = await load('utils/errorDisplay.js');
  const { ApiError } = await load('api/apiClient.js');
  const error = new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'SELECT * FROM dbo.ACCOUNT' });
  assert.equal(getErrorMessage(error), 'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.');
});
