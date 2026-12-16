'use strict';
// S5-14: src/middleware. The role and branch rules of each route are in tests/rbac.routes.test.js.
const { test, afterEach } = require('node:test');
const { assert, useFakes, restoreFakes } = require('../helpers');
const jwt = require('jsonwebtoken');
const express = require('express');
const { z } = require('zod');
const env = require('../../src/config/env');
const identityRepository = require('../../src/modules/identity/identity.repository');
const { passwordFingerprint } = require('../../src/modules/identity/tokenService');
const auth = require('../../src/middleware/auth');
const devAuth = require('../../src/middleware/devAuth');
const { errorHandler, notFoundHandler } = require('../../src/middleware/errorHandler');
const language = require('../../src/middleware/language');
const requestId = require('../../src/middleware/requestId');
const { apiLimiter, loginLimiter } = require('../../src/middleware/security');
const { validate } = require('../../src/middleware/validate');
const { AppError, conflict, msg } = require('../../src/shared/errors');

afterEach(restoreFakes);

/** Runs one middleware and returns what it passes to next() (undefined = the request goes on). */
const run = (middleware, req, res = {}) =>
  new Promise((resolve, reject) => {
    Promise.resolve(middleware(req, res, resolve)).catch(reject);
  });

const account = {
  AccountID: 5, AccountStatus: 'Active', PasswordHash: 'hash-1', Role: 'Receptionist',
  EmployeeID: 2, EmployeeStatus: 'Working', FullName: 'Reception', BranchID: 1, BranchName: 'D1',
};
const sign = (claims = {}, options = { expiresIn: '1h' }, secret = env.jwt.secret) =>
  jwt.sign({ sub: '5', role: 'RECEPTIONIST', pwdFp: passwordFingerprint('hash-1'), ...claims }, secret, options);

async function authenticateWith(authorization, row = account) {
  useFakes(identityRepository, { findAccountById: async () => row });
  const req = { headers: { authorization } };
  const err = await run(auth.attachUser, req);
  restoreFakes();
  return err ? err.code : req.user;
}

test('auth: a valid token gives the user of the database, no token goes on without a user', async () => {
  const user = await authenticateWith(`Bearer ${sign()}`);
  assert.deepEqual([user.accountId, user.role, user.branchId], [5, 'RECEPTIONIST', 1]);
  assert.equal(await authenticateWith(undefined), undefined);
});

test('auth: an unreadable, forged or expired token is 401', async () => {
  assert.equal(await authenticateWith('Basic abc'), 'UNAUTHENTICATED');
  assert.equal(await authenticateWith('Bearer abc'), 'UNAUTHENTICATED');
  assert.equal(await authenticateWith(`Bearer ${sign({}, {}, 'another-secret-with-at-least-32-characters')}`), 'UNAUTHENTICATED');
  assert.equal(await authenticateWith(`Bearer ${sign({ sub: 'x' })}`), 'UNAUTHENTICATED');
  assert.equal(await authenticateWith(`Bearer ${sign({}, { expiresIn: -1 })}`), 'TOKEN_EXPIRED');
});

test('auth: a locked, removed or changed account is SESSION_REVOKED at the next request', async () => {
  const token = `Bearer ${sign()}`;
  for (const row of [
    null,
    { ...account, AccountStatus: 'Disabled' },
    { ...account, EmployeeStatus: 'Left' },
    { ...account, PasswordHash: 'hash-2' },
    { ...account, Role: 'BranchManager' },
  ]) assert.equal(await authenticateWith(token, row), 'SESSION_REVOKED');
});

test('auth: requireRole answers 401 without a user, 403 for another role, and lets the Admin in with a Branch Manager', async () => {
  const codeFor = async (role, ...roles) => (await run(auth.requireRole(...roles), { user: role && { role } }))?.code;
  assert.equal(await codeFor(undefined, 'PT'), 'UNAUTHENTICATED');
  assert.equal(await codeFor('MEMBER', 'PT'), 'FORBIDDEN');
  assert.equal(await codeFor('PT', 'PT'), undefined);
  assert.equal(await codeFor('ADMIN', 'BRANCH_MANAGER'), undefined);
  assert.equal(await codeFor('ADMIN', 'PT'), 'FORBIDDEN');
  assert.equal((await run(auth.requireAuth, {})).code, 'UNAUTHENTICATED');
  assert.equal(await run(auth.requireAuth, { user: {} }), undefined);
});

test('auth: resolveBranchScope keeps branch staff in their own branch (API Contract 3.2)', () => {
  const manager = { role: 'BRANCH_MANAGER', branchId: 1 };
  assert.equal(auth.resolveBranchScope(manager), 1);
  assert.equal(auth.resolveBranchScope(manager, '1'), 1);
  assert.throws(() => auth.resolveBranchScope(manager, 2), { code: 'BRANCH_SCOPE_VIOLATION' });
  assert.throws(() => auth.resolveBranchScope({ role: 'RECEPTIONIST' }), { code: 'FORBIDDEN' });
  assert.equal(auth.resolveBranchScope({ role: 'ADMIN' }), undefined);
  assert.equal(auth.resolveBranchScope({ role: 'ADMIN' }, '2'), 2);
});

test('devAuth: reads X-Dev-User, keeps a real user and refuses a bad header', async () => {
  const req = { headers: { 'x-dev-user': '{"accountId":2,"role":"RECEPTIONIST","personId":2,"branchId":1}' } };
  assert.equal(await run(devAuth, req), undefined);
  assert.deepEqual(req.user, { accountId: 2, role: 'RECEPTIONIST', personId: 2, branchId: 1, dev: true });
  const minimal = { headers: { 'x-dev-user': '{"role":"ADMIN"}' } };
  await run(devAuth, minimal);
  assert.deepEqual(minimal.user, { accountId: null, role: 'ADMIN', personId: null, branchId: null, dev: true });
  const signedIn = { headers: req.headers, user: { role: 'MEMBER' } };
  await run(devAuth, signedIn);
  assert.equal(signedIn.user.role, 'MEMBER');
  assert.equal((await run(devAuth, { headers: { 'x-dev-user': 'not json' } })).code, 'BAD_REQUEST');
  assert.equal((await run(devAuth, { headers: { 'x-dev-user': '{"role":"OWNER"}' } })).code, 'BAD_REQUEST');
});

test('language: English only when the header starts with en, else Vietnamese', async () => {
  for (const [header, lang] of [['en-US,vi', 'en'], ['vi,en', 'vi'], [undefined, 'vi']]) {
    const req = { headers: { 'accept-language': header } };
    await run(language, req);
    assert.equal(req.lang, lang);
  }
});

test('requestId: keeps the id of the caller, or makes one, and sends it back', async () => {
  for (const given of ['abc', undefined]) {
    const headers = {};
    const req = { headers: { 'x-request-id': given } };
    await run(requestId, req, { setHeader: (name, value) => { headers[name] = value; } });
    assert.ok(given ? req.id === given : req.id.length === 36);
    assert.equal(headers['X-Request-Id'], req.id);
  }
});

/** Answer of the error handler for `err`. */
function answer(err, lang, retryAfter) {
  const logged = [];
  const res = {
    headers: { 'Retry-After': retryAfter },
    get(name) { return this.headers[name]; },
    set(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; },
  };
  errorHandler(err, { id: 'r1', lang, log: { warn: () => logged.push('warn'), error: () => logged.push('error') } }, res, () => {});
  return { status: res.statusCode, retryAfter: res.headers['Retry-After'], logged: logged[0], ...res.body.error };
}

test('errorHandler: an unknown error is a 500 that hides its text and is logged', () => {
  const r = answer(new Error('Invalid column name Password'), 'en');
  assert.deepEqual([r.status, r.code, r.message, r.requestId, r.logged], [500, 'INTERNAL_ERROR', 'Unexpected error.', 'r1', 'error']);
});

test('errorHandler: a business error keeps its code, in the language of the request (default Vietnamese)', () => {
  const error = conflict('PT_SLOT_TAKEN', msg('Đã có người đặt.', 'Taken.'));
  const en = answer(error, 'en');
  assert.deepEqual([en.status, en.code, en.message, en.logged], [409, 'PT_SLOT_TAKEN', 'Taken.', 'warn']);
  assert.equal(answer(error).message, 'Đã có người đặt.');
  const details = answer(new AppError(422, 'VALIDATION_ERROR', 'x', [{ field: 'a', message: msg('sai', 'wrong') }, { field: 'b', message: 'raw' }]), 'en').details;
  assert.deepEqual(details.map((d) => d.message), ['wrong', 'raw']);
});

test('errorHandler: unreadable and too large bodies are 400, SQL errors are mapped, 503 has Retry-After', () => {
  assert.deepEqual([answer({ type: 'entity.parse.failed' }).status, answer({ type: 'entity.too.large' }).code], [400, 'BAD_REQUEST']);
  assert.equal(answer({ number: 2627 }).code, 'DUPLICATE_VALUE');
  const busy = answer({ number: 1205 });
  assert.deepEqual([busy.status, busy.retryAfter], [503, '5']);
  assert.equal(answer({ number: 1205 }, 'vi', '30').retryAfter, '30');
});

test('notFoundHandler: 404 NOT_FOUND that names the route', async () => {
  const err = await run(notFoundHandler, { method: 'GET', originalUrl: '/nope' });
  assert.deepEqual([err.status, err.code, err.i18n.en], [404, 'NOT_FOUND', 'No route GET /nope.']);
});

test('security: the limiters answer 429 RATE_LIMITED with Retry-After after 10 logins and 300 requests a minute', async () => {
  const app = express();
  app.use((req, _res, next) => { req.log = { warn() {} }; next(); });
  app.use('/login', loginLimiter, (_req, res) => res.end());
  app.use('/api', apiLimiter, (_req, res) => res.end());
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => { server.once('listening', resolve); });
    for (const [path, limit] of [['login', 10], ['api', 300]]) {
      const call = () => fetch(`http://127.0.0.1:${server.address().port}/${path}`);
      for (let i = 0; i < limit; i += 1) assert.equal((await call()).status, 200);
      const refused = await call();
      assert.equal(refused.status, 429);
      assert.ok(refused.headers.get('retry-after'));
      assert.equal((await refused.json()).error.code, 'RATE_LIMITED');
    }
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => { server.close(resolve); });
  }
});

test('validate: parsed values replace params and body, the query goes to validatedQuery', async () => {
  const number = z.object({ n: z.coerce.number() });
  const req = { params: { n: '1', extra: 'x' }, query: { n: '2' }, body: { n: '3' } };
  assert.equal(await run(validate({ params: number, query: number, body: number }), req), undefined);
  assert.deepEqual([req.params, req.validatedQuery, req.body], [{ n: 1 }, { n: 2 }, { n: 3 }]);
});

test('validate: each kind of wrong value has its code and a Vietnamese text (B011)', async () => {
  const cases = [
    [z.string(), undefined, 'INVALID_TYPE', 'Trường này là bắt buộc.'],
    [z.string(), 5, 'INVALID_TYPE', 'Sai kiểu dữ liệu.'],
    [z.string().min(1), '', 'OUT_OF_RANGE', 'Không được để trống.'],
    [z.string().min(3), 'a', 'OUT_OF_RANGE', 'Phải có ít nhất 3 ký tự.'],
    [z.array(z.number()).min(2), [1], 'OUT_OF_RANGE', 'Phải có ít nhất 2 mục.'],
    [z.number().min(2), 1, 'OUT_OF_RANGE', 'Phải lớn hơn hoặc bằng 2.'],
    [z.number().gt(2), 2, 'OUT_OF_RANGE', 'Phải lớn hơn 2.'],
    [z.date().min(new Date(1000)), new Date(0), 'OUT_OF_RANGE', 'Giá trị quá nhỏ.'],
    [z.string().max(1), 'ab', 'OUT_OF_RANGE', 'Chỉ được có tối đa 1 ký tự.'],
    [z.array(z.number()).max(1), [1, 2], 'OUT_OF_RANGE', 'Chỉ được có tối đa 1 mục.'],
    [z.number().max(2), 3, 'OUT_OF_RANGE', 'Phải nhỏ hơn hoặc bằng 2.'],
    [z.number().lt(2), 2, 'OUT_OF_RANGE', 'Phải nhỏ hơn 2.'],
    [z.date().max(new Date(0)), new Date(1000), 'OUT_OF_RANGE', 'Giá trị quá lớn.'],
    [z.email(), 'x', 'INVALID_FORMAT', 'Email không hợp lệ.'],
    [z.iso.date(), 'x', 'INVALID_FORMAT', 'Ngày không hợp lệ (dạng yyyy-MM-dd).'],
    [z.string().regex(/^a$/), 'b', 'INVALID_FORMAT', 'Sai định dạng.'],
    [z.enum(['A']), 'B', 'INVALID_VALUE', 'Giá trị không nằm trong danh sách cho phép.'],
    [z.string().refine(() => false, 'a new rule'), 'b', 'INVALID_VALUE', 'Giá trị không hợp lệ.'],
  ];
  for (const [schema, value, code, message] of cases) {
    const err = await run(validate({ body: z.object({ f: schema }) }), { body: { f: value }, lang: 'vi' });
    assert.equal(err.status, 422);
    assert.deepEqual(err.details, [{ field: 'f', code, message }]);
  }
  const en = await run(validate({ body: z.object({ f: z.string().refine(() => false, 'a new rule') }) }), { body: { f: 'b' }, lang: 'en' });
  assert.equal(en.details[0].message, 'a new rule');
  assert.equal((await run(validate({ body: z.object({ f: z.string() }) }), {})).status, 422); // no body at all
});
