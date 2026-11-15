'use strict';

const { Router } = require('express');
const controller = require('./identity.controller');
const schemas = require('./identity.schemas');
const { validate } = require('../../middleware/validate');
const { loginLimiter } = require('../../middleware/security');
const { authenticate } = require('../../middleware/auth');

// Mounted at /api/v1/auth.
const router = Router();

// Login and session.
router.post(
  '/login',
  loginLimiter,
  validate({ body: schemas.loginBody }),
  controller.login,
);

router.post('/logout', authenticate, controller.logout);

router.get('/me', authenticate, controller.me);

// Change password.
router.post(
  '/password/change',
  authenticate,
  validate({ body: schemas.changePasswordBody }),
  controller.changePassword,
);

// Request a password reset email.
router.post(
  '/password/forgot',
  loginLimiter,
  validate({ body: schemas.forgotPasswordBody }),
  controller.forgotPassword,
);

// Reset password using the reset token.
router.post(
  '/password/reset',
  loginLimiter,
  validate({ body: schemas.resetPasswordBody }),
  controller.resetPassword,
);

module.exports = router;