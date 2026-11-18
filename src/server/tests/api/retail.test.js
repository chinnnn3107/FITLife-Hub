"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");

// These are fake connection settings: this HTTP suite stubs repositories and never opens SQL.
Object.assign(process.env, {
  NODE_ENV: "test",
  DB_SERVER: "unused",
  DB_USER: "unused",
  DB_PASSWORD: "unused",
  JWT_SECRET: "retail-test-secret-".repeat(4),
  LOG_LEVEL: "silent",
});
test("retail HTTP contracts and authorization", async (t) => {
  const jwt = require("jsonwebtoken");
  const identity = require("../../src/modules/identity/identity.repository");
  const catalog = require("../../src/modules/catalog/catalog.repository");
  const catalogService = require("../../src/modules/catalog/catalog.service");
  const inventory = require("../../src/modules/inventory/inventory.repository");
  const inventoryService = require("../../src/modules/inventory/inventory.service");
  const sales = require("../../src/modules/sales/sales.service");
  const reporting = require("../../src/modules/reporting/reporting.repository");
  const s = require("../../src/shared/salesSchemas");
  const tokenService = require("../../src/modules/identity/tokenService");

  // Accounts as the S3-15 repository returns them (PascalCase); the real AuthMiddleware reads them on every request.
  const users = {
    1: { Role: "Receptionist", BranchID: 1 },
    2: { Role: "BranchManager", BranchID: 1 },
    3: { Role: "Admin", BranchID: null },
    4: { Role: "Member" },
    5: { Role: "Receptionist", BranchID: 1, AccountStatus: "Disabled" },
    6: { Role: "PT", BranchID: 1 },
  };
  const apiRole = {
    Member: "MEMBER",
    Receptionist: "RECEPTIONIST",
    PT: "PT",
    BranchManager: "BRANCH_MANAGER",
    Admin: "ADMIN",
  };
  const account = (id) =>
    users[id]
      ? {
          AccountID: id,
          Email: "u" + id + "@test",
          PasswordHash: "hash-" + id,
          AccountStatus: "Active",
          EmployeeStatus: users[id].Role === "Member" ? null : "Working",
          FullName: "Test",
          BranchName: users[id].BranchID ? "Branch" : null,
          MemberID: users[id].Role === "Member" ? id : null,
          EmployeeID: users[id].Role === "Member" ? null : id,
          ...users[id],
        }
      : null;
  const tokenFor = (id) => {
    const a = account(id);
    return tokenService.signAccessToken({
      accountId: id,
      role: apiRole[a.Role],
      personId: id,
      branchId: a.BranchID ?? null,
      passwordHash: a.PasswordHash,
    }).accessToken;
  };
  t.mock.method(identity, "findAccountById", async (id) => account(id));
  t.mock.method(catalog, "products", async () => ({ data: [], total: 0 }));
  t.mock.method(catalogService, "createProduct", async () => ({
    productId: 1,
  }));
  t.mock.method(inventory, "list", async () => ({ data: [], total: 0 }));
  t.mock.method(
    inventoryService,
    "change",
    async (_user, _branch, _variant, body, restock) => ({
      previousQuantity: 1,
      newQuantity: restock ? 1 + body.quantity : body.quantityOnHand,
    }),
  );
  t.mock.method(reporting, "daily", async (f) => ({
    branchId: f.branchId,
    date: f.from,
    totalRevenue: 0,
    invoiceCount: 0,
  }));
  t.mock.method(reporting, "comparison", async () => []);
  t.mock.method(reporting, "topPackages", async () => [
    { packageId: 1, packageName: "Gym", quantity: 1, revenue: 100000 },
  ]);
  let checkouts = 0;
  t.mock.method(sales, "checkout", async () => {
    checkouts++;
    await new Promise((r) => setTimeout(r, 15));
    return {
      invoice: { invoiceId: 99, totalAmount: 100000 },
      productLines: [],
      purchasedPackages: [],
    };
  });
  const app = require("../../src/app");
  const server = await new Promise((resolve) => {
    const x = app.listen(0, "127.0.0.1", () => resolve(x));
  });
  t.after(
    () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  );
  const url = "http://127.0.0.1:" + server.address().port + "/api/v1";
  async function request(method, path, { user, body, key, token } = {}) {
    const headers = {
      "Content-Type": "application/json",
      "Accept-Language": "en",
    };
    if (user) headers.Authorization = "Bearer " + tokenFor(user);
    if (token) headers.Authorization = "Bearer " + token;
    if (key) headers["Idempotency-Key"] = key;
    const res = await fetch(url + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  }
  const body = {
    paymentMethod: "CASH",
    discountAmount: 0,
    expectedTotalAmount: 100000,
    lines: [{ type: "PRODUCT", variantId: 1, quantity: 1 }],
  };
  await t.test(
    "browser can load login modules with its same-origin Origin header",
    async () => {
      const origin = "http://127.0.0.1:" + server.address().port;
      for (const file of [
        "/js/pages/login.js",
        "/js/config.js",
        "/js/i18n/index.js",
      ]) {
        const response = await fetch(origin + file, {
          headers: { Origin: origin },
        });
        assert.equal(response.status, 200, file);
        assert.match(response.headers.get("content-type"), /javascript/);
      }
      const rejected = await fetch(origin + "/js/pages/login.js", {
        headers: { Origin: "https://untrusted.example" },
      });
      assert.equal(rejected.status, 403);
    },
  );
  await t.test("public catalog is readable without authentication", async () =>
    assert.equal((await request("GET", "/products")).status, 200),
  ); // /packages belongs to the catalogue module of S3-16 and is tested in pt-booking.api.test.js
  await t.test("off-sale catalog requires Admin authentication", async () => {
    assert.equal(
      (await request("GET", "/products?includeOffSale=true")).status,
      401,
    );
    assert.equal(
      (await request("GET", "/products?includeOffSale=true", { user: 2 }))
        .status,
      403,
    );
    assert.equal(
      (await request("GET", "/products?includeOffSale=true", { user: 3 }))
        .status,
      200,
    );
  });
  await t.test(
    "invoice creation requires authentication and Receptionist role",
    async () => {
      assert.equal((await request("POST", "/invoices", { body })).status, 401);
      for (const user of [2, 3, 4, 6])
        assert.equal(
          (await request("POST", "/invoices", { user, body })).status,
          403,
        );
      assert.equal(
        (await request("POST", "/invoices", { user: 5, body })).status,
        401,
      );
    },
  );
  await t.test("tampered JWT is rejected", async () =>
    assert.equal(
      (await request("GET", "/auth/me", { token: "invalid.jwt.value" })).status,
      401,
    ),
  );
  await t.test(
    "invalid quantities and payment methods return validation errors",
    async () => {
      for (const patch of [
        { paymentMethod: "ONLINE" },
        { lines: [{ type: "PRODUCT", variantId: 1, quantity: -1 }] },
        { expectedTotalAmount: -1 },
      ]) {
        const r = await request("POST", "/invoices", {
          user: 1,
          body: { ...body, ...patch },
          key: "valid-key-001",
        });
        assert.equal(r.status, 422);
        assert.equal(r.body.error.code, "VALIDATION_ERROR");
        assert.ok(r.body.error.requestId);
      }
    },
  );
  await t.test("missing idempotency key rejected", async () =>
    assert.equal(
      (await request("POST", "/invoices", { user: 1, body })).status,
      422,
    ),
  );
  await t.test("concurrent HTTP retries create a single invoice", async () => {
    const [a, b] = await Promise.all([
      request("POST", "/invoices", {
        user: 1,
        body,
        key: "checkout-retry-001",
      }),
      request("POST", "/invoices", {
        user: 1,
        body,
        key: "checkout-retry-001",
      }),
    ]);
    assert.equal(a.status, 201);
    assert.equal(b.status, 201);
    assert.equal(checkouts, 1);
    assert.deepEqual(a.body, b.body);
    assert.equal(
      (
        await request("POST", "/invoices", {
          user: 1,
          body: { ...body, expectedTotalAmount: 2 },
          key: "checkout-retry-001",
        })
      ).status,
      409,
    );
  });
  await t.test(
    "branch inventory and revenue are scoped to assignment",
    async () => {
      assert.equal(
        (await request("GET", "/branches/2/inventory", { user: 1 })).status,
        403,
      );
      assert.equal(
        (await request("GET", "/branches/1/inventory", { user: 1 })).status,
        200,
      );
      assert.equal(
        (await request("GET", "/branches/2/daily-revenue", { user: 2 })).status,
        403,
      );
      assert.equal(
        (
          await request("GET", "/branches/1/daily-revenue?date=2020-01-01", {
            user: 1,
          })
        ).status,
        403,
      );
    },
  );
  await t.test("Branch Manager and Admin can adjust stock", async () => {
    for (const user of [1])
      assert.equal(
        (
          await request("POST", "/branches/1/inventory/1/restock", {
            user,
            body: { quantity: 1 },
          })
        ).status,
        403,
      );
    assert.equal(
      (
        await request("POST", "/branches/1/inventory/1/restock", {
          user: 2,
          body: { quantity: 0 },
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await request("POST", "/branches/1/inventory/1/restock", {
          user: 2,
          body: { quantity: 2 },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await request("POST", "/branches/2/inventory/1/restock", {
          user: 3,
          body: { quantity: 2 },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await request("PUT", "/branches/2/inventory/1", {
          user: 3,
          body: { quantityOnHand: 0, minimumQuantity: 0 },
        })
      ).status,
      200,
    );
  });
  await t.test(
    "Admin alone manages products and compares branches",
    async () => {
      const product = {
        productName: "Bottle",
        productType: "WATER_BOTTLE",
        variants: [{ price: 100000 }],
      };
      assert.equal(
        (await request("POST", "/products", { user: 2, body: product })).status,
        403,
      );
      assert.equal(
        (await request("POST", "/products", { user: 3, body: product })).status,
        201,
      );
      assert.equal(
        (
          await request("GET", "/reports/revenue/branch-comparison", {
            user: 2,
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await request("GET", "/reports/revenue/branch-comparison", {
            user: 3,
          })
        ).status,
        200,
      );
    },
  );
  await t.test(
    "top packages is Admin-only and validates its period",
    async () => {
      assert.equal(
        (await request("GET", "/reports/top-packages", { user: 2 })).status,
        403,
      );
      const r = await request("GET", "/reports/top-packages", { user: 3 });
      assert.equal(r.status, 200);
      assert.equal(r.body.data[0].packageId, 1);
      assert.equal(
        (await request("GET", "/reports/top-packages?months=0", { user: 3 }))
          .status,
        422,
      );
    },
  );
  await t.test(
    "partial price update never silently reopens an off-sale variant",
    () => {
      assert.deepEqual(s.variantPatch.parse({ price: 200000 }), {
        price: 200000,
      });
      assert.equal(s.variantPatch.safeParse({}).success, false);
      assert.deepEqual(s.packagePatch.parse({ price: 200000 }), {
        price: 200000,
      });
    },
  );
});
