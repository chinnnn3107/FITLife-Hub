"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const identity = require("../../../src/modules/identity/identity.repository");
const { signAccessToken } = require("../../../src/modules/identity/tokenService");

async function createFitLifeRequest(baseUrl) {
  const accounts = [
    ["admin", 6, "ADMIN"],
    ["manager", 1, "BRANCH_MANAGER"],
    ["desk", 2, "RECEPTIONIST"],
    ["deskB2", 7, "RECEPTIONIST"],
    ["member", 11, "MEMBER"],
  ];
  const tokens = {};
  for (const [name, id, role] of accounts) {
    const account = await identity.findAccountById(id);
    assert.ok(account, name);
    tokens[name] = signAccessToken({
      accountId: id, personId: account.EmployeeID ?? account.MemberID, role,
      branchId: account.BranchID ?? null, passwordHash: account.PasswordHash,
    }).accessToken;
  }

  return async function request(method, path, { role, payload, status = 200, code, raw = false } = {}) {
    const headers = { Accept: "application/json" };
    if (role) headers.Authorization = "Bearer " + tokens[role];
    if (payload !== undefined) headers["Content-Type"] = "application/json";
    if (method === "POST" && path === "/invoices") headers["Idempotency-Key"] = randomUUID();
    const response = await fetch(baseUrl + path, {
      method, headers, signal: AbortSignal.timeout(10000),
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    const json = await response.json();
    if (raw) return { status: response.status, body: json };
    assert.equal(response.status, status, method + " " + path + " " + (json.error?.code ?? ""));
    if (code) assert.equal(json.error?.code, code);
    return json.data;
  };
}

module.exports = { createFitLifeRequest };
