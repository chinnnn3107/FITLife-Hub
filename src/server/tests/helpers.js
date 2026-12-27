"use strict";
/**
 * Test set-up shared by tests/*.test.js (run: npm test).
 * The services are tested with in-memory repositories, so no SQL Server is needed. config/env.js still
 * validates the environment when a module loads, so give it harmless values before anything is required.
 * The database rules themselves (triggers, unique indexes, procedures) are covered by the SQL checks in
 * src/database and by the integration test task S3-21.
 */
process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.TZ = "Asia/Ho_Chi_Minh";
process.env.DB_SERVER = process.env.DB_SERVER || "test-only";
process.env.DB_USER = process.env.DB_USER || "test-only";
process.env.DB_PASSWORD = process.env.DB_PASSWORD || "test-only";
process.env.SCHEDULER_ENABLED = "false";
process.env.GEMINI_API_KEY = ""; // tests never call a real model, even when .env holds a key
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-only-secret-with-at-least-32-characters";

const assert = require("node:assert/strict");

/** Runs work(tx) with a fake transaction object, like db/unitOfWork.withTransaction. */
const fakeTransaction = async (work) => work({ fake: "tx" });

/** Local time on a given day: at('2026-11-15 18:05'). */
const at = (s) => new Date(s.replace(" ", "T"));

/** Asserts that `promise` rejects with an AppError of this HTTP status and code. */
async function rejectsWith(promise, status, code) {
  await assert.rejects(promise, (err) => {
    assert.equal(
      err.name,
      "AppError",
      `expected AppError, got ${err && err.stack}`,
    );
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    return true;
  });
}

/** SQL Server error as query() throws it after mapDbError (AppError with dbNumber). */
function dbError(number) {
  const { mapDbError } = require("../src/shared/dbErrors");
  return mapDbError({ number, message: `SQL error ${number}` });
}

/**
 * Replaces the functions of a real module with fakes for one test, for example:
 *   useFakes(branchRepository, { listBranches: async () => [] });
 * Only functions that the module really has are replaced. Call restoreFakes() to put the real ones back.
 */
const { mock } = require("node:test");
function useFakes(realModule, fakes) {
  for (const name of Object.keys(fakes)) {
    if (
      typeof fakes[name] === "function" &&
      typeof realModule[name] === "function"
    ) {
      mock.method(realModule, name, fakes[name]);
    }
  }
}
function restoreFakes() {
  mock.restoreAll();
}

module.exports = {
  assert,
  fakeTransaction,
  at,
  rejectsWith,
  dbError,
  useFakes,
  restoreFakes,
};
