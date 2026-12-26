'use strict';
// Unit tests of src/modules/identity/identity.routes.js (API Contract, Table 13).
// Each test sends a fake request through a router. The real limiter, auth, validate and controller code
// runs. The identity service and the account lookup of the auth middleware are fakes, so nothing
// touches a database, a mail server or the network.
const { describe, it, beforeEach, afterEach } = require('node:test');
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');

// Many modules destructure query / withTransaction when they load. Replace them before anything else
// of src/ is required, so nothing can reach a real SQL Server.
const unitOfWork = require('../../../src/db/unitOfWork');
unitOfWork.query = async () => {
  throw new Error('No database in unit tests.');
};
unitOfWork.withTransaction = fakeTransaction;

const jwt = require('jsonwebtoken');
const env = require('../../../src/config/env');
const identityRepository = require('../../../src/modules/identity/identity.repository');
const service = require('../../../src/modules/identity/identity.service');
const { passwordFingerprint } = require('../../../src/modules/identity/tokenService');
const { AppError, msg, notFound, conflict } = require('../../../src/shared/errors');
const routes = require('../../../src/modules/identity/identity.routes');

const { auth, accounts } = routes;

// ---- fake accounts: one account per role ----
const ACCOUNT_OF_ROLE = { MEMBER: 1, RECEPTIONIST: 2, PT: 3, INSTRUCTOR: 4, BRANCH_MANAGER: 5, ADMIN: 6 };
const ROLE_OF_ACCOUNT = Object.fromEntries(Object.entries(ACCOUNT_OF_ROLE).map(([r, id]) => [id, r]));
const ALL_ROLES = Object.keys(ACCOUNT_OF_ROLE);
const hashOf = (accountId) => 'hash-' + accountId;

function userOf(role) {
  const accountId = ACCOUNT_OF_ROLE[role];
  return { accountId, role, personId: 100 + accountId, fullName: 'Test User', branchId: 1, branchName: 'Branch 1' };
}

function tokenFor(role, extraClaims = {}) {
  const accountId = ACCOUNT_OF_ROLE[role];
  return jwt.sign(
    { sub: String(accountId), role, pwdFp: passwordFingerprint(hashOf(accountId)), ...extraClaims },
    env.jwt.secret,
    { algorithm: 'HS256' },
  );
}

let accountUsable = true;

function installAuthFakes() {
  accountUsable = true;
  useFakes(identityRepository, {
    findAccountById: async (accountId) =>
      ROLE_OF_ACCOUNT[accountId]
        ? { AccountID: accountId, PasswordHash: hashOf(accountId), Role: ROLE_OF_ACCOUNT[accountId] }
        : null,
  });
  useFakes(service, {
    isUsable: (row) => Boolean(row) && accountUsable,
    toUser: (row) => userOf(row.Role),
  });
}

// The login limiter counts per IP address and keeps its count for the whole test file.
// Every request gets a new address, unless a test gives one, so the tests do not share a count.
let ipCounter = 0;
function nextIp() {
  ipCounter += 1;
  return `10.20.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
}

function fakeLog() {
  const entries = [];
  return {
    entries,
    info: (...args) => entries.push(['info', ...args]),
    error: (...args) => entries.push(['error', ...args]),
    warn: (...args) => entries.push(['warn', ...args]),
  };
}

// ---- sends a fake request through a router ----
// Resolves with the fake response (res.req is the request), or with { matched: false } when no route
// answered. Rejects with the error that a middleware or handler passed to next().
// role: sends a Bearer token of that role. user: sets req.user directly, as attachUser in app.js does.
function send(router, baseUrl, method, url, opts = {}) {
  const { role = null, user, body, lang, authorization, ip = nextIp() } = opts;
  const headers = {};
  if (authorization !== undefined) headers.authorization = authorization;
  else if (role) headers.authorization = 'Bearer ' + tokenFor(role);

  const req = {
    method,
    url,
    originalUrl: baseUrl + url,
    baseUrl,
    headers,
    body,
    query: {},
    lang,
    ip,
    socket: { remoteAddress: ip },
    app: { get: () => false },
    log: fakeLog(),
  };
  if (user) req.user = user;
  return new Promise((resolve, reject) => {
    const res = {
      req,
      matched: true,
      statusCode: 200,
      headers: {},
      headersSent: false,
      body: undefined,
      status(code) {
        this.statusCode = code;
        return this;
      },
      setHeader(name, value) {
        this.headers[name.toLowerCase()] = value;
      },
      json(payload) {
        this.body = payload;
        resolve(this);
        return this;
      },
      end() {
        resolve(this);
        return this;
      },
    };
    router.handle(req, res, (err) => (err ? reject(err) : resolve({ matched: false })));
  });
}

const AUTH_BASE = '/api/v1/auth';
const ACCOUNTS_BASE = '/api/v1/accounts';
const toAuth = (method, url, opts) => send(auth, AUTH_BASE, method, url, opts);
const toAccounts = (method, url, opts) => send(accounts, ACCOUNTS_BASE, method, url, opts);

/** Replaces one service function and returns its mock (calls, callCount). */
function fakeService(name, impl) {
  useFakes(service, { [name]: impl });
  return service[name].mock;
}

/** Asserts a 422 VALIDATION_ERROR and checks the fields (and codes, messages) in its details. */
async function rejectsWithDetails(promise, expected) {
  await assert.rejects(promise, (err) => {
    assert.equal(err.name, 'AppError');
    assert.equal(err.status, 422);
    assert.equal(err.code, 'VALIDATION_ERROR');
    for (const { field, code, message } of expected) {
      const detail = err.details.find((d) => d.field === field);
      assert.ok(detail, `expected a detail for field "${field}", got ${JSON.stringify(err.details)}`);
      if (code) assert.equal(detail.code, code);
      if (message) assert.equal(detail.message, message);
    }
    return true;
  });
}

const FORGOT_VI = 'Nếu email thuộc một tài khoản đang hoạt động, liên kết đặt lại mật khẩu đã được gửi.';
const FORGOT_EN = 'If the email belongs to an active account, a reset link has been sent.';

const loginResult = {
  accessToken: 'token-1',
  tokenType: 'Bearer',
  expiresIn: 3600,
  user: userOf('MEMBER'),
};

beforeEach(() => {
  installAuthFakes();
});

afterEach(() => {
  restoreFakes();
});

describe('identity.routes exports', () => {
  it('exports the auth and accounts routers', () => {
    assert.deepEqual(Object.keys(routes).sort(), ['accounts', 'auth']);
    assert.equal(typeof auth.handle, 'function');
    assert.equal(typeof accounts.handle, 'function');
  });

  it('does not answer a path or method that no route declares', async () => {
    assert.equal((await toAuth('GET', '/login')).matched, false);
    assert.equal((await toAuth('POST', '/register', { body: {} })).matched, false);
    assert.equal((await toAccounts('GET', '/7/status', { user: userOf('ADMIN') })).matched, false);
  });
});

describe('POST /auth/login (login)', () => {
  it('UC 2.2: logs in and answers 200 with the token and the user', async () => {
    const calls = fakeService('login', async () => loginResult);
    const res = await toAuth('POST', '/login', { body: { email: 'member@fitlife.vn', password: 'secret1' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: loginResult });
    assert.deepEqual(calls.calls[0].arguments, [{ email: 'member@fitlife.vn', password: 'secret1' }]);
  });

  it('UC 2.2: ACC-01: compares the email in lower case without spaces and strips unknown keys', async () => {
    const calls = fakeService('login', async () => loginResult);
    await toAuth('POST', '/login', { body: { email: '  Member@FITLife.VN ', password: 'x', role: 'ADMIN' } });
    assert.deepEqual(calls.calls[0].arguments, [{ email: 'member@fitlife.vn', password: 'x' }]);
  });

  it('UC 2.2: login logs the account id and the role', async () => {
    fakeService('login', async () => loginResult);
    const res = await toAuth('POST', '/login', { body: { email: 'a@b.vn', password: 'x' } });
    const entry = res.req.log.entries.find((e) => e[0] === 'info');
    assert.deepEqual(entry[1], { accountId: 1, role: 'MEMBER' });
  });

  it('UC 2.2: login is public and needs no token', async () => {
    fakeService('login', async () => loginResult);
    const res = await toAuth('POST', '/login', { body: { email: 'a@b.vn', password: 'x' } });
    assert.equal(res.statusCode, 200);
    assert.equal(identityRepository.findAccountById.mock.callCount(), 0);
  });

  it('UC 2.2: login sends the rate limit headers of 10 requests per minute', async () => {
    fakeService('login', async () => loginResult);
    const res = await toAuth('POST', '/login', { body: { email: 'a@b.vn', password: 'x' } });
    assert.equal(res.headers['ratelimit-policy'], '10;w=60');
  });

  it('UC 2.2: rejects an email that is not valid with 422', async () => {
    const calls = fakeService('login', async () => loginResult);
    await rejectsWithDetails(toAuth('POST', '/login', { body: { email: 'not-an-email', password: 'x' } }), [
      { field: 'email', code: 'INVALID_FORMAT', message: 'Email không hợp lệ.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.2: rejects an email longer than 100 characters with 422', async () => {
    const email = 'a'.repeat(95) + '@b.com'; // 101 characters
    await rejectsWithDetails(toAuth('POST', '/login', { body: { email, password: 'x' } }), [
      { field: 'email', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.2: rejects an empty password and a password over 128 characters with 422', async () => {
    await rejectsWithDetails(toAuth('POST', '/login', { body: { email: 'a@b.vn', password: '' } }), [
      { field: 'password', code: 'OUT_OF_RANGE', message: 'Không được để trống.' },
    ]);
    await rejectsWithDetails(toAuth('POST', '/login', { body: { email: 'a@b.vn', password: 'x'.repeat(129) } }), [
      { field: 'password', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.2: accepts a password of exactly 128 characters', async () => {
    fakeService('login', async () => loginResult);
    const res = await toAuth('POST', '/login', { body: { email: 'a@b.vn', password: 'x'.repeat(128) } });
    assert.equal(res.statusCode, 200);
  });

  it('UC 2.2: reports every missing field of an empty or absent body', async () => {
    await rejectsWithDetails(toAuth('POST', '/login', { body: {} }), [
      { field: 'email', code: 'INVALID_TYPE', message: 'Trường này là bắt buộc.' },
      { field: 'password', code: 'INVALID_TYPE' },
    ]);
    await rejectsWithDetails(toAuth('POST', '/login', {}), [{ field: 'email' }, { field: 'password' }]);
  });

  it('UC 2.2: passes 401 INVALID_CREDENTIALS of the service on', async () => {
    fakeService('login', async () => {
      throw new AppError(401, 'INVALID_CREDENTIALS', msg('Sai.', 'Wrong email or password.'));
    });
    await rejectsWith(toAuth('POST', '/login', { body: { email: 'a@b.vn', password: 'x' } }), 401, 'INVALID_CREDENTIALS');
  });

  it('UC 2.2: passes 403 ACCOUNT_DISABLED of the service on', async () => {
    fakeService('login', async () => {
      throw new AppError(403, 'ACCOUNT_DISABLED', msg('Khóa.', 'The account is disabled.'));
    });
    await rejectsWith(toAuth('POST', '/login', { body: { email: 'a@b.vn', password: 'x' } }), 403, 'ACCOUNT_DISABLED');
  });

  it('UC 2.2: passes a database deadlock of the service on as 503 SERVICE_UNAVAILABLE', async () => {
    // dbErrors.js: 1205 deadlock victim -> 503 SERVICE_UNAVAILABLE.
    fakeService('login', async () => {
      throw dbError(1205);
    });
    await rejectsWith(
      toAuth('POST', '/login', { body: { email: 'a@b.vn', password: 'x' } }),
      503,
      'SERVICE_UNAVAILABLE',
    );
  });
});

describe('login limiter (10 requests per minute per IP)', () => {
  it('UC 2.2: answers 429 RATE_LIMITED to the 11th login of one IP within a minute', async () => {
    const calls = fakeService('login', async () => loginResult);
    const ip = '192.0.2.10';
    for (let i = 0; i < 10; i += 1) {
      const res = await toAuth('POST', '/login', { ip, body: { email: 'a@b.vn', password: 'x' } });
      assert.equal(res.statusCode, 200, `request ${i + 1}`);
    }
    await rejectsWith(toAuth('POST', '/login', { ip, body: { email: 'a@b.vn', password: 'x' } }), 429, 'RATE_LIMITED');
    assert.equal(calls.callCount(), 10);
  });

  it('UC 2.2: counts the requests of each IP separately', async () => {
    fakeService('login', async () => loginResult);
    for (let i = 0; i < 10; i += 1) {
      await toAuth('POST', '/login', { ip: '192.0.2.20', body: { email: 'a@b.vn', password: 'x' } });
    }
    const res = await toAuth('POST', '/login', { ip: '192.0.2.21', body: { email: 'a@b.vn', password: 'x' } });
    assert.equal(res.statusCode, 200);
  });

  it('UC 2.3, UC 2.4: login, forgot and reset share one limit per IP', async () => {
    fakeService('login', async () => loginResult);
    const forgot = fakeService('requestPasswordReset', async () => undefined);
    fakeService('resetPassword', async () => undefined);
    const ip = '192.0.2.30';
    for (let i = 0; i < 4; i += 1) await toAuth('POST', '/login', { ip, body: { email: 'a@b.vn', password: 'x' } });
    for (let i = 0; i < 3; i += 1) await toAuth('POST', '/password/forgot', { ip, body: { email: 'a@b.vn' } });
    for (let i = 0; i < 3; i += 1) {
      await toAuth('POST', '/password/reset', { ip, body: { resetToken: 't', newPassword: 'abcdefg1' } });
    }
    await rejectsWith(toAuth('POST', '/password/forgot', { ip, body: { email: 'a@b.vn' } }), 429, 'RATE_LIMITED');
    assert.equal(forgot.callCount(), 3);
  });

  it('UC 2.2: counts a request even when its body is not valid', async () => {
    const ip = '192.0.2.40';
    for (let i = 0; i < 10; i += 1) {
      await rejectsWithDetails(toAuth('POST', '/login', { ip, body: {} }), [{ field: 'email' }]);
    }
    await rejectsWith(toAuth('POST', '/login', { ip, body: {} }), 429, 'RATE_LIMITED');
  });

  it('UC 2.2: does not limit the routes of a logged-in user', async () => {
    const ip = '192.0.2.50';
    for (let i = 0; i < 12; i += 1) {
      const res = await toAuth('GET', '/me', { ip, role: 'MEMBER' });
      assert.equal(res.statusCode, 200);
    }
  });
});

describe('authentication on the identity routes', () => {
  it('answers 401 UNAUTHENTICATED without a Bearer token', async () => {
    await rejectsWith(toAuth('GET', '/me'), 401, 'UNAUTHENTICATED');
    await rejectsWith(toAuth('GET', '/me', { authorization: 'Basic abc' }), 401, 'UNAUTHENTICATED');
  });

  it('answers 401 UNAUTHENTICATED for a token with a bad signature', async () => {
    const forged = jwt.sign({ sub: '6', role: 'ADMIN' }, 'another-secret-with-at-least-32-characters!!');
    await rejectsWith(toAuth('GET', '/me', { authorization: 'Bearer ' + forged }), 401, 'UNAUTHENTICATED');
  });

  it('answers 401 TOKEN_EXPIRED for an expired token', async () => {
    const expired = tokenFor('MEMBER', { exp: 1 }); // 1970, always in the past
    await rejectsWith(toAuth('GET', '/me', { authorization: 'Bearer ' + expired }), 401, 'TOKEN_EXPIRED');
  });

  it('answers 401 SESSION_REVOKED when the account is no longer usable', async () => {
    accountUsable = false;
    await rejectsWith(toAuth('GET', '/me', { role: 'MEMBER' }), 401, 'SESSION_REVOKED');
  });

  it('answers 401 SESSION_REVOKED when the password changed after the token was signed', async () => {
    const old = tokenFor('MEMBER', { pwdFp: 'fingerprint-of-the-old-password' });
    await rejectsWith(toAuth('GET', '/me', { authorization: 'Bearer ' + old }), 401, 'SESSION_REVOKED');
  });

  it('answers 401 SESSION_REVOKED when the role changed after the token was signed', async () => {
    const stale = tokenFor('MEMBER', { role: 'ADMIN' });
    await rejectsWith(toAuth('GET', '/me', { authorization: 'Bearer ' + stale }), 401, 'SESSION_REVOKED');
  });
});

describe('POST /auth/logout (logout)', () => {
  it('UC 2.2: API Contract 3.1: answers 204 with no body for a logged-in user', async () => {
    const res = await toAuth('POST', '/logout', { role: 'RECEPTIONIST' });
    assert.equal(res.statusCode, 204);
    assert.equal(res.body, undefined);
  });

  it('UC 2.2: logout writes nothing and only logs the account id', async () => {
    const res = await toAuth('POST', '/logout', { role: 'PT' });
    assert.deepEqual(res.req.log.entries, [['info', { accountId: 3 }, 'Logout']]);
  });

  it('UC 2.2: logout needs a token', async () => {
    await rejectsWith(toAuth('POST', '/logout'), 401, 'UNAUTHENTICATED');
  });
});

describe('GET /auth/me (me)', () => {
  it('UC 2.2: returns the user read again from the database for every role', async () => {
    for (const role of ALL_ROLES) {
      const res = await toAuth('GET', '/me', { role });
      assert.equal(res.statusCode, 200, role);
      assert.deepEqual(res.body, { data: userOf(role) });
    }
  });

  it('UC 2.2: me reads the account of the token subject', async () => {
    await toAuth('GET', '/me', { role: 'INSTRUCTOR' });
    assert.deepEqual(identityRepository.findAccountById.mock.calls[0].arguments, [4]);
  });
});

describe('POST /auth/password/change (changePassword)', () => {
  const body = { currentPassword: 'old-pass1', newPassword: 'newpass12' };
  const changed = { accessToken: 'token-2', tokenType: 'Bearer', expiresIn: 3600 };

  it('UC 2.4: changes the password and returns a new token', async () => {
    const calls = fakeService('changePassword', async () => changed);
    const res = await toAuth('POST', '/password/change', { role: 'MEMBER', body: { ...body, extra: 1 } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: changed });
    assert.deepEqual(calls.calls[0].arguments, [userOf('MEMBER'), body]);
  });

  it('UC 2.4: lets every role change their password', async () => {
    fakeService('changePassword', async () => changed);
    for (const role of ALL_ROLES) {
      const res = await toAuth('POST', '/password/change', { role, body });
      assert.equal(res.statusCode, 200, role);
    }
  });

  it('UC 2.4: changePassword checks the token before the body', async () => {
    const calls = fakeService('changePassword', async () => changed);
    await rejectsWith(toAuth('POST', '/password/change', { body: {} }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.4: API Contract 3.1: accepts a new password of exactly 8 and of exactly 72 characters', async () => {
    fakeService('changePassword', async () => changed);
    for (const newPassword of ['abcdefg1', 'a'.repeat(71) + '1']) {
      const res = await toAuth('POST', '/password/change', { role: 'MEMBER', body: { currentPassword: 'x', newPassword } });
      assert.equal(res.statusCode, 200);
    }
  });

  it('UC 2.4: API Contract 3.1: rejects a new password shorter than 8 characters', async () => {
    await rejectsWithDetails(
      toAuth('POST', '/password/change', { role: 'MEMBER', lang: 'en', body: { currentPassword: 'x', newPassword: 'abcdef1' } }),
      [{ field: 'newPassword', code: 'OUT_OF_RANGE', message: 'The password must have at least 8 characters.' }],
    );
  });

  it('UC 2.4: API Contract 3.1: rejects a new password longer than 72 characters, because bcrypt ignores the rest', async () => {
    await rejectsWithDetails(
      toAuth('POST', '/password/change', { role: 'MEMBER', body: { currentPassword: 'x', newPassword: 'a'.repeat(72) + '1' } }),
      [{ field: 'newPassword', code: 'OUT_OF_RANGE', message: 'Mật khẩu chỉ được có tối đa 72 ký tự.' }],
    );
  });

  it('UC 2.4: API Contract 3.1: rejects a new password without a digit', async () => {
    await rejectsWithDetails(
      toAuth('POST', '/password/change', { role: 'MEMBER', body: { currentPassword: 'x', newPassword: 'abcdefgh' } }),
      [{ field: 'newPassword', code: 'INVALID_FORMAT', message: 'Mật khẩu phải có ít nhất một chữ số.' }],
    );
  });

  it('UC 2.4: API Contract 3.1: rejects a new password without a letter', async () => {
    await rejectsWithDetails(
      toAuth('POST', '/password/change', { role: 'MEMBER', lang: 'en', body: { currentPassword: 'x', newPassword: '12345678' } }),
      [{ field: 'newPassword', code: 'INVALID_FORMAT', message: 'The password must contain a letter.' }],
    );
  });

  it('UC 2.4: rejects an empty current password with 422', async () => {
    const calls = fakeService('changePassword', async () => changed);
    await rejectsWithDetails(
      toAuth('POST', '/password/change', { role: 'MEMBER', body: { currentPassword: '', newPassword: 'abcdefg1' } }),
      [{ field: 'currentPassword', code: 'OUT_OF_RANGE' }],
    );
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.4: passes 401 INVALID_CREDENTIALS for a wrong current password on', async () => {
    fakeService('changePassword', async () => {
      throw new AppError(401, 'INVALID_CREDENTIALS', msg('Sai.', 'The current password is wrong.'));
    });
    await rejectsWith(toAuth('POST', '/password/change', { role: 'MEMBER', body }), 401, 'INVALID_CREDENTIALS');
  });

  it('UC 2.4: passes 401 SESSION_REVOKED of a concurrent change on', async () => {
    fakeService('changePassword', async () => {
      throw new AppError(401, 'SESSION_REVOKED', msg('Hết.', 'The session is no longer valid.'));
    });
    await rejectsWith(toAuth('POST', '/password/change', { role: 'MEMBER', body }), 401, 'SESSION_REVOKED');
  });
});

describe('POST /auth/password/forgot (forgotPassword)', () => {
  it('UC 2.3: answers 202 with the Vietnamese message by default', async () => {
    const calls = fakeService('requestPasswordReset', async () => undefined);
    const res = await toAuth('POST', '/password/forgot', { body: { email: ' Member@FITLife.vn ' } });
    assert.equal(res.statusCode, 202);
    assert.deepEqual(res.body, { data: { message: FORGOT_VI } });
    assert.deepEqual(calls.calls[0].arguments[0], { email: 'member@fitlife.vn' });
  });

  it('UC 2.3: answers in English for an English request', async () => {
    fakeService('requestPasswordReset', async () => undefined);
    const res = await toAuth('POST', '/password/forgot', { lang: 'en', body: { email: 'a@b.vn' } });
    assert.deepEqual(res.body, { data: { message: FORGOT_EN } });
  });

  it('UC 2.3: forgotPassword falls back to Vietnamese for a language without a message', async () => {
    fakeService('requestPasswordReset', async () => undefined);
    const res = await toAuth('POST', '/password/forgot', { lang: 'fr', body: { email: 'a@b.vn' } });
    assert.deepEqual(res.body, { data: { message: FORGOT_VI } });
  });

  it('UC 2.3: forgotPassword passes the language and the request log to the service', async () => {
    const calls = fakeService('requestPasswordReset', async () => undefined);
    const res = await toAuth('POST', '/password/forgot', { lang: 'en', body: { email: 'a@b.vn' } });
    const [, lang, log] = calls.calls[0].arguments;
    assert.equal(lang, 'en');
    assert.equal(log, res.req.log);
  });

  it('UC 2.3: forgotPassword is public and needs no token', async () => {
    fakeService('requestPasswordReset', async () => undefined);
    const res = await toAuth('POST', '/password/forgot', { body: { email: 'a@b.vn' } });
    assert.equal(res.statusCode, 202);
    assert.equal(identityRepository.findAccountById.mock.callCount(), 0);
  });

  it('UC 2.3: rejects a missing or bad email with 422', async () => {
    const calls = fakeService('requestPasswordReset', async () => undefined);
    await rejectsWithDetails(toAuth('POST', '/password/forgot', { body: {} }), [{ field: 'email', code: 'INVALID_TYPE' }]);
    await rejectsWithDetails(toAuth('POST', '/password/forgot', { body: { email: 'abc' } }), [
      { field: 'email', code: 'INVALID_FORMAT' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.3 alt. flow 4: passes 503 SERVICE_UNAVAILABLE of the mail check on', async () => {
    fakeService('requestPasswordReset', async () => {
      throw new AppError(503, 'SERVICE_UNAVAILABLE', msg('Lỗi.', 'The email cannot be sent now, try again later.'));
    });
    await rejectsWith(toAuth('POST', '/password/forgot', { body: { email: 'a@b.vn' } }), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('POST /auth/password/reset (resetPassword)', () => {
  it('UC 2.3: resets the password with 204 and no body', async () => {
    const calls = fakeService('resetPassword', async () => undefined);
    const res = await toAuth('POST', '/password/reset', { body: { resetToken: 'tok', newPassword: 'abcdefg1', x: 1 } });
    assert.equal(res.statusCode, 204);
    assert.equal(res.body, undefined);
    assert.deepEqual(calls.calls[0].arguments, [{ resetToken: 'tok', newPassword: 'abcdefg1' }]);
  });

  it('UC 2.3: resetPassword is public and needs no token', async () => {
    fakeService('resetPassword', async () => undefined);
    const res = await toAuth('POST', '/password/reset', { body: { resetToken: 'tok', newPassword: 'abcdefg1' } });
    assert.equal(res.statusCode, 204);
  });

  it('UC 2.3: rejects a missing, empty or too long reset token with 422', async () => {
    await rejectsWithDetails(toAuth('POST', '/password/reset', { body: { newPassword: 'abcdefg1' } }), [
      { field: 'resetToken', code: 'INVALID_TYPE', message: 'Trường này là bắt buộc.' },
    ]);
    await rejectsWithDetails(toAuth('POST', '/password/reset', { body: { resetToken: '', newPassword: 'abcdefg1' } }), [
      { field: 'resetToken', code: 'OUT_OF_RANGE' },
    ]);
    await rejectsWithDetails(
      toAuth('POST', '/password/reset', { body: { resetToken: 't'.repeat(2001), newPassword: 'abcdefg1' } }),
      [{ field: 'resetToken', code: 'OUT_OF_RANGE' }],
    );
  });

  it('UC 2.3: API Contract 3.1: applies the password rules to the new password', async () => {
    const calls = fakeService('resetPassword', async () => undefined);
    await rejectsWithDetails(toAuth('POST', '/password/reset', { body: { resetToken: 't', newPassword: 'short1' } }), [
      { field: 'newPassword', code: 'OUT_OF_RANGE', message: 'Mật khẩu phải có ít nhất 8 ký tự.' },
    ]);
    await rejectsWithDetails(toAuth('POST', '/password/reset', { body: { resetToken: 't', newPassword: '123456789' } }), [
      { field: 'newPassword', message: 'Mật khẩu phải có ít nhất một chữ cái.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.3: passes 401 TOKEN_EXPIRED of a used or expired link on', async () => {
    fakeService('resetPassword', async () => {
      throw new AppError(401, 'TOKEN_EXPIRED', msg('Hết hạn.', 'The reset link has expired or was already used.'));
    });
    await rejectsWith(
      toAuth('POST', '/password/reset', { body: { resetToken: 'tok', newPassword: 'abcdefg1' } }),
      401,
      'TOKEN_EXPIRED',
    );
  });
});

describe('PATCH /accounts/:accountId/status (setAccountStatus)', () => {
  const admin = userOf('ADMIN');

  it('UC 2.5: locks an account for the Admin with the id converted to a number', async () => {
    const calls = fakeService('setAccountStatus', async (id, status) => ({ accountId: id, status }));
    const res = await toAccounts('PATCH', '/7/status', { user: admin, body: { status: 'DISABLED', extra: true } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { accountId: 7, status: 'DISABLED' } });
    assert.deepEqual(calls.calls[0].arguments, [7, 'DISABLED', admin]);
  });

  it('UC 2.25: unlocks an account for the Admin', async () => {
    const calls = fakeService('setAccountStatus', async (id, status) => ({ accountId: id, status }));
    const res = await toAccounts('PATCH', '/8/status', { user: admin, body: { status: 'ACTIVE' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls.calls[0].arguments, [8, 'ACTIVE', admin]);
  });

  it('UC 2.5, 2.25: setAccountStatus returns the cancelled appointments of a locked member', async () => {
    fakeService('setAccountStatus', async (id, status) => ({ accountId: id, status, cancelledAppointments: 2 }));
    const res = await toAccounts('PATCH', '/9/status', { user: admin, body: { status: 'DISABLED' } });
    assert.deepEqual(res.body, { data: { accountId: 9, status: 'DISABLED', cancelledAppointments: 2 } });
  });

  it('UC 2.5, 2.25: setAccountStatus logs the account, the status and the Admin', async () => {
    fakeService('setAccountStatus', async (id, status) => ({ accountId: id, status }));
    const res = await toAccounts('PATCH', '/7/status', { user: admin, body: { status: 'DISABLED' } });
    const entry = res.req.log.entries.find((e) => e[0] === 'info');
    assert.deepEqual(entry[1], { accountId: 7, status: 'DISABLED', by: 6 });
  });

  it('UC 2.5, 2.25: ACC-08: answers 401 UNAUTHENTICATED without a logged-in user', async () => {
    const calls = fakeService('setAccountStatus', async () => ({}));
    await rejectsWith(toAccounts('PATCH', '/7/status', { body: { status: 'DISABLED' } }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.5, 2.25: ACC-08: only the Admin locks or unlocks accounts, not even a Branch Manager', async () => {
    const calls = fakeService('setAccountStatus', async () => ({}));
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER']) {
      await rejectsWith(
        toAccounts('PATCH', '/7/status', { user: userOf(role), body: { status: 'DISABLED' } }),
        403,
        'FORBIDDEN',
      );
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.5, 2.25: setAccountStatus checks the role before the body', async () => {
    await rejectsWith(toAccounts('PATCH', '/abc/status', { user: userOf('MEMBER'), body: {} }), 403, 'FORBIDDEN');
  });

  it('UC 2.5, 2.25: rejects a status other than ACTIVE or DISABLED with 422', async () => {
    const calls = fakeService('setAccountStatus', async () => ({}));
    for (const status of ['LOCKED', 'Disabled', 'active']) {
      await rejectsWithDetails(toAccounts('PATCH', '/7/status', { user: admin, body: { status } }), [
        { field: 'status', code: 'INVALID_VALUE', message: 'Giá trị không nằm trong danh sách cho phép.' },
      ]);
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.5, 2.25: rejects a missing status with 422 INVALID_VALUE', async () => {
    // status is z.enum(['ACTIVE', 'DISABLED']); zod reports a missing enum value as invalid_value,
    // which validate.js maps to INVALID_VALUE.
    const calls = fakeService('setAccountStatus', async () => ({}));
    await rejectsWithDetails(toAccounts('PATCH', '/7/status', { user: admin, body: {} }), [
      { field: 'status', code: 'INVALID_VALUE' },
    ]);
    await rejectsWithDetails(toAccounts('PATCH', '/7/status', { user: admin }), [{ field: 'status' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.5, 2.25: rejects an account id that is not a positive integer with 422', async () => {
    await rejectsWithDetails(toAccounts('PATCH', '/abc/status', { user: admin, body: { status: 'ACTIVE' } }), [
      { field: 'accountId', code: 'INVALID_TYPE' },
    ]);
    await rejectsWithDetails(toAccounts('PATCH', '/0/status', { user: admin, body: { status: 'ACTIVE' } }), [
      { field: 'accountId', code: 'OUT_OF_RANGE' },
    ]);
    await rejectsWithDetails(toAccounts('PATCH', '/1.5/status', { user: admin, body: { status: 'ACTIVE' } }), [
      { field: 'accountId' },
    ]);
  });

  it('UC 2.5, 2.25: reports a bad id and a bad body together', async () => {
    await rejectsWithDetails(toAccounts('PATCH', '/-1/status', { user: admin, body: { status: 'X' } }), [
      { field: 'accountId' },
      { field: 'status' },
    ]);
  });

  it('UC 2.5: passes 409 CANNOT_DISABLE_OWN_ACCOUNT of the service on', async () => {
    fakeService('setAccountStatus', async () => {
      throw conflict('CANNOT_DISABLE_OWN_ACCOUNT', msg('Không.', 'You cannot lock your own account.'));
    });
    await rejectsWith(
      toAccounts('PATCH', '/6/status', { user: admin, body: { status: 'DISABLED' } }),
      409,
      'CANNOT_DISABLE_OWN_ACCOUNT',
    );
  });

  it('UC 2.5, 2.25: EMP-04: passes 409 ACCOUNT_PERMANENTLY_DISABLED of the service on', async () => {
    fakeService('setAccountStatus', async () => {
      throw conflict('ACCOUNT_PERMANENTLY_DISABLED', msg('Không.', 'The employee has left.'));
    });
    await rejectsWith(
      toAccounts('PATCH', '/7/status', { user: admin, body: { status: 'ACTIVE' } }),
      409,
      'ACCOUNT_PERMANENTLY_DISABLED',
    );
  });

  it('UC 2.5, 2.25: passes 404 NOT_FOUND of an unknown account on', async () => {
    fakeService('setAccountStatus', async () => {
      throw notFound('account');
    });
    await rejectsWith(toAccounts('PATCH', '/999/status', { user: admin, body: { status: 'ACTIVE' } }), 404, 'NOT_FOUND');
  });

  it('UC 2.5, 2.25: passes a foreign key error of the database on as 409 BUSINESS_RULE_VIOLATION', async () => {
    fakeService('setAccountStatus', async () => {
      throw dbError(547);
    });
    await rejectsWith(
      toAccounts('PATCH', '/7/status', { user: admin, body: { status: 'DISABLED' } }),
      409,
      'BUSINESS_RULE_VIOLATION',
    );
  });
});
