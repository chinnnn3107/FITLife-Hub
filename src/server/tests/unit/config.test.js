'use strict';
// S5-14: src/config/env.js reads the environment when it loads, so each case loads it in its own process.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const required = { DB_SERVER: 'db', DB_USER: 'user', DB_PASSWORD: 'not-a-real-one', JWT_SECRET: 'x'.repeat(32) };

/** Loads env.js with only these variables. The folder has no .env, so the one of the developer is not read. */
function load(variables) {
  const { NODE_V8_COVERAGE, SystemRoot } = process.env;
  const file = path.resolve(__dirname, '../../src/config/env.js');
  const run = spawnSync(process.execPath, ['-e', `process.stdout.write(JSON.stringify(require(${JSON.stringify(file)})))`], {
    cwd: __dirname, encoding: 'utf8', env: { ...(NODE_V8_COVERAGE && { NODE_V8_COVERAGE }), ...(SystemRoot && { SystemRoot }), ...variables },
  });
  return { status: run.status, error: run.stderr, env: run.status === 0 ? JSON.parse(run.stdout) : null };
}

test('env: the documented defaults', () => {
  const { env } = load(required);
  assert.deepEqual([env.nodeEnv, env.isProd, env.port, env.corsOrigins], ['development', false, 3000, []]);
  assert.deepEqual([env.db.port, env.db.database, env.jwt.expiresIn], [1433, 'FITLifeDB', '8h']);
  assert.deepEqual([env.schedulerEnabled, env.devAuth, env.ai.apiKey], [true, false, '']);
});

test('env: lists, numbers, booleans and the client address are parsed; a named instance has no port', () => {
  const { env } = load({
    ...required, CORS_ORIGINS: 'http://a.test, ,http://b.test', PORT: '8080', SCHEDULER_ENABLED: 'false',
    CLIENT_URL: 'http://a.test//', DB_INSTANCE: 'SQL2022',
  });
  assert.deepEqual(env.corsOrigins, ['http://a.test', 'http://b.test']);
  assert.deepEqual([env.port, env.schedulerEnabled, env.clientUrl], [8080, false, 'http://a.test']);
  assert.deepEqual([env.db.instanceName, env.db.port], ['SQL2022', undefined]);
});

test('env: a missing or short value stops the server and names the variable, never its value', () => {
  const { status, error } = load({ ...required, DB_USER: '', JWT_SECRET: 'too-short' });
  assert.equal(status, 1);
  assert.match(error, /DB_USER/);
  assert.match(error, /JWT_SECRET: must have at least 32 characters/);
  assert.ok(!error.includes('too-short'));
});

test('env: DEV_AUTH is refused in production', () => {
  const { status, error } = load({ ...required, NODE_ENV: 'production', DEV_AUTH: 'true' });
  assert.equal(status, 1);
  assert.match(error, /DEV_AUTH=true is not allowed in production/);
});
