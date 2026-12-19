'use strict';
const { assert, rejectsWith, useFakes, restoreFakes } = require('../../helpers');
const { describe, it, afterEach } = require('node:test');

const service = require('../../../src/modules/identity/identity.service');
const { AppError, msg, notFound, conflict } = require('../../../src/shared/errors');
const controller = require('../../../src/modules/identity/identity.controller');

const FORGOT_VI = 'Nếu email thuộc một tài khoản đang hoạt động, liên kết đặt lại mật khẩu đã được gửi.';
const FORGOT_EN = 'If the email belongs to an active account, a reset link has been sent.';

function fakeRes() {
  const res = {
    statusCode: null,
    body: undefined,
    jsonCalls: 0,
    ended: false,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.jsonCalls += 1;
      res.body = body;
      return res;
    },
    end() {
      res.ended = true;
      return res;
    },
  };
  return res;
}

function fakeLog() {
  const log = {
    infos: [],
    errors: [],
    info(...args) {
      log.infos.push(args);
    },
    error(...args) {
      log.errors.push(args);
    },
  };
  return log;
}

function fakeReq(parts) {
  return { body: {}, params: {}, log: fakeLog(), ...parts };
}

const adminUser = { accountId: 1, role: 'ADMIN', personId: 10, fullName: 'Admin', branchId: null, branchName: null };
const memberUser = { accountId: 7, role: 'MEMBER', personId: 70, fullName: 'Member', branchId: null, branchName: null };

afterEach(() => restoreFakes());

describe('login', () => {
  it('UC 2.2: login passes the body to the service and answers 200 with the result', async () => {
    const result = { accessToken: 'tok', tokenType: 'Bearer', expiresIn: 3600, user: memberUser };
    let received;
    useFakes(service, {
      login: async (body) => {
        received = body;
        return result;
      },
    });
    const req = fakeReq({ body: { email: 'a@b.c', password: 'secret123' } });
    const res = fakeRes();

    await controller.login(req, res);

    assert.deepEqual(received, { email: 'a@b.c', password: 'secret123' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: result });
  });

  it('UC 2.2: login logs the account id and the role of the user', async () => {
    const result = { accessToken: 'tok', tokenType: 'Bearer', expiresIn: 3600, user: memberUser };
    useFakes(service, { login: async () => result });
    const req = fakeReq({ body: { email: 'a@b.c', password: 'x' } });

    await controller.login(req, fakeRes());

    assert.equal(req.log.infos.length, 1);
    assert.deepEqual(req.log.infos[0][0], { accountId: 7, role: 'MEMBER' });
    assert.equal(req.log.infos[0][1], 'Login');
  });

  it('UC 2.2: login rejects with 401 INVALID_CREDENTIALS and sends nothing for a wrong password', async () => {
    useFakes(service, {
      login: async () => {
        throw new AppError(401, 'INVALID_CREDENTIALS', msg('Sai', 'Wrong email or password.'));
      },
    });
    const req = fakeReq({ body: { email: 'a@b.c', password: 'bad' } });
    const res = fakeRes();

    await rejectsWith(controller.login(req, res), 401, 'INVALID_CREDENTIALS');
    assert.equal(res.statusCode, null);
    assert.equal(res.jsonCalls, 0);
    assert.equal(req.log.infos.length, 0);
  });

  it('UC 2.2: login rejects with 403 ACCOUNT_DISABLED for a disabled account', async () => {
    useFakes(service, {
      login: async () => {
        throw new AppError(403, 'ACCOUNT_DISABLED', msg('Khóa', 'The account is disabled.'));
      },
    });
    const res = fakeRes();

    await rejectsWith(controller.login(fakeReq({ body: {} }), res), 403, 'ACCOUNT_DISABLED');
    assert.equal(res.jsonCalls, 0);
  });
});

describe('logout', () => {
  it('UC 2.2: logout answers 204 with no body', async () => {
    const req = fakeReq({ user: memberUser });
    const res = fakeRes();

    await controller.logout(req, res);

    assert.equal(res.statusCode, 204);
    assert.equal(res.ended, true);
    assert.equal(res.jsonCalls, 0);
  });

  it('UC 2.2: logout calls no service because tokens are not stored', async () => {
    let called = false;
    const markCalled = async () => {
      called = true;
    };
    useFakes(service, {
      login: markCalled,
      changePassword: markCalled,
      requestPasswordReset: markCalled,
      resetPassword: markCalled,
      setAccountStatus: markCalled,
    });

    await controller.logout(fakeReq({ user: memberUser }), fakeRes());

    assert.equal(called, false);
  });

  it('UC 2.2: logout logs the account id of the user', async () => {
    const req = fakeReq({ user: memberUser });

    await controller.logout(req, fakeRes());

    assert.equal(req.log.infos.length, 1);
    assert.deepEqual(req.log.infos[0][0], { accountId: 7 });
    assert.equal(req.log.infos[0][1], 'Logout');
  });
});

describe('me', () => {
  it('UC 2.2: me answers 200 with the user of the request', async () => {
    const req = fakeReq({ user: memberUser });
    const res = fakeRes();

    await controller.me(req, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: memberUser });
  });
});

describe('changePassword', () => {
  it('UC 2.4: changePassword passes the user and the body to the service and answers 200', async () => {
    const result = { accessToken: 'new', tokenType: 'Bearer', expiresIn: 3600 };
    let receivedUser;
    let receivedBody;
    useFakes(service, {
      changePassword: async (user, body) => {
        receivedUser = user;
        receivedBody = body;
        return result;
      },
    });
    const body = { currentPassword: 'old12345', newPassword: 'new12345' };
    const req = fakeReq({ user: memberUser, body });
    const res = fakeRes();

    await controller.changePassword(req, res);

    assert.equal(receivedUser, memberUser);
    assert.deepEqual(receivedBody, body);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: result });
  });

  it('UC 2.4: changePassword logs the account id after the change', async () => {
    useFakes(service, { changePassword: async () => ({ accessToken: 't', tokenType: 'Bearer', expiresIn: 1 }) });
    const req = fakeReq({ user: memberUser, body: {} });

    await controller.changePassword(req, fakeRes());

    assert.equal(req.log.infos.length, 1);
    assert.deepEqual(req.log.infos[0][0], { accountId: 7 });
    assert.equal(req.log.infos[0][1], 'Password changed');
  });

  it('UC 2.4: changePassword rejects with 401 INVALID_CREDENTIALS for a wrong current password', async () => {
    useFakes(service, {
      changePassword: async () => {
        throw new AppError(401, 'INVALID_CREDENTIALS', msg('Sai', 'The current password is wrong.'));
      },
    });
    const req = fakeReq({ user: memberUser, body: {} });
    const res = fakeRes();

    await rejectsWith(controller.changePassword(req, res), 401, 'INVALID_CREDENTIALS');
    assert.equal(res.jsonCalls, 0);
    assert.equal(req.log.infos.length, 0);
  });

  it('UC 2.4: changePassword rejects with 401 SESSION_REVOKED when the password changed on another device', async () => {
    useFakes(service, {
      changePassword: async () => {
        throw new AppError(401, 'SESSION_REVOKED', msg('Hết', 'The session is no longer valid.'));
      },
    });
    const res = fakeRes();

    await rejectsWith(controller.changePassword(fakeReq({ user: memberUser }), res), 401, 'SESSION_REVOKED');
    assert.equal(res.jsonCalls, 0);
  });
});

describe('forgotPassword', () => {
  it('UC 2.3: forgotPassword passes the body, the language and the logger to the service', async () => {
    let args;
    useFakes(service, {
      requestPasswordReset: async (...a) => {
        args = a;
      },
    });
    const req = fakeReq({ body: { email: 'a@b.c' }, lang: 'en' });

    await controller.forgotPassword(req, fakeRes());

    assert.deepEqual(args[0], { email: 'a@b.c' });
    assert.equal(args[1], 'en');
    assert.equal(args[2], req.log);
  });

  it('UC 2.3: forgotPassword answers 202 with the English message for lang en', async () => {
    useFakes(service, { requestPasswordReset: async () => undefined });
    const res = fakeRes();

    await controller.forgotPassword(fakeReq({ body: { email: 'a@b.c' }, lang: 'en' }), res);

    assert.equal(res.statusCode, 202);
    assert.deepEqual(res.body, { data: { message: FORGOT_EN } });
  });

  it('UC 2.3: forgotPassword answers 202 with the Vietnamese message for lang vi', async () => {
    useFakes(service, { requestPasswordReset: async () => undefined });
    const res = fakeRes();

    await controller.forgotPassword(fakeReq({ body: { email: 'a@b.c' }, lang: 'vi' }), res);

    assert.equal(res.statusCode, 202);
    assert.deepEqual(res.body, { data: { message: FORGOT_VI } });
  });

  it('UC 2.3: forgotPassword falls back to the Vietnamese message for an unknown or missing language', async () => {
    useFakes(service, { requestPasswordReset: async () => undefined });
    const resUnknown = fakeRes();
    const resMissing = fakeRes();

    await controller.forgotPassword(fakeReq({ body: { email: 'a@b.c' }, lang: 'fr' }), resUnknown);
    await controller.forgotPassword(fakeReq({ body: { email: 'a@b.c' } }), resMissing);

    assert.equal(resUnknown.statusCode, 202);
    assert.deepEqual(resUnknown.body, { data: { message: FORGOT_VI } });
    assert.equal(resMissing.statusCode, 202);
    assert.deepEqual(resMissing.body, { data: { message: FORGOT_VI } });
  });

  it('UC 2.3: forgotPassword gives the same answer for a known and an unknown email (UC 2.3)', async () => {
    useFakes(service, { requestPasswordReset: async () => undefined });
    const resKnown = fakeRes();
    const resUnknown = fakeRes();

    await controller.forgotPassword(fakeReq({ body: { email: 'member@fitlife.vn' }, lang: 'en' }), resKnown);
    await controller.forgotPassword(fakeReq({ body: { email: 'nobody@nowhere.vn' }, lang: 'en' }), resUnknown);

    assert.equal(resKnown.statusCode, resUnknown.statusCode);
    assert.deepEqual(resKnown.body, resUnknown.body);
  });

  it('UC 2.3: forgotPassword rejects with 503 SERVICE_UNAVAILABLE when the mail server is down', async () => {
    useFakes(service, {
      requestPasswordReset: async () => {
        throw new AppError(503, 'SERVICE_UNAVAILABLE', msg('Lỗi', 'The email cannot be sent now, try again later.'));
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.forgotPassword(fakeReq({ body: { email: 'a@b.c' }, lang: 'en' }), res),
      503,
      'SERVICE_UNAVAILABLE',
    );
    assert.equal(res.statusCode, null);
    assert.equal(res.jsonCalls, 0);
  });
});

describe('resetPassword', () => {
  it('UC 2.3: resetPassword passes the body to the service and answers 204', async () => {
    let received;
    useFakes(service, {
      resetPassword: async (body) => {
        received = body;
      },
    });
    const body = { resetToken: 'reset-token', newPassword: 'new12345' };
    const req = fakeReq({ body });
    const res = fakeRes();

    await controller.resetPassword(req, res);

    assert.deepEqual(received, body);
    assert.equal(res.statusCode, 204);
    assert.equal(res.ended, true);
    assert.equal(res.jsonCalls, 0);
  });

  it('UC 2.3: resetPassword logs the reset without the token', async () => {
    useFakes(service, { resetPassword: async () => undefined });
    const req = fakeReq({ body: { resetToken: 'secret-token', newPassword: 'new12345' } });

    await controller.resetPassword(req, fakeRes());

    assert.equal(req.log.infos.length, 1);
    assert.deepEqual(req.log.infos[0], ['Password reset with an email link']);
    assert.ok(!JSON.stringify(req.log.infos).includes('secret-token'));
  });

  it('UC 2.3: resetPassword rejects with 401 TOKEN_EXPIRED for an expired or used link', async () => {
    useFakes(service, {
      resetPassword: async () => {
        throw new AppError(401, 'TOKEN_EXPIRED', msg('Hết hạn', 'The reset link has expired or was already used.'));
      },
    });
    const req = fakeReq({ body: { resetToken: 'old', newPassword: 'new12345' } });
    const res = fakeRes();

    await rejectsWith(controller.resetPassword(req, res), 401, 'TOKEN_EXPIRED');
    assert.equal(res.statusCode, null);
    assert.equal(res.ended, false);
    assert.equal(req.log.infos.length, 0);
  });
});

describe('setAccountStatus', () => {
  it('UC 2.5, 2.25: setAccountStatus passes the account id, the status and the admin to the service', async () => {
    let args;
    useFakes(service, {
      setAccountStatus: async (...a) => {
        args = a;
        return { accountId: 7, status: 'ACTIVE' };
      },
    });
    const req = fakeReq({ user: adminUser, params: { accountId: 7 }, body: { status: 'ACTIVE' } });

    await controller.setAccountStatus(req, fakeRes());

    assert.equal(args[0], 7);
    assert.equal(args[1], 'ACTIVE');
    assert.equal(args[2], adminUser);
  });

  it('UC 2.5, 2.25: setAccountStatus answers 200 with the result of the service', async () => {
    const result = { accountId: 7, status: 'DISABLED', cancelledAppointments: 2 };
    useFakes(service, { setAccountStatus: async () => result });
    const req = fakeReq({ user: adminUser, params: { accountId: 7 }, body: { status: 'DISABLED' } });
    const res = fakeRes();

    await controller.setAccountStatus(req, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: result });
  });

  it('UC 2.5, 2.25: setAccountStatus logs the account, the new status and the admin who changed it', async () => {
    useFakes(service, { setAccountStatus: async () => ({ accountId: 7, status: 'DISABLED' }) });
    const req = fakeReq({ user: adminUser, params: { accountId: 7 }, body: { status: 'DISABLED' } });

    await controller.setAccountStatus(req, fakeRes());

    assert.equal(req.log.infos.length, 1);
    assert.deepEqual(req.log.infos[0][0], { accountId: 7, status: 'DISABLED', by: 1 });
    assert.equal(req.log.infos[0][1], 'Account status changed');
  });

  it('UC 2.5, 2.25: setAccountStatus rejects with 409 CANNOT_DISABLE_OWN_ACCOUNT when the admin locks themselves', async () => {
    useFakes(service, {
      setAccountStatus: async () => {
        throw conflict('CANNOT_DISABLE_OWN_ACCOUNT', msg('Không', 'You cannot lock your own account.'));
      },
    });
    const req = fakeReq({ user: adminUser, params: { accountId: 1 }, body: { status: 'DISABLED' } });
    const res = fakeRes();

    await rejectsWith(controller.setAccountStatus(req, res), 409, 'CANNOT_DISABLE_OWN_ACCOUNT');
    assert.equal(res.jsonCalls, 0);
    assert.equal(req.log.infos.length, 0);
  });

  it('UC 2.5, 2.25: setAccountStatus rejects with 404 NOT_FOUND for an unknown account', async () => {
    useFakes(service, {
      setAccountStatus: async () => {
        throw notFound('account');
      },
    });
    const req = fakeReq({ user: adminUser, params: { accountId: 999 }, body: { status: 'ACTIVE' } });
    const res = fakeRes();

    await rejectsWith(controller.setAccountStatus(req, res), 404, 'NOT_FOUND');
    assert.equal(res.jsonCalls, 0);
  });

  it('UC 2.5, 2.25: setAccountStatus rejects with 409 ACCOUNT_PERMANENTLY_DISABLED for an employee who has left (EMP-04)', async () => {
    useFakes(service, {
      setAccountStatus: async () => {
        throw conflict('ACCOUNT_PERMANENTLY_DISABLED', msg('Nghỉ', 'The employee has left, the account cannot be unlocked.'));
      },
    });
    const req = fakeReq({ user: adminUser, params: { accountId: 5 }, body: { status: 'ACTIVE' } });
    const res = fakeRes();

    await rejectsWith(controller.setAccountStatus(req, res), 409, 'ACCOUNT_PERMANENTLY_DISABLED');
    assert.equal(res.jsonCalls, 0);
  });
});
