"use strict";
const { describe, it, afterEach } = require("node:test");
const {
  assert,
  rejectsWith,
  useFakes,
  restoreFakes,
} = require("../../helpers");

const loyaltyService = require("../../../src/modules/sales/loyalty.service");
const { AppError } = require("../../../src/shared/errors");
const controller = require("../../../src/modules/sales/loyalty.controller");

// Minimal Express response that records what the handler sends.
function fakeRes() {
  const res = {
    statusCode: undefined,
    body: undefined,
    headers: {},
    ended: false,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      return res;
    },
    setHeader(name, value) {
      res.headers[name] = value;
    },
    end() {
      res.ended = true;
      return res;
    },
  };
  return res;
}

const goldTier = {
  tierId: 3,
  tierName: "Gold",
  tierRank: 3,
  minYearlyPoints: 1000,
  discountPercent: 10,
};

afterEach(() => restoreFakes());

describe("loyalty.controller listTiers", () => {
  it("UC 2.40: listTiers answers 200 with the whole list and no meta", async () => {
    const tiers = [goldTier, { ...goldTier, tierId: 1, tierName: "Basic" }];
    let calls = 0;
    useFakes(loyaltyService, {
      listTiers: async (...args) => {
        calls += 1;
        assert.equal(args.length, 0);
        return tiers;
      },
    });
    const res = fakeRes();

    await controller.listTiers({}, res);

    assert.equal(calls, 1);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: tiers });
    assert.equal("meta" in res.body, false);
  });

  it("UC 2.40: listTiers answers 200 with an empty list when there are no tiers", async () => {
    useFakes(loyaltyService, { listTiers: async () => [] });
    const res = fakeRes();

    await controller.listTiers({}, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [] });
  });

  it("UC 2.40: listTiers passes a service error on without answering", async () => {
    useFakes(loyaltyService, {
      listTiers: async () => {
        throw new AppError(500, "INTERNAL_ERROR", "boom");
      },
    });
    const res = fakeRes();

    await rejectsWith(controller.listTiers({}, res), 500, "INTERNAL_ERROR");
    assert.equal(res.statusCode, undefined);
  });
});

describe("loyalty.controller createTier", () => {
  it("UC 2.40: createTier answers 201 with the tier and a Location header", async () => {
    const body = {
      tierName: "Gold",
      tierRank: 3,
      minYearlyPoints: 1000,
      discountPercent: 10,
    };
    let received;
    useFakes(loyaltyService, {
      createTier: async (data) => {
        received = data;
        return goldTier;
      },
    });
    const res = fakeRes();

    await controller.createTier({ body }, res);

    assert.deepEqual(received, body);
    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.body, { data: goldTier });
    assert.equal(res.headers.Location, "/api/v1/member-tiers/3");
  });

  it("UC 2.40: createTier passes a ladder conflict from the service on", async () => {
    useFakes(loyaltyService, {
      createTier: async () => {
        throw new AppError(409, "TIER_LADDER_INVALID", "bad ladder");
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.createTier({ body: { tierName: "X" } }, res),
      409,
      "TIER_LADDER_INVALID",
    );
    assert.equal(res.statusCode, undefined);
    assert.deepEqual(res.headers, {});
  });
});

describe("loyalty.controller updateTier", () => {
  it("UC 2.40: updateTier passes the tier id and changes and answers 200", async () => {
    const updated = { ...goldTier, discountPercent: 12 };
    let receivedId;
    let receivedChanges;
    useFakes(loyaltyService, {
      updateTier: async (tierId, changes) => {
        receivedId = tierId;
        receivedChanges = changes;
        return updated;
      },
    });
    const res = fakeRes();

    await controller.updateTier(
      { params: { tierId: 3 }, body: { discountPercent: 12 } },
      res,
    );

    assert.equal(receivedId, 3);
    assert.deepEqual(receivedChanges, { discountPercent: 12 });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: updated });
  });

  it("UC 2.40: updateTier passes NOT_FOUND on for an unknown tier", async () => {
    useFakes(loyaltyService, {
      updateTier: async () => {
        throw new AppError(404, "NOT_FOUND", "missing");
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.updateTier({ params: { tierId: 99 }, body: {} }, res),
      404,
      "NOT_FOUND",
    );
    assert.equal(res.statusCode, undefined);
  });
});

describe("loyalty.controller deleteTier", () => {
  it("UC 2.40: deleteTier passes the tier id and answers 204 with no body", async () => {
    let receivedId;
    useFakes(loyaltyService, {
      deleteTier: async (tierId) => {
        receivedId = tierId;
      },
    });
    const res = fakeRes();

    await controller.deleteTier({ params: { tierId: 2 } }, res);

    assert.equal(receivedId, 2);
    assert.equal(res.statusCode, 204);
    assert.equal(res.ended, true);
    assert.equal(res.body, undefined);
  });

  it("UC 2.40: deleteTier passes TIER_HAS_MEMBERS on for a tier that still has members", async () => {
    useFakes(loyaltyService, {
      deleteTier: async () => {
        throw new AppError(409, "TIER_HAS_MEMBERS", "has members");
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.deleteTier({ params: { tierId: 2 } }, res),
      409,
      "TIER_HAS_MEMBERS",
    );
    assert.equal(res.statusCode, undefined);
    assert.equal(res.ended, false);
  });

  it("UC 2.40: deleteTier passes NOT_FOUND on for an unknown tier", async () => {
    useFakes(loyaltyService, {
      deleteTier: async () => {
        throw new AppError(404, "NOT_FOUND", "missing");
      },
    });

    await rejectsWith(
      controller.deleteTier({ params: { tierId: 99 } }, fakeRes()),
      404,
      "NOT_FOUND",
    );
  });
});

describe("loyalty.controller getMemberLoyalty", () => {
  const loyalty = {
    memberId: 7,
    tier: { tierId: 2, tierName: "Silver" },
    discountPercent: 5,
    loyaltyPoints: 600,
    pointsYear: 2026,
    nextTier: { tierId: 3, tierName: "Gold" },
    pointsToNextTier: 400,
  };

  it("UC 2.8: getMemberLoyalty with 'me' uses the member's own personId", async () => {
    const user = { role: "MEMBER", personId: 7 };
    let receivedUser;
    let receivedId;
    useFakes(loyaltyService, {
      getMemberLoyalty: async (u, memberId) => {
        receivedUser = u;
        receivedId = memberId;
        return loyalty;
      },
    });
    const res = fakeRes();

    await controller.getMemberLoyalty(
      { params: { memberId: "me" }, user },
      res,
    );

    assert.equal(receivedUser, user);
    assert.equal(receivedId, 7);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: loyalty });
  });

  it("UC 2.8: getMemberLoyalty with 'me' is FORBIDDEN for a role other than MEMBER", async () => {
    let called = false;
    useFakes(loyaltyService, {
      getMemberLoyalty: async () => {
        called = true;
        return loyalty;
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.getMemberLoyalty(
        { params: { memberId: "me" }, user: { role: "RECEPTIONIST", personId: 3 } },
        res,
      ),
      403,
      "FORBIDDEN",
    );
    assert.equal(called, false);
    assert.equal(res.statusCode, undefined);
  });

  it("UC 2.8: getMemberLoyalty with 'me' is FORBIDDEN for an admin", async () => {
    useFakes(loyaltyService, { getMemberLoyalty: async () => loyalty });

    await rejectsWith(
      controller.getMemberLoyalty(
        { params: { memberId: "me" }, user: { role: "ADMIN", personId: 1 } },
        fakeRes(),
      ),
      403,
      "FORBIDDEN",
    );
  });

  it("UC 2.8: getMemberLoyalty with a numeric id passes it unchanged to the service", async () => {
    const user = { role: "RECEPTIONIST", personId: 3, branchId: 1 };
    let receivedUser;
    let receivedId;
    useFakes(loyaltyService, {
      getMemberLoyalty: async (u, memberId) => {
        receivedUser = u;
        receivedId = memberId;
        return loyalty;
      },
    });
    const res = fakeRes();

    await controller.getMemberLoyalty({ params: { memberId: 7 }, user }, res);

    assert.equal(receivedUser, user);
    assert.equal(receivedId, 7);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: loyalty });
  });

  it("UC 2.8: getMemberLoyalty leaves the own-data check for another member to the service", async () => {
    // A MEMBER asking for another member id is rejected by the service (UC 2.8: MEM sees only own data).
    useFakes(loyaltyService, {
      getMemberLoyalty: async () => {
        throw new AppError(403, "FORBIDDEN", "not yours");
      },
    });
    const res = fakeRes();

    await rejectsWith(
      controller.getMemberLoyalty(
        { params: { memberId: 8 }, user: { role: "MEMBER", personId: 7 } },
        res,
      ),
      403,
      "FORBIDDEN",
    );
    assert.equal(res.statusCode, undefined);
  });

  it("UC 2.8: getMemberLoyalty passes NOT_FOUND on for an unknown member", async () => {
    useFakes(loyaltyService, {
      getMemberLoyalty: async () => {
        throw new AppError(404, "NOT_FOUND", "missing");
      },
    });

    await rejectsWith(
      controller.getMemberLoyalty(
        { params: { memberId: 999 }, user: { role: "ADMIN", personId: 1 } },
        fakeRes(),
      ),
      404,
      "NOT_FOUND",
    );
  });
});
