"use strict";
// Idempotency-Key of POST /invoices (API Contract v1.2, Section 5.1).
// When the Receptionist's browser sends the same checkout twice (double click, retry after a network error),
// the invoice is created only once and both requests get the same answer.
// The keys are kept in memory for 10 minutes (the API runs as one instance).
const { createHash } = require("node:crypto");
const { fail } = require("../../shared/salesUtils");

// Settings. Tests may change them (for example settings.now to move the clock).
const settings = {
  keepMilliseconds: 10 * 60 * 1000, // 10 minutes after the invoice was created
  maxEntries: 10000,
  now: Date.now,
};

// key "accountId:Idempotency-Key" -> { bodyHash, promise, done, expiresAt }
const entries = new Map();

// Returns the same text for two bodies that only differ in the order of their fields.
function sortFields(value) {
  if (Array.isArray(value)) return value.map(sortFields);

  if (value && typeof value === "object") {
    const sorted = {};
    for (const field of Object.keys(value).sort())
      sorted[field] = sortFields(value[field]);
    return sorted;
  }
  return value;
}

function hashOfBody(body) {
  const text = JSON.stringify(sortFields(body));
  return createHash("sha256").update(text).digest("hex");
}

// Deletes the finished entries that are older than 10 minutes.
function removeExpiredEntries() {
  const now = settings.now();
  for (const [entryKey, entry] of entries)
    if (entry.done && entry.expiresAt <= now) entries.delete(entryKey);
}

// Runs work() once for each account and key, and returns its promise.
//   - same key, same body, again: returns the promise of the first call (work() is not run again)
//   - same key, other body:       409 IDEMPOTENCY_CONFLICT
//   - work() fails:               the key is forgotten, so the same request can be tried again
function runOnce(accountId, key, body, work) {
  if (!key || !/^[A-Za-z0-9_-]{8,128}$/.test(key)) {
    fail(
      422,
      "VALIDATION_ERROR",
      "Cần Idempotency-Key hợp lệ.",
      "A valid Idempotency-Key is required.",
    );
  }

  removeExpiredEntries();

  const entryKey = accountId + ":" + key;
  const bodyHash = hashOfBody(body);

  const existing = entries.get(entryKey);
  if (existing) {
    if (existing.bodyHash !== bodyHash) {
      fail(
        409,
        "IDEMPOTENCY_CONFLICT",
        "Mã giao dịch đã dùng cho nội dung khác.",
        "This key was already used for another request.",
      );
    }
    return existing.promise;
  }

  if (entries.size >= settings.maxEntries) {
    fail(
      503,
      "SERVICE_UNAVAILABLE",
      "Hệ thống đang bận.",
      "Idempotency storage is full; retry later.",
    );
  }

  const entry = {
    bodyHash: bodyHash,
    done: false,
    expiresAt: null,
    promise: null,
  };

  async function runWork() {
    try {
      const result = await work();
      entry.done = true;
      entry.expiresAt = settings.now() + settings.keepMilliseconds;
      return result;
    } catch (err) {
      entries.delete(entryKey);
      throw err;
    }
  }

  // Save the entry BEFORE work() starts, so that a second request arriving now finds it.
  entries.set(entryKey, entry);
  entry.promise = Promise.resolve().then(runWork);
  return entry.promise;
}

// Forgets every key (used by the tests).
function clearAll() {
  entries.clear();
}

module.exports = { runOnce, clearAll, settings };
