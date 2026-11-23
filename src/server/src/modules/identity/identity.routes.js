'use strict';
const { Router } = require('express');
const controller = require('./identity.controller');
const schemas = require('./identity.schemas');
const { validate } = require('../../middleware/validate');
const { loginLimiter } = require('../../middleware/security');
const { authenticate, requireRole } = require('../../middleware/auth');

// Mounted at /api/v1/auth (API Contract, Table 13)
const router = Router();

router.post('/login', loginLimiter, validate({ body: schemas.loginBody }), controller.login);
router.post('/logout', authenticate, controller.logout);
router.get('/me', authenticate, controller.me);

// Passwords (UC 2.3, UC 2.4). The two public calls share the login limit (10 per minute per IP).
router.post('/password/change', authenticate, validate({ body: schemas.changePasswordBody }), controller.changePassword);
router.post('/password/forgot', loginLimiter, validate({ body: schemas.forgotPasswordBody }), controller.forgotPassword);
router.post('/password/reset', loginLimiter, validate({ body: schemas.resetPasswordBody }), controller.resetPassword);

// Mounted at /api/v1/accounts (API Contract, Table 13). Only the Admin locks or unlocks accounts (ACC-08).
// req.user comes from attachUser in app.js, so requireRole answers 401 without a login.
const accounts = Router();

accounts.patch(
  '/:accountId/status',
  requireRole('ADMIN'),
  validate({ params: schemas.accountParams, body: schemas.accountStatusBody }),
  controller.setAccountStatus,
);

module.exports = { auth: router, accounts };
