'use strict';
const { Router } = require('express');
const controller = require('./identity.controller');
const schemas = require('./identity.schemas');
const { validate } = require('../../middleware/validate');
const { loginLimiter } = require('../../middleware/security');
const { authenticate } = require('../../middleware/auth');

// Mounted at /api/v1/auth (API Contract, Table 13)
const router = Router();

router.post('/login', loginLimiter, validate({ body: schemas.loginBody }), controller.login);
router.post('/logout', authenticate, controller.logout);
router.get('/me', authenticate, controller.me);

module.exports = router;
