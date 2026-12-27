'use strict';
/**
 * The AI assistant on the real database of .env (read only, nothing is written). Run:
 *   $env:SQL_TEST_ENABLED='1'; node --test tests/integration/assistant-sql.integration.test.js
 * Asks the 8 suggested questions of the chat widget as member 1 of the demo seed and checks the answers come from SQL.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('the 8 suggested questions are answered from FITLifeDB', { skip: process.env.SQL_TEST_ENABLED !== '1', timeout: 60000 }, async () => {
  require('dotenv').config({ quiet: true });
  process.env.GEMINI_API_KEY = ''; // FALLBACK mode: the test never calls a real model, even when .env holds a key
  process.env.LOG_LEVEL ??= 'error';
  process.env.JWT_SECRET ??= require('node:crypto').randomBytes(48).toString('hex');
  const service = require('../../src/modules/assistant/assistant.service');
  const { closePool } = require('../../src/db/pool');
  const memberId = Number(process.env.AI_TEST_MEMBER_ID || 1);
  try {
    const questions = [
      ['Gói 3 tháng giá bao nhiêu?', 'view:PACKAGE'],
      ['Tôi còn bao nhiêu buổi PT?', 'view:PURCHASED_PACKAGE'],
      ['Tôi có bao nhiêu điểm hội viên?', 'view:MEMBER'],
      ['Lịch PT của tôi sắp tới là khi nào?', 'view:PT_APPOINTMENT'],
      ['Các chi nhánh mở cửa lúc mấy giờ?', 'view:BRANCH'],
      ['Bình nước giá bao nhiêu?', 'view:PRODUCT_VARIANT'],
      ['Các hạng hội viên được giảm giá bao nhiêu?', 'view:MEMBER_TIER'],
      ['Tháng này có khuyến mãi không?', 'faq:1'],
    ];
    for (const [message, source] of questions) {
      const r = await service.chat(memberId, { message, language: 'vi' });
      console.log(`\n> ${message}\n${r.answer}`);
      assert.ok(r.sources.includes(source), message);
      assert.ok(r.answer.trim().length > 0, message);
      assert.equal(r.isRefused, false);
    }
  } finally {
    await closePool();
  }
});
