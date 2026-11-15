'use strict';
const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../../config/env');
const repo = require('./identity.repository');
const { authenticate, publicUser, assertActive } = require('../../middleware/authenticate');
const { validate } = require('../../middleware/validate');
const { ok, noContent } = require('../../shared/response');
const { fail } = require('../../shared/salesUtils');
const router = Router();
router.post('/login', rateLimit({ windowMs: 60000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false,
  handler: (_req,_res,next) => { try { fail(429,'RATE_LIMITED','Quá nhiều lần đăng nhập.','Too many login attempts.'); } catch(e) { next(e); } } }),
  validate({ body: z.object({ email: z.email().max(100), password: z.string().min(1).max(200) }) }), async (req,res) => {
    if (env.jwt.secret.length < 32) fail(503,'SERVICE_UNAVAILABLE','Chưa cấu hình khóa đăng nhập (ít nhất 32 ký tự).','Configure JWT_SECRET with at least 32 characters.');
    const row = await repo.byEmail(req.body.email);
    // Fixed dummy hash keeps absent accounts on the password verification path.
    const valid = await bcrypt.compare(req.body.password, row?.passwordHash || '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u');
    if (!row || !valid) fail(401,'UNAUTHENTICATED','Email hoặc mật khẩu không đúng.','Invalid email or password.');
    assertActive(row);
    ok(res, { accessToken: jwt.sign({},env.jwt.secret,{ algorithm:'HS256',subject:String(row.accountId),expiresIn:env.jwt.expiresIn }), user:publicUser(row) });
  });
router.get('/me', authenticate, (req,res) => ok(res,req.user));
router.post('/logout', authenticate, (_req,res) => noContent(res));
module.exports = router;
