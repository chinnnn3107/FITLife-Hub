'use strict';
const service = require('./identity.service');
const { ok, noContent } = require('../../shared/response');

async function login(req, res) {
  const result = await service.login(req.body);
  req.log.info({ accountId: result.user.accountId, role: result.user.role }, 'Login');
  ok(res, result);
}

/** Tokens are not stored, so logout writes nothing: the client deletes its token (API Contract 3.1). */
async function logout(req, res) {
  req.log.info({ accountId: req.user.accountId }, 'Logout');
  noContent(res);
}

/** The user of the token, read again from the database by authenticate. */
async function me(req, res) {
  ok(res, req.user);
}

async function changePassword(req, res) {
  const result = await service.changePassword(req.user, req.body);
  req.log.info({ accountId: req.user.accountId }, 'Password changed');
  ok(res, result);
}

const FORGOT_MESSAGE = {
  vi: 'Nếu email thuộc một tài khoản đang hoạt động, liên kết đặt lại mật khẩu đã được gửi.',
  en: 'If the email belongs to an active account, a reset link has been sent.',
};

/** Always 202 with the same message, so nobody can tell which emails exist (UC 2.3). */
async function forgotPassword(req, res) {
  await service.requestPasswordReset(req.body, req.lang, req.log);
  res.status(202).json({ data: { message: FORGOT_MESSAGE[req.lang] || FORGOT_MESSAGE.vi } });
}

async function resetPassword(req, res) {
  await service.resetPassword(req.body);
  req.log.info('Password reset with an email link');
  noContent(res);
}

/** PATCH /accounts/{accountId}/status: the Admin locks or unlocks an account. */
async function setAccountStatus(req, res) {
  const result = await service.setAccountStatus(req.params.accountId, req.body.status, req.user);
  req.log.info({ accountId: result.accountId, status: result.status, by: req.user.accountId }, 'Account status changed');
  ok(res, result);
}

module.exports = { login, logout, me, changePassword, forgotPassword, resetPassword, setAccountStatus };
