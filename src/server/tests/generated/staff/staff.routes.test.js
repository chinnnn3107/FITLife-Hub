'use strict';
// Unit tests of src/modules/staff/staff.routes.js
// (API Contract v1.2, Table 19; UC 2.1, 2.25, 2.27, 2.28, 2.29, 2.37; rules EMP-02, EMP-04, ASG-04).
// Each test sends a fake request through one of the three routers. The routers only call requireRole:
// req.user is set by attachUser, which app.js mounts once on /api/v1. So send() first runs the real
// attachUser and then the router, like the app does. The real auth, validate and controller code runs;
// the staff service and the account lookup of the auth middleware are fakes, so no database,
// mail server or network is used.
const { describe, it, beforeEach, afterEach } = require('node:test');
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');

// Many modules destructure query / withTransaction when they load. Replace them before anything else
// of src/ is required, so that nothing can reach a real SQL Server.
const unitOfWork = require('../../../src/db/unitOfWork');
unitOfWork.query = async () => {
  throw new Error('No database in unit tests.');
};
unitOfWork.withTransaction = fakeTransaction;

const jwt = require('jsonwebtoken');
const env = require('../../../src/config/env');
const identityRepository = require('../../../src/modules/identity/identity.repository');
const identityService = require('../../../src/modules/identity/identity.service');
const { passwordFingerprint } = require('../../../src/modules/identity/tokenService');
const { attachUser } = require('../../../src/middleware/auth');
const { msg, notFound, conflict, forbidden, validation } = require('../../../src/shared/errors');
const service = require('../../../src/modules/staff/staff.service');
const routes = require('../../../src/modules/staff/staff.routes');

const { employees, salaryReport, ptCommissions } = routes;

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
  useFakes(identityService, {
    isUsable: (row) => Boolean(row) && accountUsable,
    toUser: (row) => userOf(row.Role),
  });
}

// ---- sends a fake request through attachUser and then a router (as app.js mounts them) ----
// Resolves with the fake response, or with { matched: false } when no route answered.
// Rejects with the error that a middleware or handler passed to next().
let logLines = [];

function send(router, baseUrl, method, url, opts = {}) {
  const { role = 'ADMIN', body, query = {}, lang, authorization } = opts;
  const headers = {};
  if (authorization !== undefined) headers.authorization = authorization;
  else if (role) headers.authorization = 'Bearer ' + tokenFor(role);

  const log = {
    info: (fields, text) => logLines.push({ fields, text }),
    warn: () => {},
    error: () => {},
    debug: () => {},
  };
  const req = { method, url, originalUrl: baseUrl + url, baseUrl, headers, body, query, lang, log };
  return new Promise((resolve, reject) => {
    const res = {
      matched: true,
      statusCode: 200,
      headers: {},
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
    const routerDone = (err) => (err ? reject(err) : resolve({ matched: false }));
    Promise.resolve(
      attachUser(req, res, (authErr) => {
        if (authErr) return reject(authErr);
        router.handle(req, res, routerDone);
      }),
    ).catch(reject);
  });
}

const EMPLOYEES_BASE = '/api/v1/employees';
const SALARY_REPORT_BASE = '/api/v1/salary-report';
const PT_COMMISSIONS_BASE = '/api/v1/pt-commissions';
const toEmployees = (method, url, opts) => send(employees, EMPLOYEES_BASE, method, url, opts);
const toSalaryReport = (method, url, opts) => send(salaryReport, SALARY_REPORT_BASE, method, url, opts);
const toPtCommissions = (method, url, opts) => send(ptCommissions, PT_COMMISSIONS_BASE, method, url, opts);

/** Replaces one service function and returns its mock (calls, callCount). */
function fakeService(name, impl) {
  useFakes(service, { [name]: impl });
  return service[name].mock;
}

/** Asserts a 422 VALIDATION_ERROR and checks the fields (and codes / messages) in its details. */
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

beforeEach(() => {
  logLines = [];
  installAuthFakes();
});

afterEach(() => {
  restoreFakes();
});

describe('staff.routes exports', () => {
  it('exports the employees, salaryReport and ptCommissions routers', () => {
    assert.deepEqual(Object.keys(routes).sort(), ['employees', 'ptCommissions', 'salaryReport']);
    for (const router of [employees, salaryReport, ptCommissions]) assert.equal(typeof router.handle, 'function');
  });

  it('does not answer a path that no route declares', async () => {
    const res = await toEmployees('GET', '/5/unknown');
    assert.equal(res.matched, false);
  });
});

describe('authentication on the staff routes', () => {
  it('answers 401 UNAUTHENTICATED without a Bearer token', async () => {
    const calls = fakeService('listEmployees', async () => ({ data: [], meta: {} }));
    await rejectsWith(toEmployees('GET', '/', { role: null }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('answers 401 UNAUTHENTICATED for a token with a bad signature', async () => {
    const forged = jwt.sign({ sub: '6', role: 'ADMIN' }, 'another-secret-with-at-least-32-characters!!');
    await rejectsWith(toEmployees('GET', '/', { authorization: 'Bearer ' + forged }), 401, 'UNAUTHENTICATED');
  });

  it('answers 401 TOKEN_EXPIRED for an expired token', async () => {
    const expired = tokenFor('ADMIN', { exp: 1 }); // 1970, always in the past
    await rejectsWith(toSalaryReport('GET', '/', { authorization: 'Bearer ' + expired }), 401, 'TOKEN_EXPIRED');
  });

  it('answers 401 SESSION_REVOKED when the account is no longer usable (EMP-04: terminated employee)', async () => {
    accountUsable = false;
    await rejectsWith(toEmployees('GET', '/me', { role: 'PT' }), 401, 'SESSION_REVOKED');
  });

  it('answers 401 on the salary report and the PT commissions without a login', async () => {
    await rejectsWith(toSalaryReport('GET', '/', { role: null, query: { month: '2026-11' } }), 401, 'UNAUTHENTICATED');
    await rejectsWith(toPtCommissions('GET', '/', { role: null, query: { month: '2026-11' } }), 401, 'UNAUTHENTICATED');
  });
});

describe('POST /employees (createEmployee)', () => {
  const body = {
    fullName: 'Nguyen Van A',
    phoneNumber: '0901234567',
    email: 'a@example.com',
    role: 'RECEPTIONIST',
    hireDate: '2026-11-01',
    branchId: 1,
    baseSalary: 8000000,
  };

  it('UC 2.1: creates an employee for the Admin with 201 and a Location header', async () => {
    const calls = fakeService('createEmployee', async (b) => ({ employeeId: 21, ...b }));
    const res = await toEmployees('POST', '/', { body: { ...body, extra: 'x' } });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, EMPLOYEES_BASE + '/21');
    assert.deepEqual(res.body, { data: { employeeId: 21, ...body } });
    // Unknown keys are stripped before the service sees the body.
    assert.deepEqual(calls.calls[0].arguments, [body]);
    assert.deepEqual(logLines[0].fields, { employeeId: 21, role: 'RECEPTIONIST', by: ACCOUNT_OF_ROLE.ADMIN });
  });

  it('UC 2.1: trims the name and phone and lower-cases the email', async () => {
    const calls = fakeService('createEmployee', async (b) => ({ employeeId: 1, ...b }));
    await toEmployees('POST', '/', {
      body: { ...body, fullName: '  Nguyen Van A ', phoneNumber: ' 0901234567 ', email: '  A@Example.COM ' },
    });
    const sent = calls.calls[0].arguments[0];
    assert.equal(sent.fullName, 'Nguyen Van A');
    assert.equal(sent.phoneNumber, '0901234567');
    assert.equal(sent.email, 'a@example.com');
  });

  it('UC 2.1: coerces the branch id of the body to a number', async () => {
    const calls = fakeService('createEmployee', async (b) => ({ employeeId: 1, ...b }));
    await toEmployees('POST', '/', { body: { ...body, branchId: '3' } });
    assert.equal(calls.calls[0].arguments[0].branchId, 3);
  });

  it('UC 2.1: accepts an employee without a base salary', async () => {
    const { baseSalary, ...noSalary } = body;
    const calls = fakeService('createEmployee', async (b) => ({ employeeId: 1, ...b }));
    const res = await toEmployees('POST', '/', { body: noSalary });
    assert.equal(res.statusCode, 201);
    assert.equal('baseSalary' in calls.calls[0].arguments[0], false);
  });

  it('UC 2.1: only lets the Admin create an employee', async () => {
    const calls = fakeService('createEmployee', async () => ({ employeeId: 1 }));
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER']) {
      await rejectsWith(toEmployees('POST', '/', { role, body }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.1: EMP-02: creates a PT with a session commission of 0', async () => {
    const calls = fakeService('createEmployee', async (b) => ({ employeeId: 2, ...b }));
    const res = await toEmployees('POST', '/', { body: { ...body, role: 'PT', sessionCommission: 0 } });
    assert.equal(res.statusCode, 201);
    assert.equal(calls.calls[0].arguments[0].sessionCommission, 0);
  });

  it('UC 2.1: EMP-02: rejects a PT without a session commission with 422', async () => {
    const calls = fakeService('createEmployee', async () => ({ employeeId: 1 }));
    await rejectsWithDetails(toEmployees('POST', '/', { body: { ...body, role: 'PT' }, lang: 'en' }), [
      { field: 'sessionCommission', code: 'INVALID_VALUE', message: 'A PT needs a session commission (0 or more).' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.1: EMP-02: gives the Vietnamese text of the PT commission rule by default', async () => {
    await rejectsWithDetails(toEmployees('POST', '/', { body: { ...body, role: 'PT' } }), [
      { field: 'sessionCommission', message: 'PT cần có hoa hồng mỗi buổi (từ 0 trở lên).' },
    ]);
  });

  it('UC 2.1: EMP-02: rejects a session commission for a role other than PT with 422', async () => {
    for (const role of ['RECEPTIONIST', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN']) {
      await rejectsWithDetails(toEmployees('POST', '/', { body: { ...body, role, sessionCommission: 0 }, lang: 'en' }), [
        { field: 'sessionCommission', code: 'INVALID_VALUE', message: 'Only a PT has a session commission.' },
      ]);
    }
  });

  it('UC 2.1: EMP-02: rejects a negative session commission with 422', async () => {
    await rejectsWithDetails(toEmployees('POST', '/', { body: { ...body, role: 'PT', sessionCommission: -1 } }), [
      { field: 'sessionCommission', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.1: EMP-02: rejects a base salary of 0 with 422', async () => {
    await rejectsWithDetails(toEmployees('POST', '/', { body: { ...body, baseSalary: 0 } }), [
      { field: 'baseSalary', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.1: EMP-02: rejects a base salary that is not a whole number of VND with 422', async () => {
    await rejectsWithDetails(toEmployees('POST', '/', { body: { ...body, baseSalary: 1000.5 } }), [{ field: 'baseSalary' }]);
  });

  it('UC 2.1: rejects a base salary sent as text, because the body is not coerced', async () => {
    await rejectsWithDetails(toEmployees('POST', '/', { body: { ...body, baseSalary: '8000000' } }), [
      { field: 'baseSalary', code: 'INVALID_TYPE' },
    ]);
  });

  it('UC 2.1: rejects MEMBER as an employee role with 422', async () => {
    await rejectsWithDetails(toEmployees('POST', '/', { body: { ...body, role: 'MEMBER' } }), [
      { field: 'role', code: 'INVALID_VALUE' },
    ]);
  });

  it('UC 2.1: accepts every employee role', async () => {
    const calls = fakeService('createEmployee', async (b) => ({ employeeId: 1, ...b }));
    for (const role of ['RECEPTIONIST', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN']) {
      await toEmployees('POST', '/', { body: { ...body, role } });
    }
    await toEmployees('POST', '/', { body: { ...body, role: 'PT', sessionCommission: 50000 } });
    assert.deepEqual(
      calls.calls.map((c) => c.arguments[0].role),
      ['RECEPTIONIST', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN', 'PT'],
    );
  });

  it('UC 2.1: rejects a phone number with a + or fewer than 9 digits with 422', async () => {
    for (const phoneNumber of ['+84901234567', '12345678', '1234567890123456', '0901-234-567']) {
      await rejectsWithDetails(toEmployees('POST', '/', { body: { ...body, phoneNumber }, lang: 'en' }), [
        { field: 'phoneNumber', code: 'INVALID_FORMAT', message: 'Phone number must have 9-15 digits.' },
      ]);
    }
  });

  it('UC 2.1: accepts a phone number of 9 and of 15 digits', async () => {
    fakeService('createEmployee', async (b) => ({ employeeId: 1, ...b }));
    assert.equal((await toEmployees('POST', '/', { body: { ...body, phoneNumber: '123456789' } })).statusCode, 201);
    assert.equal((await toEmployees('POST', '/', { body: { ...body, phoneNumber: '123456789012345' } })).statusCode, 201);
  });

  it('UC 2.1: rejects an invalid email with 422', async () => {
    await rejectsWithDetails(toEmployees('POST', '/', { body: { ...body, email: 'not-an-email' } }), [
      { field: 'email', code: 'INVALID_FORMAT', message: 'Email không hợp lệ.' },
    ]);
  });

  it('UC 2.1: rejects a blank name and a name longer than 100 characters with 422', async () => {
    await rejectsWithDetails(toEmployees('POST', '/', { body: { ...body, fullName: '   ' } }), [
      { field: 'fullName', code: 'OUT_OF_RANGE' },
    ]);
    await rejectsWithDetails(toEmployees('POST', '/', { body: { ...body, fullName: 'a'.repeat(101) } }), [
      { field: 'fullName', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.1: rejects a hire date that is not a real day or not yyyy-MM-dd with 422', async () => {
    for (const hireDate of ['2026-02-31', '01/11/2026', '2026-11-1']) {
      await rejectsWithDetails(toEmployees('POST', '/', { body: { ...body, hireDate } }), [
        { field: 'hireDate', code: 'INVALID_FORMAT' },
      ]);
    }
  });

  it('UC 2.1: reports every missing field of an empty body', async () => {
    await rejectsWithDetails(toEmployees('POST', '/', { body: {} }), [
      { field: 'fullName', code: 'INVALID_TYPE', message: 'Trường này là bắt buộc.' },
      { field: 'phoneNumber' },
      { field: 'email' },
      { field: 'role' },
      { field: 'hireDate' },
      { field: 'branchId' },
    ]);
  });

  it('UC 2.1: passes a duplicate phone or email of the database on as 409 DUPLICATE_VALUE', async () => {
    fakeService('createEmployee', async () => {
      throw dbError(2627);
    });
    await rejectsWith(toEmployees('POST', '/', { body }), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.1: passes 409 BRANCH_ALREADY_HAS_MANAGER of the service on', async () => {
    fakeService('createEmployee', async () => {
      throw conflict('BRANCH_ALREADY_HAS_MANAGER', msg('Chi nhánh đã có quản lý.', 'The branch already has a manager.'));
    });
    await rejectsWith(toEmployees('POST', '/', { body: { ...body, role: 'BRANCH_MANAGER' } }), 409, 'BRANCH_ALREADY_HAS_MANAGER');
  });
});

describe('GET /employees (listEmployees)', () => {
  it('UC 2.25: uses page 1 and pageSize 20 by default and passes the caller', async () => {
    const meta = { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 };
    const calls = fakeService('listEmployees', async () => ({ data: [], meta }));
    const res = await toEmployees('GET', '/', { role: 'BRANCH_MANAGER' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [], meta });
    assert.deepEqual(calls.calls[0].arguments, [{ page: 1, pageSize: 20 }, userOf('BRANCH_MANAGER')]);
  });

  it('UC 2.25: converts the filters of the query string', async () => {
    const calls = fakeService('listEmployees', async () => ({ data: [], meta: {} }));
    await toEmployees('GET', '/', {
      query: {
        page: '2',
        pageSize: '50',
        branchId: '3',
        role: 'PT',
        status: 'WORKING',
        isSalaryMissing: 'true',
        q: '  Nguyen ',
      },
    });
    // isSalaryMissing stays the text 'true' or 'false' (an enum of strings, not a boolean).
    assert.deepEqual(calls.calls[0].arguments[0], {
      page: 2,
      pageSize: 50,
      branchId: 3,
      role: 'PT',
      status: 'WORKING',
      isSalaryMissing: 'true',
      q: 'Nguyen',
    });
  });

  it('UC 2.25: lets the Branch Manager and the Admin list employees only', async () => {
    for (const role of ['BRANCH_MANAGER', 'ADMIN']) {
      restoreFakes();
      installAuthFakes();
      fakeService('listEmployees', async () => ({ data: [], meta: {} }));
      assert.equal((await toEmployees('GET', '/', { role })).statusCode, 200, role);
    }
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR']) {
      await rejectsWith(toEmployees('GET', '/', { role }), 403, 'FORBIDDEN');
    }
  });

  it('UC 2.25: accepts both employee statuses of the API', async () => {
    const calls = fakeService('listEmployees', async () => ({ data: [], meta: {} }));
    for (const status of ['WORKING', 'LEFT']) await toEmployees('GET', '/', { query: { status } });
    assert.deepEqual(calls.calls.map((c) => c.arguments[0].status), ['WORKING', 'LEFT']);
  });

  it('UC 2.25: rejects the database spelling of a status with 422', async () => {
    await rejectsWithDetails(toEmployees('GET', '/', { query: { status: 'Working' } }), [
      { field: 'status', code: 'INVALID_VALUE' },
    ]);
  });

  it('UC 2.25: rejects the role MEMBER as a filter with 422', async () => {
    await rejectsWithDetails(toEmployees('GET', '/', { query: { role: 'MEMBER' } }), [{ field: 'role', code: 'INVALID_VALUE' }]);
  });

  it('UC 2.25: rejects an isSalaryMissing value other than true or false with 422', async () => {
    await rejectsWithDetails(toEmployees('GET', '/', { query: { isSalaryMissing: 'yes' } }), [
      { field: 'isSalaryMissing', code: 'INVALID_VALUE' },
    ]);
  });

  it('UC 2.25: API Contract 2.6: rejects a search text shorter than 3 characters after trimming', async () => {
    const calls = fakeService('listEmployees', async () => ({ data: [], meta: {} }));
    await rejectsWithDetails(toEmployees('GET', '/', { query: { q: '  ab  ' } }), [{ field: 'q', code: 'OUT_OF_RANGE' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.25: API Contract 2.6: accepts a search text of exactly 3 characters', async () => {
    const calls = fakeService('listEmployees', async () => ({ data: [], meta: {} }));
    await toEmployees('GET', '/', { query: { q: '090' } });
    assert.equal(calls.calls[0].arguments[0].q, '090');
  });

  it('UC 2.25: rejects a search text longer than 100 characters with 422', async () => {
    await rejectsWithDetails(toEmployees('GET', '/', { query: { q: 'a'.repeat(101) } }), [{ field: 'q', code: 'OUT_OF_RANGE' }]);
  });

  it('UC 2.25: rejects a pageSize over 100, a page under 1 and a bad branch id with 422', async () => {
    await rejectsWithDetails(toEmployees('GET', '/', { query: { page: '0', pageSize: '101', branchId: 'x' } }), [
      { field: 'page', code: 'OUT_OF_RANGE' },
      { field: 'pageSize', code: 'OUT_OF_RANGE' },
      { field: 'branchId' },
    ]);
  });

  it('UC 2.25: passes 403 BRANCH_SCOPE_VIOLATION of the service on', async () => {
    const { branchScopeViolation } = require('../../../src/shared/errors');
    fakeService('listEmployees', async () => {
      throw branchScopeViolation();
    });
    await rejectsWith(toEmployees('GET', '/', { role: 'BRANCH_MANAGER', query: { branchId: '2' } }), 403, 'BRANCH_SCOPE_VIOLATION');
  });
});

describe('GET /employees/:employeeId (getEmployee)', () => {
  it('UC 2.25: lets every employee read their own profile with "me"', async () => {
    for (const role of ['RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER', 'ADMIN']) {
      restoreFakes();
      installAuthFakes();
      const calls = fakeService('getEmployee', async (id) => ({ employeeId: id }));
      const res = await toEmployees('GET', '/me', { role });
      assert.equal(res.statusCode, 200, role);
      assert.deepEqual(calls.calls[0].arguments, ['me', userOf(role)]);
    }
  });

  it('UC 2.25: converts a numeric employee id to a number', async () => {
    const calls = fakeService('getEmployee', async (id) => ({ employeeId: id }));
    const res = await toEmployees('GET', '/7', { role: 'BRANCH_MANAGER' });
    assert.deepEqual(res.body, { data: { employeeId: 7 } });
    assert.deepEqual(calls.calls[0].arguments, [7, userOf('BRANCH_MANAGER')]);
  });

  it('UC 2.25: does not let a member read an employee', async () => {
    const calls = fakeService('getEmployee', async () => ({}));
    await rejectsWith(toEmployees('GET', '/me', { role: 'MEMBER' }), 403, 'FORBIDDEN');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.25: rejects an id that is neither "me" nor a positive number with 422', async () => {
    for (const id of ['abc', '0', '-1', '1.5', 'ME']) {
      await rejectsWithDetails(toEmployees('GET', '/' + id), [{ field: 'employeeId' }]);
    }
  });

  it('UC 2.25: passes 404 NOT_FOUND of the service on (an employee out of scope)', async () => {
    fakeService('getEmployee', async () => {
      throw notFound('employee');
    });
    await rejectsWith(toEmployees('GET', '/99', { role: 'PT' }), 404, 'NOT_FOUND');
  });
});

describe('PATCH /employees/:employeeId (updateEmployee)', () => {
  it('UC 2.25: updates the name and phone for the Admin and passes the caller', async () => {
    const calls = fakeService('updateEmployee', async (id, b) => ({ employeeId: id, ...b }));
    const res = await toEmployees('PATCH', '/7', { body: { fullName: ' New Name ', phoneNumber: '0912345678' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { employeeId: 7, fullName: 'New Name', phoneNumber: '0912345678' } });
    assert.deepEqual(calls.calls[0].arguments, [7, { fullName: 'New Name', phoneNumber: '0912345678' }, userOf('ADMIN')]);
    assert.deepEqual(logLines[0].fields, { employeeId: 7, by: ACCOUNT_OF_ROLE.ADMIN });
  });

  it('UC 2.25: EMP-02: accepts a session commission together with role PT', async () => {
    const calls = fakeService('updateEmployee', async (id, b) => ({ employeeId: id, ...b }));
    await toEmployees('PATCH', '/7', { body: { role: 'PT', sessionCommission: 100000 } });
    assert.deepEqual(calls.calls[0].arguments[1], { role: 'PT', sessionCommission: 100000 });
  });

  it('UC 2.25: accepts a role change without a session commission (the service asks for it for a PT)', async () => {
    const calls = fakeService('updateEmployee', async (id, b) => ({ employeeId: id, ...b }));
    await toEmployees('PATCH', '/7', { body: { role: 'INSTRUCTOR' } });
    assert.deepEqual(calls.calls[0].arguments[1], { role: 'INSTRUCTOR' });
  });

  it('UC 2.25: EMP-02: rejects a session commission without a role with 422', async () => {
    const calls = fakeService('updateEmployee', async () => ({}));
    await rejectsWithDetails(toEmployees('PATCH', '/7', { body: { sessionCommission: 1000 }, lang: 'en' }), [
      { field: 'sessionCommission', code: 'INVALID_VALUE', message: 'Send sessionCommission only with role PT.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.25: EMP-02: rejects a session commission with a role other than PT with 422', async () => {
    await rejectsWithDetails(toEmployees('PATCH', '/7', { body: { role: 'RECEPTIONIST', sessionCommission: 0 } }), [
      { field: 'sessionCommission', message: 'Chỉ nhập hoa hồng mỗi buổi khi vai trò là PT.' },
    ]);
  });

  it('UC 2.25: rejects an empty body with 422', async () => {
    await rejectsWithDetails(toEmployees('PATCH', '/7', { body: {}, lang: 'en' }), [
      { field: '', code: 'INVALID_VALUE', message: 'Send at least one field.' },
    ]);
    await rejectsWithDetails(toEmployees('PATCH', '/7', { body: {} }), [{ field: '', message: 'Cần gửi ít nhất một thông tin.' }]);
  });

  it('UC 2.25: rejects a body with only fields that cannot be changed here (they are stripped)', async () => {
    const calls = fakeService('updateEmployee', async () => ({}));
    await rejectsWithDetails(toEmployees('PATCH', '/7', { body: { email: 'a@example.com', branchId: 2 } }), [{ field: '' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.25: strips the email and branch from a body with other fields', async () => {
    const calls = fakeService('updateEmployee', async (id, b) => ({ employeeId: id, ...b }));
    await toEmployees('PATCH', '/7', { body: { fullName: 'A', email: 'a@example.com', branchId: 2 } });
    assert.deepEqual(calls.calls[0].arguments[1], { fullName: 'A' });
  });

  it('UC 2.25: rejects MEMBER as the new role, a bad phone and a negative commission with 422', async () => {
    await rejectsWithDetails(toEmployees('PATCH', '/7', { body: { role: 'MEMBER' } }), [{ field: 'role', code: 'INVALID_VALUE' }]);
    await rejectsWithDetails(toEmployees('PATCH', '/7', { body: { phoneNumber: '12ab' } }), [
      { field: 'phoneNumber', code: 'INVALID_FORMAT' },
    ]);
    await rejectsWithDetails(toEmployees('PATCH', '/7', { body: { role: 'PT', sessionCommission: -5 } }), [
      { field: 'sessionCommission', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.25: rejects "me" and other non-numeric ids with 422', async () => {
    await rejectsWithDetails(toEmployees('PATCH', '/me', { body: { fullName: 'A' } }), [{ field: 'employeeId' }]);
  });

  it('UC 2.25: only lets the Admin update an employee', async () => {
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER']) {
      await rejectsWith(toEmployees('PATCH', '/7', { role, body: { fullName: 'A' } }), 403, 'FORBIDDEN');
    }
  });

  it('UC 2.25: passes 422 of the service on when a new PT has no commission', async () => {
    fakeService('updateEmployee', async () => {
      throw validation([{ field: 'sessionCommission', code: 'REQUIRED', message: 'A PT needs a session commission (0 or more).' }]);
    });
    await rejectsWith(toEmployees('PATCH', '/7', { body: { role: 'PT' } }), 422, 'VALIDATION_ERROR');
  });

  it('UC 2.25: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('updateEmployee', async () => {
      throw notFound('employee');
    });
    await rejectsWith(toEmployees('PATCH', '/99', { body: { fullName: 'A' } }), 404, 'NOT_FOUND');
  });
});

describe('GET /employees/:employeeId/branch-assignments (listBranchAssignments)', () => {
  it('UC 2.25: lists the branch assignments of an employee for the Admin', async () => {
    const rows = [{ branchId: 1, startDate: '2026-01-01', endDate: null }];
    const calls = fakeService('listBranchAssignments', async () => rows);
    const res = await toEmployees('GET', '/7/branch-assignments');
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: rows });
    assert.deepEqual(calls.calls[0].arguments, [7]);
  });

  it('UC 2.25: only lets the Admin list branch assignments', async () => {
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER']) {
      await rejectsWith(toEmployees('GET', '/7/branch-assignments', { role }), 403, 'FORBIDDEN');
    }
  });

  it('UC 2.25: rejects a bad employee id with 422', async () => {
    await rejectsWithDetails(toEmployees('GET', '/0/branch-assignments'), [{ field: 'employeeId', code: 'OUT_OF_RANGE' }]);
  });

  it('UC 2.25: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('listBranchAssignments', async () => {
      throw notFound('employee');
    });
    await rejectsWith(toEmployees('GET', '/99/branch-assignments'), 404, 'NOT_FOUND');
  });
});

describe('POST /employees/:employeeId/branch-assignments (transferEmployee)', () => {
  it('UC 2.25: transfers an employee with 201 and no Location header', async () => {
    const calls = fakeService('transferEmployee', async (id, b) => ({ employeeId: id, ...b }));
    const res = await toEmployees('POST', '/7/branch-assignments', { body: { branchId: '2', startDate: '2026-12-01' } });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, undefined);
    assert.deepEqual(res.body, { data: { employeeId: 7, branchId: 2, startDate: '2026-12-01' } });
    assert.deepEqual(calls.calls[0].arguments, [7, { branchId: 2, startDate: '2026-12-01' }]);
    assert.deepEqual(logLines[0].fields, { employeeId: 7, branchId: 2, by: ACCOUNT_OF_ROLE.ADMIN });
  });

  it('UC 2.25: rejects a missing branch and start date with 422', async () => {
    const calls = fakeService('transferEmployee', async () => ({}));
    await rejectsWithDetails(toEmployees('POST', '/7/branch-assignments', { body: {} }), [
      { field: 'branchId' },
      { field: 'startDate' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.25: rejects a start date that is not a real day with 422', async () => {
    await rejectsWithDetails(toEmployees('POST', '/7/branch-assignments', { body: { branchId: 2, startDate: '2026-02-30' } }), [
      { field: 'startDate', code: 'INVALID_FORMAT', message: 'Ngày không hợp lệ (dạng yyyy-MM-dd).' },
    ]);
  });

  it('UC 2.25: only lets the Admin transfer an employee', async () => {
    await rejectsWith(
      toEmployees('POST', '/7/branch-assignments', { role: 'BRANCH_MANAGER', body: { branchId: 2, startDate: '2026-12-01' } }),
      403,
      'FORBIDDEN',
    );
  });

  it('UC 2.25: ASG-04: passes a start date in the past (422 of the service) on', async () => {
    fakeService('transferEmployee', async () => {
      throw validation([{ field: 'startDate', code: 'OUT_OF_RANGE', message: 'The date must be today or later.' }]);
    });
    await rejectsWith(toEmployees('POST', '/7/branch-assignments', { body: { branchId: 2, startDate: '2020-01-01' } }), 422, 'VALIDATION_ERROR');
  });

  it('UC 2.25: passes a foreign key error of the database on as 409 BUSINESS_RULE_VIOLATION', async () => {
    fakeService('transferEmployee', async () => {
      throw dbError(547);
    });
    await rejectsWith(toEmployees('POST', '/7/branch-assignments', { body: { branchId: 99, startDate: '2026-12-01' } }), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('POST /employees/:employeeId/terminate (terminateEmployee)', () => {
  it('UC 2.37: terminates an employee with the date and the caller', async () => {
    const calls = fakeService('terminateEmployee', async (id, date) => ({ employeeId: id, status: 'LEFT', terminationDate: date }));
    const res = await toEmployees('POST', '/7/terminate', { body: { terminationDate: '2026-12-31' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { employeeId: 7, status: 'LEFT', terminationDate: '2026-12-31' } });
    assert.deepEqual(calls.calls[0].arguments, [7, '2026-12-31', userOf('ADMIN')]);
    assert.deepEqual(logLines[0].fields, { employeeId: 7, by: ACCOUNT_OF_ROLE.ADMIN });
  });

  it('UC 2.37: rejects a missing or malformed termination date with 422', async () => {
    await rejectsWithDetails(toEmployees('POST', '/7/terminate', { body: {} }), [{ field: 'terminationDate', code: 'INVALID_TYPE' }]);
    await rejectsWithDetails(toEmployees('POST', '/7/terminate', { body: { terminationDate: '31/12/2026' } }), [
      { field: 'terminationDate', code: 'INVALID_FORMAT' },
    ]);
  });

  it('UC 2.37: only lets the Admin terminate an employee', async () => {
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER']) {
      await rejectsWith(toEmployees('POST', '/7/terminate', { role, body: { terminationDate: '2026-12-31' } }), 403, 'FORBIDDEN');
    }
  });

  it('UC 2.37: EMP-04: passes 409 GROUP_SESSIONS_NOT_RESOLVED of the service on', async () => {
    fakeService('terminateEmployee', async () => {
      throw conflict('GROUP_SESSIONS_NOT_RESOLVED', msg('Còn lớp nhóm.', 'The employee still has group sessions.'));
    });
    await rejectsWith(toEmployees('POST', '/7/terminate', { body: { terminationDate: '2026-12-31' } }), 409, 'GROUP_SESSIONS_NOT_RESOLVED');
  });

  it('UC 2.37: EMP-04: passes 403 FORBIDDEN of the service on', async () => {
    fakeService('terminateEmployee', async () => {
      throw forbidden();
    });
    await rejectsWith(toEmployees('POST', '/6/terminate', { body: { terminationDate: '2026-12-31' } }), 403, 'FORBIDDEN');
  });
});

describe('PATCH /employees/:employeeId/salary (updateSalary)', () => {
  it('UC 2.27: changes the base salary for the Admin', async () => {
    const calls = fakeService('updateSalary', async (id, b) => ({ employeeId: id, ...b }));
    const res = await toEmployees('PATCH', '/7/salary', { body: { baseSalary: 9000000 } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { employeeId: 7, baseSalary: 9000000 } });
    assert.deepEqual(calls.calls[0].arguments, [7, { baseSalary: 9000000 }]);
    assert.deepEqual(logLines[0].fields, { employeeId: 7, by: ACCOUNT_OF_ROLE.ADMIN });
  });

  it('UC 2.27: EMP-02: accepts a session commission of 0 alone', async () => {
    const calls = fakeService('updateSalary', async (id, b) => ({ employeeId: id, ...b }));
    await toEmployees('PATCH', '/7/salary', { body: { sessionCommission: 0 } });
    assert.deepEqual(calls.calls[0].arguments[1], { sessionCommission: 0 });
  });

  it('UC 2.27: rejects an empty body with 422', async () => {
    const calls = fakeService('updateSalary', async () => ({}));
    await rejectsWithDetails(toEmployees('PATCH', '/7/salary', { body: {}, lang: 'en' }), [
      { field: '', message: 'Send at least one field.' },
    ]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.27: EMP-02: rejects a base salary of 0 and a negative commission with 422', async () => {
    await rejectsWithDetails(toEmployees('PATCH', '/7/salary', { body: { baseSalary: 0, sessionCommission: -1 } }), [
      { field: 'baseSalary', code: 'OUT_OF_RANGE' },
      { field: 'sessionCommission', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.27: rejects a salary sent as text with 422', async () => {
    await rejectsWithDetails(toEmployees('PATCH', '/7/salary', { body: { baseSalary: '9000000' } }), [
      { field: 'baseSalary', code: 'INVALID_TYPE' },
    ]);
  });

  it('UC 2.27: only lets the Admin change a salary', async () => {
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER']) {
      await rejectsWith(toEmployees('PATCH', '/7/salary', { role, body: { baseSalary: 1 } }), 403, 'FORBIDDEN');
    }
  });

  it('UC 2.27: EMP-02: passes the 422 of the service on for a commission of an employee who is not a PT', async () => {
    fakeService('updateSalary', async () => {
      throw validation([{ field: 'sessionCommission', code: 'INVALID_VALUE', message: 'Only a PT has a session commission.' }]);
    });
    await rejectsWith(toEmployees('PATCH', '/7/salary', { body: { sessionCommission: 1000 } }), 422, 'VALIDATION_ERROR');
  });

  it('UC 2.27: passes 404 NOT_FOUND of the service on', async () => {
    fakeService('updateSalary', async () => {
      throw notFound('employee');
    });
    await rejectsWith(toEmployees('PATCH', '/99/salary', { body: { baseSalary: 1 } }), 404, 'NOT_FOUND');
  });
});

describe('GET /salary-report (getSalaryReport)', () => {
  it('UC 2.29: returns the report of a month for the Admin', async () => {
    const report = { month: '2026-11', rows: [] };
    const calls = fakeService('getSalaryReport', async () => report);
    const res = await toSalaryReport('GET', '/', { query: { month: '2026-11', branchId: '2' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: report });
    assert.deepEqual(calls.calls[0].arguments, [{ month: '2026-11', branchId: 2 }]);
  });

  it('UC 2.29: accepts a month without a branch', async () => {
    const calls = fakeService('getSalaryReport', async () => ({}));
    await toSalaryReport('GET', '/', { query: { month: '2026-01' } });
    assert.deepEqual(calls.calls[0].arguments, [{ month: '2026-01' }]);
  });

  it('UC 2.29: rejects a month that is not yyyy-MM with 422', async () => {
    for (const month of ['2026-13', '2026-00', '2026-1', '11-2026', '2026-11-01']) {
      await rejectsWithDetails(toSalaryReport('GET', '/', { query: { month }, lang: 'en' }), [
        { field: 'month', code: 'INVALID_FORMAT', message: 'Use the format yyyy-MM.' },
      ]);
    }
  });

  it('UC 2.29: rejects a missing month with 422', async () => {
    await rejectsWithDetails(toSalaryReport('GET', '/', { query: {} }), [{ field: 'month', code: 'INVALID_TYPE' }]);
  });

  it('UC 2.29: rejects a bad branch id with 422', async () => {
    await rejectsWithDetails(toSalaryReport('GET', '/', { query: { month: '2026-11', branchId: '-2' } }), [
      { field: 'branchId', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.29: only lets the Admin read the salary report', async () => {
    const calls = fakeService('getSalaryReport', async () => ({}));
    for (const role of ['MEMBER', 'RECEPTIONIST', 'PT', 'INSTRUCTOR', 'BRANCH_MANAGER']) {
      await rejectsWith(toSalaryReport('GET', '/', { role, query: { month: '2026-11' } }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });
});

describe('GET /pt-commissions (getPtCommissions)', () => {
  it('UC 2.28: lets a PT read their own commissions and passes the caller', async () => {
    const calls = fakeService('getPtCommissions', async () => ({ total: 0 }));
    const res = await toPtCommissions('GET', '/', { role: 'PT', query: { month: '2026-11' } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { total: 0 } });
    assert.deepEqual(calls.calls[0].arguments, [{ month: '2026-11' }, userOf('PT')]);
  });

  it('UC 2.28: lets the Admin choose a PT and a branch', async () => {
    const calls = fakeService('getPtCommissions', async () => ({}));
    await toPtCommissions('GET', '/', { role: 'ADMIN', query: { month: '2026-11', trainerId: '3', branchId: '1' } });
    assert.deepEqual(calls.calls[0].arguments, [{ month: '2026-11', trainerId: 3, branchId: 1 }, userOf('ADMIN')]);
  });

  it('UC 2.28: does not let other roles read PT commissions, not even a Branch Manager', async () => {
    for (const role of ALL_ROLES.filter((r) => r !== 'PT' && r !== 'ADMIN')) {
      await rejectsWith(toPtCommissions('GET', '/', { role, query: { month: '2026-11' } }), 403, 'FORBIDDEN');
    }
  });

  it('UC 2.28: rejects a bad month and a bad trainer id with 422', async () => {
    await rejectsWithDetails(toPtCommissions('GET', '/', { role: 'ADMIN', query: { month: '2026/11', trainerId: 'x' } }), [
      { field: 'month', code: 'INVALID_FORMAT', message: 'Tháng phải có dạng yyyy-MM.' },
      { field: 'trainerId' },
    ]);
  });

  it('UC 2.28: passes 403 FORBIDDEN of the service on when a PT asks for another trainer', async () => {
    fakeService('getPtCommissions', async () => {
      throw forbidden();
    });
    await rejectsWith(toPtCommissions('GET', '/', { role: 'PT', query: { month: '2026-11', trainerId: '9' } }), 403, 'FORBIDDEN');
  });
});
