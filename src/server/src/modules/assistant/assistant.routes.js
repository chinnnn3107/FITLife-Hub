'use strict';
const { Router } = require('express');
const { z } = require('zod');
const rateLimit = require('express-rate-limit');
const { validate } = require('../../middleware/validate');
const { requireRole, ROLES } = require('../../middleware/auth');
const { AppError, msg } = require('../../shared/errors');
const controller = require('./assistant.controller');

/**
 * AI Assistant (API Contract v1.2, Section 4.12; UC 2.38, 2.39). Mounted at /ai. Member role only.
 *   POST   /ai/chat                               ask a question (read-only answer)
 *   DELETE /ai/conversations/{conversationId}     clear the own short-lived history (204; 404 for another member's)
 */
const router = Router();
const MEM = requireRole(ROLES.MEMBER);

// Guardrail document: 10 chat requests a minute per Member account (on top of the general 300 per IP).
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7', // also sets Retry-After on 429
  legacyHeaders: false,
  keyGenerator: (req) => `account:${req.user.accountId ?? `member:${req.user.personId}`}`,
  handler: (_req, _res, next) =>
    next(new AppError(429, 'RATE_LIMITED', msg('Bạn hỏi quá nhanh, vui lòng thử lại sau ít phút.', 'Too many questions, try again in a minute.'))),
});

// strictObject: identity overrides (memberId, accountId, ...) or any unknown field -> 422. The member comes from the JWT.
const chatBody = z.strictObject({
  message: z.string().min(1).max(500).refine((s) => s.trim().length > 0, { message: 'The message must not be blank.' }),
  language: z.enum(['vi', 'en']),
  conversationId: z.number().int().positive().optional(),
});
const noQuery = z.strictObject({});
const conversationParams = z.object({ conversationId: z.coerce.number().int().positive().max(2 ** 31 - 1) });

router.post('/chat', MEM, chatLimiter, validate({ query: noQuery, body: chatBody }), controller.chat);
router.delete('/conversations/:conversationId', MEM, validate({ params: conversationParams, query: noQuery }), controller.deleteConversation);

module.exports = router;
