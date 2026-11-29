'use strict';
// Express handlers of the member profile endpoints: read the request, call the service, send the answer.
const memberService = require('./member.service');
const { ok } = require('../../shared/response');

// GET /members/{memberId}
async function getMember(req, res) {
  ok(res, await memberService.getMember(req.user, req.params.memberId));
}

// PATCH /members/{memberId}
async function updateMember(req, res) {
  ok(res, await memberService.updateMember(req.user, req.params.memberId, req.body));
}

module.exports = { getMember, updateMember };
