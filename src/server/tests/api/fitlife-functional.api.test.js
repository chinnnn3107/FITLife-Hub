"use strict";

const { test } = require("node:test");
const { randomUUID } = require('node:crypto');
const { createServer } = require("node:http");
const { Duplex } = require("node:stream");
const { assert } = require("../helpers");

const identity = require("../../src/modules/identity/identity.repository");
const { signAccessToken } = require("../../src/modules/identity/tokenService");
const packageRepo = require("../../src/modules/catalogue/catalogue.repository");
const retailRepo = require("../../src/modules/catalog/catalog.repository");
const memberRepo = require("../../src/modules/membership/membership.repository");
const stockRepo = require("../../src/modules/inventory/inventory.repository");
const salesRepo = require("../../src/modules/sales/sales.repository");
const revenueRepo = require("../../src/modules/reporting/reporting.repository");
const analyticsRepo = require("../../src/modules/reporting/analytics.repository");
const tx = require("../../src/db/unitOfWork");
const { today } = require("../../src/shared/salesUtils");
const app = require("../../src/app");

const roles = {
  admin: [1, "Admin", "ADMIN", null],
  manager: [2, "BranchManager", "BRANCH_MANAGER", 1],
  desk: [3, "Receptionist", "RECEPTIONIST", 1],
  member: [4, "Member", "MEMBER", null],
  unassigned: [5, "Receptionist", "RECEPTIONIST", null],
};

// Send HTTP through Node's parser without binding a TCP port.
// Only data-access methods are replaced, so routing, validation and JWT checks still run.
function request(t) {
  t.mock.method(identity, "findAccountById", async (accountId) => {
    const role = Object.values(roles).find(([id]) => id === accountId);
    if (!role) return null;
    const [id, dbRole, , branchId] = role;
    return {
      AccountID: id, Role: dbRole, BranchID: branchId,
      PasswordHash: "s406c-fixture", AccountStatus: "Active", EmployeeStatus: "Working",
      EmployeeID: dbRole === "Member" ? null : id, MemberID: dbRole === "Member" ? id : null,
    };
  });
  const server = createServer(app);
  return (path, { role, method = "GET", body } = {}) =>
    new Promise((resolve, reject) => {
      const chunks = [];
      const socket = new Duplex({
        read() {},
        write(chunk, _encoding, done) { chunks.push(chunk); done(); },
      });
      Object.defineProperty(socket, "remoteAddress", { value: "127.0.0.1" });
      socket.once("error", reject);
      socket.once("finish", () => {
        try {
          const raw = Buffer.concat(chunks).toString();
          const boundary = raw.indexOf("\r\n\r\n");
          resolve({ status: Number(raw.split(" ")[1]), body: JSON.parse(raw.slice(boundary + 4)) });
        } catch (error) { reject(error); }
      });
      const headers = ["Host: localhost", "Connection: close", "Accept-Language: en"];
      if (role) {
        const [accountId, , apiRole, branchId] = roles[role];
        const token = signAccessToken({
          accountId, personId: accountId, role: apiRole, branchId, passwordHash: "s406c-fixture",
        }).accessToken;
        headers.push("Authorization: Bearer " + token);
      }
      if (method === "POST" && path === "/invoices") headers.push("Idempotency-Key: " + randomUUID());
      const payload = body === undefined ? "" : JSON.stringify(body);
      if (body !== undefined) headers.push("Content-Type: application/json", "Content-Length: " + Buffer.byteLength(payload));
      server.emit("connection", socket);
      socket.push(method + " /api/v1" + path + " HTTP/1.0\r\n" + headers.join("\r\n") + "\r\n\r\n" + payload);
    });
}

function check(caseId, title, run) {
  test("TC-UC" + caseId + " " + title, { timeout: 5000 }, async (t) => run(request(t), t));
}

const variant = { size: "750 mL", colour: "Blue", price: 120000 };
const product = { productName: "Blue Bottle", productType: "WATER_BOTTLE", variants: [variant] };
const spa = { packageName: "Spa Trial", packageType: "SPA", durationDays: 30, totalSessions: 3, price: 100000 };
const roleOptions = (role, method, body) => ({ role, method, body });

check("2.7-02", "public and Member package detail hide off-sale packages", async (send, t) => {
  t.mock.method(packageRepo, "findPackage", async () => ({ packageId: 6, isOnSale: false }));
  for (const role of [undefined, "member"]) {
    assert.equal((await send("/packages/6", { role })).status, 404);
  }
});
check("2.7-03", "includeOffSale is honored only for Admin", async (send, t) => {
  t.mock.method(packageRepo, "listPackages", async (_tx, filters) =>
    filters.includeOffSale ? [{ packageId: 6, isOnSale: false }] : []);
  assert.deepEqual((await send("/packages?includeOffSale=true", { role: "member" })).body.data, []);
  assert.equal((await send("/packages?includeOffSale=true", { role: "admin" })).body.data[0].packageId, 6);
});
check("2.7-08", "catalogue rejects malformed filters", async (send) => {
  assert.equal((await send("/packages?packageType=INVALID")).status, 422);
  assert.equal((await send("/products?branchId=INVALID")).status, 422);
});
check("2.8-02", "member cannot read another owner's purchases", async (send, t) => {
  t.mock.method(memberRepo, "findById", async () => ({ member: { memberId: 9 } }));
  const list = t.mock.method(memberRepo, "list", async () => assert.fail("cross-member query"));
  for (const path of ["/members/9/purchased-packages", "/purchased-packages/11"]) {
    const result = await send(path, { role: "member" });
    assert.equal(result.status, 404);
    assert.equal(result.body.data, undefined);
  }
  assert.equal(list.mock.callCount(), 0);
});
check("2.8-08", "member and purchase routes validate selectors", async (send) => {
  assert.equal((await send("/members?memberId=abc", { role: "desk" })).status, 422);
  assert.equal((await send("/members/me/purchased-packages?state=INVALID", { role: "member" })).status, 422);
});
check("2.9-01", "creates a Spa package through the Admin route", async (send, t) => {
  const insert = t.mock.method(packageRepo, "insertPackage", async () => 8);
  t.mock.method(packageRepo, "findPackage", async (_tx, id) => ({ packageId: id, ...spa, isOnSale: true }));
  const response = await send("/packages", roleOptions("admin", "POST", spa));
  assert.equal(response.status, 201);
  assert.equal(response.body.data.totalSessions, 3);
  assert.deepEqual(insert.mock.calls[0].arguments[1], spa);
});
check("2.9-02", "requires a positive PT and Spa quota", async (send, t) => {
  const insert = t.mock.method(packageRepo, "insertPackage", async () => 8);
  for (const packageType of ["PT", "SPA"]) {
    for (const totalSessions of [undefined, 0]) {
      assert.equal((await send("/packages", roleOptions("admin", "POST", { ...spa, packageType, totalSessions }))).status, 422);
    }
  }
  assert.equal(insert.mock.callCount(), 0);
});
check("2.9-03", "rejects session quotas on Gym and GroupClass", async (send, t) => {
  const insert = t.mock.method(packageRepo, "insertPackage", async () => 8);
  for (const packageType of ["GYM", "GROUP_CLASS"]) {
    assert.equal((await send("/packages", roleOptions("admin", "POST", { ...spa, packageType }))).status, 422);
  }
  assert.equal(insert.mock.callCount(), 0);
});
check("2.9-04", "rejects changes to the type, duration or quota of an already sold package", async (send, t) => {
  t.mock.method(tx, "withTransaction", async (run) => run(null));
  t.mock.method(packageRepo, "findPackage", async () => ({ ...spa, packageType: "PT", isSold: true }));
  const update = t.mock.method(packageRepo, "updatePackage", async () => {});
  for (const body of [{ durationDays: 31 }, { totalSessions: 4 }, { packageType: "SPA" }]) {
    const response = await send("/packages/4", roleOptions("admin", "PATCH", body));
    assert.ok([409, 422].includes(response.status));
  }
  assert.equal(update.mock.callCount(), 0);
});
check("2.9-06", "rejects invalid package data", async (send, t) => {
  const insert = t.mock.method(packageRepo, "insertPackage", async () => 8);
  for (const fields of [{ durationDays: 0 }, { price: 0 }, { packageName: "" }]) {
    assert.equal((await send("/packages", roleOptions("admin", "POST", { ...spa, ...fields }))).status, 422);
  }
  assert.equal(insert.mock.callCount(), 0);
});
check("2.9-07", "package configuration routes reject non-Admin writes", async (send) => {
  for (const role of ["member", "desk"]) {
    assert.equal((await send("/packages", roleOptions(role, "POST", spa))).status, 403);
    for (const body of [{ price: 50000 }, { isOnSale: false }]) {
      assert.equal((await send("/packages/4", roleOptions(role, "PATCH", body))).status, 403);
    }
  }
});
check("2.30-03", "Receptionist can read own inventory and cannot write or read across branches", async (send, t) => {
  const list = t.mock.method(stockRepo, "list", async () => ({
    data: [{ variantId: 5, quantityOnHand: 46, inStock: true }], total: 1,
  }));
  assert.equal((await send("/branches/1/inventory", { role: "desk" })).body.data[0].quantityOnHand, 46);
  assert.equal(list.mock.calls[0].arguments[1], 1);
  assert.equal((await send("/branches/2/inventory", { role: "desk" })).status, 403);
  assert.equal((await send("/branches/1/inventory/5/restock", roleOptions("desk", "POST", { quantity: 1 }))).status, 403);
  assert.equal(list.mock.callCount(), 1);
});
check("2.30-06", "creates the product and sends its variant to the repository", async (send, t) => {
  t.mock.method(tx, "withTransaction", async (run) => run(null));
  t.mock.method(retailRepo, "insertProduct", async () => ({ productId: 8 }));
  const insert = t.mock.method(retailRepo, "insertVariant", async () => {});
  t.mock.method(retailRepo, "productDetails", async () => ({ productId: 8, variants: [variant] }));
  const response = await send("/products", roleOptions("admin", "POST", product));
  assert.equal(response.status, 201);
  assert.deepEqual(response.body.data.variants, [variant]);
  assert.deepEqual(insert.mock.calls[0].arguments, [null, 8, { ...variant, isOnSale: true }]);
});
check("2.30-07", "rejects missing, zero and negative variant prices", async (send, t) => {
  const insert = t.mock.method(retailRepo, "insertVariant", async () => {});
  for (const price of [undefined, 0, -1]) {
    const response = await send("/products/2/variants", roleOptions("admin", "POST", { ...variant, price }));
    assert.equal(response.status, 422);
  }
  assert.equal(insert.mock.callCount(), 0);
});
check("2.30-08", "rejects negative and fractional stock before any repository update", async (send, t) => {
  const save = t.mock.method(stockRepo, "save", async () => {});
  for (const quantity of [-1, 1.5]) {
    const correction = { quantityOnHand: quantity, minimumQuantity: 3 };
    assert.equal((await send("/branches/1/inventory/5", roleOptions("manager", "PUT", correction))).status, 422);
    assert.equal((await send("/branches/1/inventory/5/restock", roleOptions("manager", "POST", { quantity }))).status, 422);
  }
  assert.equal(save.mock.callCount(), 0);
});
check("2.30-12", "rejects invalid product name and type", async (send, t) => {
  const insert = t.mock.method(retailRepo, "insertProduct", async () => {});
  for (const fields of [{ productName: "" }, { productType: "INVALID" }]) {
    assert.equal((await send("/products", roleOptions("admin", "POST", { ...product, ...fields }))).status, 422);
  }
  assert.equal(insert.mock.callCount(), 0);
});
const checkout = { lines: [{ type: "PRODUCT", variantId: 5, quantity: 1 }] };
check("2.31-11", "rejects invalid cart before checkout", async (send, t) => {
  const assignment = t.mock.method(salesRepo, "assignment", async () => true);
  for (const lines of [[], [{ ...checkout.lines[0], quantity: 0 }], [{ ...checkout.lines[0], quantity: 1.5 }]]) {
    assert.equal((await send("/invoices/preview", roleOptions("desk", "POST", { lines }))).status, 422);
  }
  assert.equal(assignment.mock.callCount(), 0);
});
check("2.31-12", "blocks unauthorized or unassigned users from POS", async (send, t) => {
  t.mock.method(tx, "withTransaction", async (run) => run(null));
  const assignment = t.mock.method(salesRepo, "assignment", async () => false);
  const write = t.mock.method(salesRepo, "createInvoice", async () => assert.fail("unauthorized write"));
  const body = { ...checkout, paymentMethod: "CASH", expectedTotalAmount: 150000 };
  for (const role of ["manager", "admin", "member", "unassigned"]) {
    assert.equal((await send("/invoices", roleOptions(role, "POST", body))).status, 403, role);
  }
  assert.equal(assignment.mock.callCount(), 1);
  assert.equal(write.mock.callCount(), 0);
});
check("2.32-02", "Receptionist cannot read historical daily revenue", async (send) => {
  assert.equal((await send("/branches/1/daily-revenue?date=2026-01-01", { role: "desk" })).status, 403);
});
check("2.32-03", "cross-branch invoice and revenue data are rejected", async (send, t) => {
  t.mock.method(salesRepo, "detail", async () => ({ invoice: { branchId: 2, issuedAt: today() } }));
  for (const role of ["desk", "manager"]) {
    for (const path of ["/branches/2/daily-revenue", "/invoices/8"]) {
      const result = await send(path, { role });
      assert.equal(result.status, 403);
      assert.equal(result.body.data, undefined);
    }
  }
});
check("2.32-07", "invalid branch and business date fail validation", async (send) => {
  for (const path of ["/branches/no/daily-revenue", "/branches/1/daily-revenue?date=2026-02-31"]) {
    assert.equal((await send(path, { role: "admin" })).status, 422);
  }
});
check("2.33-04", "top-package report is Admin only", async (send, t) => {
  const top = t.mock.method(revenueRepo, "topPackages", async () => []);
  for (const role of ["manager", "desk"]) {
    assert.equal((await send("/reports/top-packages", { role })).status, 403);
  }
  assert.equal((await send("/reports/top-packages", { role: "admin" })).status, 200);
  assert.equal(top.mock.callCount(), 1);
});
check("2.33-07", "rejects invalid revenue granularity and reversed range", async (send) => {
  for (const query of ["granularity=WEEK", "from=2026-11-11&to=2026-10-11"]) {
    assert.equal((await send("/reports/revenue?" + query, { role: "admin" })).status, 422);
  }
});
check("2.34-04", "only Admin can read the tier distribution", async (send, t) => {
  const tiers = [{ tierName: "Gold", memberCount: 2, percentage: 20 }];
  t.mock.method(analyticsRepo, "tiers", async () => tiers);
  assert.deepEqual((await send("/reports/tier-distribution", { role: "admin" })).body.data, tiers);
  assert.equal((await send("/reports/tier-distribution", { role: "manager" })).status, 403);
});
check("2.34-06", "rejects invalid retention and growth inputs", async (send) => {
  for (const path of [
    "/reports/retention?endsWithinDays=-1", "/reports/retention?inactiveDays=0",
    "/reports/retention?kind=INVALID", "/reports/membership-growth?from=2026-11-11&to=2026-10-11",
  ]) assert.equal((await send(path, { role: "manager" })).status, 422);
});
check("2.34-07", "limits both retention lists to the Manager's branch", async (send, t) => {
  const retention = t.mock.method(analyticsRepo, "retention", async () => ({ items: [], total: 0 }));
  for (const kind of ["EXPIRING", "INACTIVE"]) {
    assert.equal((await send("/reports/retention?kind=" + kind, { role: "manager" })).status, 200);
    assert.equal((await send("/reports/retention?branchId=2&kind=" + kind, { role: "manager" })).status, 403);
  }
  assert.deepEqual(retention.mock.calls.map(({ arguments: args }) => [args[0].branchId, args[1].kind]),
    [[1, "EXPIRING"], [1, "INACTIVE"]]);
});
check("2.35-06", "rejects malformed occupancy date and branch", async (send) => {
  for (const query of ["branchId=no", "from=2026-11-11&to=2026-10-11"]) {
    assert.equal((await send("/reports/occupancy?" + query, { role: "admin" })).status, 422);
  }
});
const metrics = ["occupancy", "pt-utilisation", "booking-demand", "group-fill-rate"];
check("2.35-07", "scopes operational metrics to the Manager's branch", async (send) => {
  // Reporting routes capture repository functions at startup. Rejected requests must never reach SQL.
  for (const metric of metrics) {
    assert.equal((await send("/reports/" + metric + "?branchId=2", { role: "manager" })).status, 403);
    assert.equal((await send("/reports/" + metric, { role: "desk" })).status, 403);
  }
});
check("2.36-05", "rejects malformed and reversed PT rating dates", async (send) => {
  for (const query of ["from=bad", "from=2026-11-11&to=2026-10-11"]) {
    assert.equal((await send("/reports/pt-ratings?" + query, { role: "admin" })).status, 422);
  }
});
check("2.36-06", "rejects Receptionist and cross-branch PT rating requests", async (send) => {
  assert.equal((await send("/reports/pt-ratings?branchId=2", { role: "manager" })).status, 403);
  assert.equal((await send("/reports/pt-ratings", { role: "desk" })).status, 403);
});
check("2.54-02", "invalid Spa purchase ID is rejected", async (send, t) => {
  const visit = t.mock.method(memberRepo, "confirmSpaVisit", async () => assert.fail("invalid purchase ID"));
  assert.equal((await send("/purchased-packages/invalid/spa-visits", roleOptions("desk", "POST"))).status, 422);
  assert.equal(visit.mock.callCount(), 0);
});
check("2.54-07", "only Receptionists reach the Spa confirmation procedure", async (send, t) => {
  const visit = t.mock.method(memberRepo, "confirmSpaVisit", async (id) => ({ purchasedPackageId: id, remainingSessions: 0 }));
  for (const role of ["manager", "member"]) {
    assert.equal((await send("/purchased-packages/10/spa-visits", roleOptions(role, "POST"))).status, 403);
  }
  assert.equal(visit.mock.callCount(), 0);
  assert.equal((await send("/purchased-packages/10/spa-visits", roleOptions("desk", "POST"))).status, 201);
  assert.equal(visit.mock.callCount(), 1);
});
