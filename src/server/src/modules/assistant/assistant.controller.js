'use strict';
// Express handlers of the AI assistant: the member is always req.user.personId (from the JWT).
const assistantService = require('./assistant.service');
const { ok, noContent } = require('../../shared/response');

// POST /ai/chat
async function chat(req, res) {
  ok(res, await assistantService.chat(req.user.personId, req.body, req.log, req.user.fullName));
}

// DELETE /ai/conversations/{conversationId}
async function deleteConversation(req, res) {
  assistantService.deleteConversation(req.user.personId, req.params.conversationId);
  noContent(res);
}

module.exports = { chat, deleteConversation };
