'use strict';
// Unit tests of src/modules/member/member.routes.js (API Contract v1.2, Section 4.3; UC 2.5).
// The router runs with its real requireRole, validate and controller code. The member service is a fake,
// and db/unitOfWork is replaced before anything of src/ loads, so no database or network is used.
// req.user is set directly, as attachUser in app.js would set it.
const { describe, it, afterEach } = require('node:test');
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('../../helpers');

const unitOfWork = require('../../../src/db/unitOfWork');
unitOfWork.query = async () => {
  throw new Error('No database in unit tests.');
};
unitOfWork.withTransaction = fakeTransaction;

const { AppError, msg, notFound, forbidden } = require('../../../src/shared/errors');
const service = require('../../../src/modules/member/member.service');
const router = require('../../../src/modules/member/member.routes');

const ACCOUNT_OF_ROLE = { MEMBER: 1, RECEPTIONIST: 2, PT: 3, INSTRUCTOR: 4, BRANCH_MANAGER: 5, ADMIN: 6 };
const ALLOWED_ROLES = ['MEMBER', 'RECEPTIONIST', 'BRANCH_MANAGER', 'ADMIN'];

function userOf(role) {
  const accountId = ACCOUNT_OF_ROLE[role];
  return { accountId, role, personId: 100 + accountId, fullName: 'Test User', branchId: 1, branchName: 'Branch 1' };
}

// Sends a fake request through the router. Resolves with the response, or { matched: false } when no
// route answered; rejects with the error passed to next().
function send(method, url, opts = {}) {
  const { role = 'RECEPTIONIST', body, lang } = opts;
  const req = {
    method,
    url,
    originalUrl: '/api/v1/members' + url,
    baseUrl: '/api/v1/members',
    headers: {},
    query: {},
    body,
    lang,
    user: role ? userOf(role) : undefined,
  };
  return new Promise((resolve, reject) => {
    const res = {
      matched: true,
      statusCode: 200,
      body: undefined,
      status(code) {
        this.statusCode = code;
        return this;
      },
      setHeader() {},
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

function fakeService(name, impl) {
  useFakes(service, { [name]: impl });
  return service[name].mock;
}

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

const duplicate = (fields) =>
  new AppError(
    409,
    'DUPLICATE_VALUE',
    msg('Trùng.', 'Duplicate.'),
    fields.map((field) => ({ field, code: 'DUPLICATE_VALUE' })),
  );

afterEach(() => {
  restoreFakes();
});

describe('member.routes', () => {
  it('exports an Express router', () => {
    assert.equal(typeof router, 'function');
    assert.equal(typeof router.handle, 'function');
  });

  it('does not answer paths or methods that no route declares', async () => {
    assert.equal((await send('GET', '/7/packages')).matched, false);
    assert.equal((await send('POST', '/7', { body: { email: 'a@example.com' } })).matched, false);
    assert.equal((await send('DELETE', '/7')).matched, false);
  });
});

describe('GET /members/:memberId (getMember)', () => {
  it('UC 2.5: returns the profile in { data } and passes the caller and the numeric id', async () => {
    const profile = { memberId: 7, fullName: 'Nguyen Van A' };
    const calls = fakeService('getMember', async () => profile);
    const res = await send('GET', '/7');
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: profile });
    assert.deepEqual(calls.calls[0].arguments, [userOf('RECEPTIONIST'), 7]);
  });

  it('UC 2.5: passes "me" unchanged to the service', async () => {
    const calls = fakeService('getMember', async () => ({ memberId: 101 }));
    await send('GET', '/me', { role: 'MEMBER' });
    assert.deepEqual(calls.calls[0].arguments, [userOf('MEMBER'), 'me']);
  });

  it('UC 2.5: lets a Member, Receptionist, Branch Manager and Admin call the route', async () => {
    const calls = fakeService('getMember', async () => ({}));
    for (const role of ALLOWED_ROLES) {
      assert.equal((await send('GET', '/me', { role })).statusCode, 200, role);
    }
    assert.equal(calls.callCount(), ALLOWED_ROLES.length);
  });

  it('UC 2.5: answers 403 FORBIDDEN to a PT and an Instructor', async () => {
    const calls = fakeService('getMember', async () => ({}));
    for (const role of ['PT', 'INSTRUCTOR']) {
      await rejectsWith(send('GET', '/7', { role }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.5: answers 401 UNAUTHENTICATED without a logged-in user', async () => {
    const calls = fakeService('getMember', async () => ({}));
    await rejectsWith(send('GET', '/7', { role: null }), 401, 'UNAUTHENTICATED');
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.5: rejects an id that is neither "me" nor a positive whole number with 422', async () => {
    const calls = fakeService('getMember', async () => ({}));
    for (const id of ['abc', '0', '-1', '1.5', 'ME']) {
      await rejectsWithDetails(send('GET', '/' + id), [{ field: 'memberId' }]);
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.5: passes 404 NOT_FOUND from the service on', async () => {
    fakeService('getMember', async () => {
      throw notFound('member');
    });
    await rejectsWith(send('GET', '/99'), 404, 'NOT_FOUND');
  });

  it('UC 2.5: passes 403 FORBIDDEN from the service on when a Member asks for another member', async () => {
    fakeService('getMember', async () => {
      throw forbidden();
    });
    await rejectsWith(send('GET', '/8', { role: 'MEMBER' }), 403, 'FORBIDDEN');
  });
});

describe('PATCH /members/:memberId (updateMember)', () => {
  it('UC 2.5: updates the profile and passes the caller, the id and the trimmed body', async () => {
    const calls = fakeService('updateMember', async (user, id, b) => ({ memberId: id, ...b }));
    const res = await send('PATCH', '/7', {
      body: { phoneNumber: ' 0901234567 ', email: '  a@example.com ', fullName: ' Nguyen Van B ' },
    });
    assert.equal(res.statusCode, 200);
    const expected = { phoneNumber: '0901234567', email: 'a@example.com', fullName: 'Nguyen Van B' };
    assert.deepEqual(res.body, { data: { memberId: 7, ...expected } });
    assert.deepEqual(calls.calls[0].arguments, [userOf('RECEPTIONIST'), 7, expected]);
  });

  it('UC 2.5: lets a Member change their own phone and email with "me"', async () => {
    const calls = fakeService('updateMember', async () => ({}));
    await send('PATCH', '/me', { role: 'MEMBER', body: { phoneNumber: '0912345678', email: 'm@example.com' } });
    assert.deepEqual(calls.calls[0].arguments, [
      userOf('MEMBER'),
      'me',
      { phoneNumber: '0912345678', email: 'm@example.com' },
    ]);
  });

  it('UC 2.5: lets the service decide on the staff-only fields that a Member sends', async () => {
    // The schema accepts fullName etc. from everyone; the service answers 403 to a Member.
    const calls = fakeService('updateMember', async () => {
      throw forbidden(msg('Hội viên chỉ được đổi số điện thoại và email.', 'A member can change only the phone number and the email.'));
    });
    await rejectsWith(send('PATCH', '/me', { role: 'MEMBER', body: { fullName: 'X' } }), 403, 'FORBIDDEN');
    assert.equal(calls.callCount(), 1);
  });

  it('UC 2.5: accepts every staff-only field with a valid value', async () => {
    const calls = fakeService('updateMember', async () => ({}));
    const body = { fullName: 'A', nationalId: '012345678901', gender: 'FEMALE', dateOfBirth: '1990-05-20' };
    await send('PATCH', '/7', { role: 'ADMIN', body });
    assert.deepEqual(calls.calls[0].arguments[2], body);
  });

  it('UC 2.5: accepts both genders of the API', async () => {
    const calls = fakeService('updateMember', async () => ({}));
    for (const gender of ['MALE', 'FEMALE']) await send('PATCH', '/7', { body: { gender } });
    assert.deepEqual(calls.calls.map((c) => c.arguments[2].gender), ['MALE', 'FEMALE']);
  });

  it('UC 2.5: rejects the database spelling of a gender with 422', async () => {
    await rejectsWithDetails(send('PATCH', '/7', { body: { gender: 'Male' } }), [{ field: 'gender', code: 'INVALID_VALUE' }]);
  });

  it('UC 2.5: lets a Member, Receptionist, Branch Manager and Admin call the route', async () => {
    const calls = fakeService('updateMember', async () => ({}));
    for (const role of ALLOWED_ROLES) {
      assert.equal((await send('PATCH', '/me', { role, body: { email: 'a@example.com' } })).statusCode, 200, role);
    }
    assert.equal(calls.callCount(), ALLOWED_ROLES.length);
  });

  it('UC 2.5: answers 403 FORBIDDEN to a PT and an Instructor', async () => {
    const calls = fakeService('updateMember', async () => ({}));
    for (const role of ['PT', 'INSTRUCTOR']) {
      await rejectsWith(send('PATCH', '/7', { role, body: { email: 'a@example.com' } }), 403, 'FORBIDDEN');
    }
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.5: answers 401 UNAUTHENTICATED without a logged-in user', async () => {
    await rejectsWith(send('PATCH', '/7', { role: null, body: { email: 'a@example.com' } }), 401, 'UNAUTHENTICATED');
  });

  it('UC 2.5: rejects an empty body with 422 "Send at least one field."', async () => {
    const calls = fakeService('updateMember', async () => ({}));
    await rejectsWithDetails(send('PATCH', '/7', { body: {}, lang: 'en' }), [
      { field: '', code: 'INVALID_VALUE', message: 'Send at least one field.' },
    ]);
    await rejectsWithDetails(send('PATCH', '/7', { body: {} }), [{ field: '', message: 'Cần gửi ít nhất một thông tin.' }]);
    assert.equal(calls.callCount(), 0);
  });

  it('UC 2.5: rejects a missing body with 422', async () => {
    await rejectsWithDetails(send('PATCH', '/7', { body: undefined }), [{ field: '' }]);
  });

  it('UC 2.5: strips read-only fields such as the tier and account status', async () => {
    const calls = fakeService('updateMember', async () => ({}));
    await rejectsWithDetails(send('PATCH', '/7', { body: { tierId: 2, accountStatus: 'DISABLED' } }), [{ field: '' }]);
    await send('PATCH', '/7', { body: { email: 'a@example.com', tierId: 2, accountStatus: 'DISABLED' } });
    assert.deepEqual(calls.calls[0].arguments[2], { email: 'a@example.com' });
  });

  it('UC 2.5: accepts a phone number of 9 and 15 digits and one with a leading +', async () => {
    const calls = fakeService('updateMember', async () => ({}));
    for (const phoneNumber of ['123456789', '123456789012345', '+84901234567']) {
      await send('PATCH', '/7', { body: { phoneNumber } });
    }
    assert.deepEqual(calls.calls.map((c) => c.arguments[2].phoneNumber), ['123456789', '123456789012345', '+84901234567']);
  });

  it('UC 2.5: rejects a phone number that is too short, too long or has other characters with 422', async () => {
    for (const phoneNumber of ['12345678', '1234567890123456', '0901-234-567', '++84901234567']) {
      await rejectsWithDetails(send('PATCH', '/7', { body: { phoneNumber }, lang: 'en' }), [
        { field: 'phoneNumber', code: 'INVALID_FORMAT', message: 'Phone number must have 9-15 digits, with an optional +.' },
      ]);
    }
  });

  it('UC 2.5: gives the Vietnamese text of the phone rule by default', async () => {
    await rejectsWithDetails(send('PATCH', '/7', { body: { phoneNumber: '12' } }), [
      { field: 'phoneNumber', message: 'Số điện thoại phải có 9-15 chữ số, có thể bắt đầu bằng +.' },
    ]);
  });

  it('UC 2.5: rejects an invalid email and one longer than 100 characters with 422', async () => {
    await rejectsWithDetails(send('PATCH', '/7', { body: { email: 'not-an-email' } }), [
      { field: 'email', code: 'INVALID_FORMAT', message: 'Email không hợp lệ.' },
    ]);
    await rejectsWithDetails(send('PATCH', '/7', { body: { email: 'a'.repeat(95) + '@x.com' } }), [
      { field: 'email', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.5: rejects a blank full name and one longer than 100 characters with 422', async () => {
    await rejectsWithDetails(send('PATCH', '/7', { body: { fullName: '   ' } }), [{ field: 'fullName', code: 'OUT_OF_RANGE' }]);
    await rejectsWithDetails(send('PATCH', '/7', { body: { fullName: 'a'.repeat(101) } }), [
      { field: 'fullName', code: 'OUT_OF_RANGE' },
    ]);
  });

  it('UC 2.5: rejects a national ID that does not have exactly 12 digits with 422', async () => {
    for (const nationalId of ['01234567890', '0123456789012', '01234567890a']) {
      await rejectsWithDetails(send('PATCH', '/7', { body: { nationalId }, lang: 'en' }), [
        { field: 'nationalId', code: 'INVALID_FORMAT', message: 'National ID (CCCD) must have 12 digits.' },
      ]);
    }
  });

  it('UC 2.5: rejects a date of birth that is not a real yyyy-MM-dd day with 422', async () => {
    for (const dateOfBirth of ['2000-02-30', '20/05/1990', '1990-5-20']) {
      await rejectsWithDetails(send('PATCH', '/7', { body: { dateOfBirth } }), [{ field: 'dateOfBirth', code: 'INVALID_FORMAT' }]);
    }
  });

  it('UC 2.5: accepts 1900-01-01 as the earliest date of birth', async () => {
    const calls = fakeService('updateMember', async () => ({}));
    await send('PATCH', '/7', { body: { dateOfBirth: '1900-01-01' } });
    assert.equal(calls.calls[0].arguments[2].dateOfBirth, '1900-01-01');
  });

  it('UC 2.5: rejects a date of birth before 1900 or in the future with 422 "Date of birth must be a past date."', async () => {
    // Note: the rule also lets today through (d <= today()), although the message says "a past date".
    for (const dateOfBirth of ['1899-12-31', '2999-01-01']) {
      await rejectsWithDetails(send('PATCH', '/7', { body: { dateOfBirth }, lang: 'en' }), [
        { field: 'dateOfBirth', code: 'INVALID_VALUE', message: 'Date of birth must be a past date.' },
      ]);
    }
  });

  it('UC 2.5: reports every invalid field at once', async () => {
    await rejectsWithDetails(send('PATCH', '/abc', { body: { phoneNumber: '1', nationalId: '1', gender: 'X' } }), [
      { field: 'memberId' },
      { field: 'phoneNumber' },
      { field: 'nationalId' },
      { field: 'gender' },
    ]);
  });

  it('UC 2.5: passes 409 DUPLICATE_VALUE from the service on (ACC-01, ACC-05)', async () => {
    fakeService('updateMember', async () => {
      throw duplicate(['phoneNumber', 'email']);
    });
    await rejectsWith(send('PATCH', '/7', { body: { phoneNumber: '0901234567', email: 'b@example.com' } }), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.5: passes a unique key error from the database on as 409 DUPLICATE_VALUE', async () => {
    fakeService('updateMember', async () => {
      throw dbError(2627);
    });
    await rejectsWith(send('PATCH', '/7', { body: { email: 'b@example.com' } }), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.5: passes 404 NOT_FOUND from the service on', async () => {
    fakeService('updateMember', async () => {
      throw notFound('member');
    });
    await rejectsWith(send('PATCH', '/99', { body: { email: 'b@example.com' } }), 404, 'NOT_FOUND');
  });
});
