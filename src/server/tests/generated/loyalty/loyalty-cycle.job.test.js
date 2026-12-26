"use strict";

const { describe, it, afterEach } = require("node:test");
const {
  assert,
  fakeTransaction,
  at,
  rejectsWith,
  dbError,
  useFakes,
  restoreFakes,
} = require("../../helpers");

const loyaltyService = require("../../../src/modules/sales/loyalty.service");
const loyaltyRepository = require("../../../src/modules/sales/loyalty.repository");
const unitOfWork = require("../../../src/db/unitOfWork");
const clock = require("../../../src/shared/clock");
const job = require("../../../src/jobs/loyalty-cycle.job");

function fakeLogger() {
  const calls = [];
  return {
    calls,
    info: (...args) => calls.push({ level: "info", args }),
    warn: (...args) => calls.push({ level: "warn", args }),
    error: (...args) => calls.push({ level: "error", args }),
    debug: (...args) => calls.push({ level: "debug", args }),
  };
}

afterEach(() => {
  restoreFakes();
});

describe("loyalty-cycle job definition", () => {
  it("UC 2.41: is named loyalty-cycle", () => {
    assert.equal(job.name, "loyalty-cycle");
  });

  it("UC 2.41: exposes run as a function", () => {
    assert.equal(typeof job.run, "function");
  });
});

describe("loyalty-cycle run with a stubbed service", () => {
  it("UC 2.41: run calls closeLoyaltyYear without a year so the service uses the current year", async () => {
    const received = [];
    useFakes(loyaltyService, {
      closeLoyaltyYear: async (...args) => {
        received.push(args);
        return { year: 2027, processed: 0 };
      },
    });

    await job.run({ logger: fakeLogger() });

    assert.equal(received.length, 1);
    assert.deepEqual(received[0], []);
  });

  it("UC 2.41: run logs and returns the result when members were processed", async () => {
    const result = { year: 2027, processed: 5 };
    useFakes(loyaltyService, { closeLoyaltyYear: async () => result });
    const logger = fakeLogger();

    const returned = await job.run({ logger });

    assert.equal(returned, result);
    assert.equal(logger.calls.length, 1);
    assert.equal(logger.calls[0].level, "info");
    assert.deepEqual(logger.calls[0].args, [result, "Loyalty year closed"]);
  });

  it("UC 2.41: run does not log when no member was processed", async () => {
    const result = { year: 2027, processed: 0 };
    useFakes(loyaltyService, { closeLoyaltyYear: async () => result });
    const logger = fakeLogger();

    const returned = await job.run({ logger });

    assert.equal(returned, result);
    assert.equal(logger.calls.length, 0);
  });

  it("UC 2.41: run passes a deadlock error on as 503 SERVICE_UNAVAILABLE so the scheduler retries", async () => {
    useFakes(loyaltyService, {
      closeLoyaltyYear: async () => {
        throw dbError(1205);
      },
    });
    const logger = fakeLogger();

    await rejectsWith(job.run({ logger }), 503, "SERVICE_UNAVAILABLE");
    assert.equal(logger.calls.length, 0);
  });

  it("UC 2.41: run passes a business rule error on as 409 BUSINESS_RULE_VIOLATION", async () => {
    useFakes(loyaltyService, {
      closeLoyaltyYear: async () => {
        throw dbError(547);
      },
    });

    await rejectsWith(
      job.run({ logger: fakeLogger() }),
      409,
      "BUSINESS_RULE_VIOLATION",
    );
  });
});

describe("loyalty-cycle run through the loyalty service", () => {
  it("UC 2.41: run at start-up later in the year still uses the year of the clock", async () => {
    const counted = [];
    useFakes(clock, { now: () => at("2027-03-15 08:00") });
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    useFakes(loyaltyRepository, {
      countMembersBeforeYear: async (ex, year) => {
        counted.push(year);
        return 1;
      },
      applyYearStart: async () => {},
    });

    const result = await job.run({ logger: fakeLogger() });

    assert.deepEqual(counted, [2027]);
    assert.deepEqual(result, { year: 2027, processed: 1 });
  });

  it("UC 2.41: run fails with 503 SERVICE_UNAVAILABLE when the year start update is a deadlock victim", async () => {
    useFakes(clock, { now: () => at("2027-01-01 00:05") });
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    useFakes(loyaltyRepository, {
      countMembersBeforeYear: async () => 2,
      applyYearStart: async () => {
        throw dbError(1205);
      },
    });
    const logger = fakeLogger();

    await rejectsWith(job.run({ logger }), 503, "SERVICE_UNAVAILABLE");
    assert.equal(logger.calls.length, 0);
  });

  it("UC 2.41: run fails with 503 SERVICE_UNAVAILABLE when counting the members is a deadlock victim", async () => {
    let applyCalls = 0;
    useFakes(clock, { now: () => at("2027-01-01 00:05") });
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    useFakes(loyaltyRepository, {
      countMembersBeforeYear: async () => {
        throw dbError(1205);
      },
      applyYearStart: async () => {
        applyCalls += 1;
      },
    });

    await rejectsWith(
      job.run({ logger: fakeLogger() }),
      503,
      "SERVICE_UNAVAILABLE",
    );
    assert.equal(applyCalls, 0);
  });
});
