'use strict';
// S5-34: in production the API serves the web client itself (one host for both).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
require('../helpers'); // safe environment values
// Empty values also stop dotenv from reading them from the .env of the developer.
Object.assign(process.env, { NODE_ENV: 'production', DEV_AUTH: 'false', IMAGE_UPLOAD_DIR: '', CORS_ORIGINS: '', LOG_LEVEL: 'silent' });
const env = require('../../src/config/env');
const app = require('../../src/app');

let server;
let base;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => {
  server.close(resolve);
  server.closeAllConnections();
}));

test('production: the login page, scripts and portal pages are served', async () => {
  assert.equal(env.isProd, true);
  for (const [url, type] of [['/', /html/], ['/js/config.js', /javascript/], ['/css/main.css', /css/], ['/pages/public/home.html', /html/]]) {
    const res = await fetch(base + url);
    assert.equal(res.status, 200, url);
    assert.match(res.headers.get('content-type'), type, url);
  }
});

test('production: a module script request with the origin of the same HTTPS host is accepted', async () => {
  const { port } = server.address();
  const res = await fetch(`${base}/js/config.js`, {
    headers: { Origin: `https://127.0.0.1:${port}`, 'X-Forwarded-Proto': 'https' }, // the host ends HTTPS at its proxy
  });
  assert.equal(res.status, 200);
});

test('production: server files, unknown API paths and the default upload folder are not served', async () => {
  for (const url of ['/server/.env', '/%2e%2e/server/.env', '/%2e%2e%2fserver/.env', '/api/v1/unknown', '/uploads/x.png']) {
    const res = await fetch(base + url);
    assert.ok(res.status >= 400 && res.status < 500, `${url} -> ${res.status}`);
    assert.doesNotMatch(res.headers.get('content-type') || '', /text\/html/, url);
  }
});
