"use strict";

const assert = require("node:assert/strict");
const { today } = require("../../../src/shared/salesUtils");
const { addDays, createMember, issueInvoice } = require("./fixtures");

async function runMembershipCases(t, pool, request) {
  const day = today();
  const get = (path, role, status = 200) => request("GET", path, { role, status });
  const write = (method, path, role, payload, status, code) =>
    request(method, path, { role, payload, status, code });
  const basePackage = { packageType: "GYM", durationDays: 30, price: 100000, isOnSale: true };
  const create = (name, fields, status = 201) =>
    write("POST", "/packages", "admin", { ...basePackage, packageName: "S4 " + name, ...fields }, status);
  const patch = (id, payload, status = 200, code) =>
    write("PATCH", "/packages/" + id, "admin", payload, status, code);
  const buy = async (packageId, member = 1, date = day) => {
    const invoice = await issueInvoice(pool, { date, member, packages: [packageId] });
    const details = await get("/invoices/" + invoice.InvoiceID, "admin");
    assert.equal(details.purchasedPackages.length, 1);
    return details.purchasedPackages[0];
  };
  const purchase = (row) => get("/purchased-packages/" + row.purchasedPackageId, "desk");
  const visit = (row, status = 201, code, role = "desk") =>
    write("POST", "/purchased-packages/" + row.purchasedPackageId + "/spa-visits", role, {}, status, code);
  const preview = (packageId, status = 200, code) =>
    write("POST", "/invoices/preview", "desk", { memberId: 1, discountAmount: 0, lines: [{ type: "PACKAGE", packageId }] }, status, code);
  const publicPackages = (type) => get("/packages" + (type ? "?packageType=" + type : ""));

  await t.test("TC-UC2.7-01 partial: public catalogue separates PT and Spa packages", async (caseTest) => {
    for (const [type, id, duration, sessions] of [["PT", 4, 180, 10], ["SPA", 5, 1, 1]]) {
      const list = await publicPackages(type);
      assert.ok(list.length && list.every((row) => row.packageType === type && row.isOnSale));
      const row = await get("/packages/" + id);
      assert.deepEqual(list.find((item) => item.packageId === id), row);
      assert.equal(row.durationDays, duration);
      assert.equal(row.totalSessions, sessions);
      assert.ok(row.price > 0 && row.imageUrl);
    }
    assert.ok((await publicPackages()).every((row) => row.packageId !== 6));
    caseTest.diagnostic("Check navigating back to the catalogue and package images in the browser.");
  });

  await t.test("TC-UC2.7-02 off-sale package is hidden from list and detail", async () => {
    for (const role of [undefined, "member"]) {
      const rows = await get("/packages?includeOffSale=true", role);
      assert.ok(rows.length > 0 && rows.every((row) => row.packageId !== 6 && row.isOnSale));
      await get("/packages/6", role, 404);
    }
    assert.equal((await get("/packages/6", "admin")).isOnSale, false);
  });

  await t.test("TC-UC2.7-04 partial: anonymous product details contain catalogue and availability fields", async (caseTest) => {
    const catalog = await get("/products?branchId=1&pageSize=100");
    const row = await get("/products/2?branchId=1");
    assert.equal(row.productType, "WATER_BOTTLE");
    assert.ok(row.description);
    assert.deepEqual(catalog.find((item) => item.productId === 2), row);
    const bottle = row.variants.find((item) => item.variantId === 5);
    assert.equal(bottle.size, "1L");
    assert.equal(bottle.colour, "Black");
    assert.equal(bottle.price, 150000);
    assert.ok(bottle.imageUrl);
    assert.equal(bottle.isInStock, true);
    caseTest.diagnostic("Check option, image and stock rendering in the browser.");
  });

  await t.test("TC-UC2.7-05 partial: zero-stock product has a purchasable alternative", async (caseTest) => {
    await write("PUT", "/branches/1/inventory/6", "manager", { quantityOnHand: 0, minimumQuantity: 3 }, 200);
    const mat = (await get("/products/3?branchId=1")).variants.find((row) => row.variantId === 6);
    const bottle = (await get("/products/2?branchId=1")).variants.find((row) => row.variantId === 5);
    assert.equal(mat.quantityOnHand, 0);
    assert.equal(mat.isInStock, false);
    assert.equal(bottle.isInStock, true);
    caseTest.diagnostic("Check the Out of stock display and navigate to the alternative in the browser.");
  });

  await t.test("TC-UC2.7-06 partial: public package filter returns no off-sale rows", async (caseTest) => {
    const original = await publicPackages("SPA");
    assert.ok(original.length > 0);
    try {
      for (const row of original) await patch(row.packageId, { isOnSale: false });
      assert.deepEqual(await publicPackages("SPA"), []);
    } finally {
      for (const row of original) await patch(row.packageId, { isOnSale: true });
    }
    caseTest.diagnostic("Check the catalogue no-items message with the empty filter in the browser.");
  });

  const spaFields = { packageType: "SPA", totalSessions: 3 };
  let spaId;
  await t.test("TC-UC2.9-01 partial: a new Spa package persists and is saleable", async (caseTest) => {
    const pkg = await create("Three-visit Spa", spaFields);
    spaId = pkg.packageId;
    assert.equal(pkg.packageName, "S4 Three-visit Spa");
    assert.equal(pkg.packageType, "SPA");
    assert.equal(pkg.durationDays, 30);
    assert.equal(pkg.totalSessions, 3);
    assert.equal(pkg.price, 100000);
    assert.deepEqual((await publicPackages("SPA")).find((row) => row.packageId === spaId), pkg);
    assert.equal((await preview(spaId)).lines[0].unitPrice, 100000);
    caseTest.diagnostic("Upload an image and verify the catalogue and POS displays in the browser.");
  });

  await t.test("TC-UC2.9-02 PT and Spa reject missing/zero quotas and save corrected values", async () => {
    for (const type of ["PT", "SPA"]) {
      const before = await get("/packages?includeOffSale=true", "admin");
      for (const quota of [undefined, 0]) {
        await create(type + " quota", { packageType: type, totalSessions: quota }, 422);
      }
      assert.deepEqual(await get("/packages?includeOffSale=true", "admin"), before);
      const saved = await create(type + " quota", { packageType: type, totalSessions: 3 });
      assert.equal((await get("/packages/" + saved.packageId)).totalSessions, 3);
    }
  });

  await t.test("TC-UC2.9-03 Gym and Group Class reject quotas and accept null", async () => {
    for (const type of ["GYM", "GROUP_CLASS"]) {
      const before = await get("/packages?includeOffSale=true", "admin");
      await create(type + " quota", { packageType: type, totalSessions: 5 }, 422);
      assert.deepEqual(await get("/packages?includeOffSale=true", "admin"), before);
      const saved = await create(type + " quota", { packageType: type, totalSessions: null });
      assert.equal((await get("/packages/" + saved.packageId)).totalSessions, null);
    }
  });

  await t.test("TC-UC2.9-04 sold package duration, type and quota cannot be changed", async () => {
    const base = await get("/packages/4", "admin");
    const purchased = await get("/purchased-packages/1", "desk");
    assert.equal(base.isSold, true);
    await patch(4, { durationDays: base.durationDays + 1 }, 409, "PACKAGE_ALREADY_SOLD");
    await patch(4, { totalSessions: base.totalSessions + 1 }, 409, "PACKAGE_ALREADY_SOLD");
    await patch(4, { packageType: "SPA" }, 422);
    assert.deepEqual(await get("/packages/4", "admin"), base);
    assert.deepEqual(await get("/purchased-packages/1", "desk"), purchased);
    assert.notEqual((await create("Replacement PT", { packageType: "PT", totalSessions: 11 })).packageId, 4);
  });

  await t.test("TC-UC2.9-05 sold package price and visibility change without rewriting history", async () => {
    const before = await get("/packages/4", "admin");
    const historical = await get("/invoices/1", "admin");
    assert.ok(historical.purchasedPackages.some((row) => row.packageId === 4));
    try {
      await patch(4, { price: 4100000 });
      assert.equal((await preview(4)).lines[0].unitPrice, 4100000);
      await patch(4, { isOnSale: false });
      await get("/packages/4", undefined, 404);
      await preview(4, 409, "ITEM_NOT_FOR_SALE");
      assert.deepEqual((await get("/invoices/1", "admin")).purchasedPackages, historical.purchasedPackages);
    } finally {
      await patch(4, { price: before.price, isOnSale: before.isOnSale });
    }
  });

  await t.test("TC-UC2.9-06 invalid price, duration and name leave no writes", async () => {
    const before = await get("/packages?includeOffSale=true", "admin");
    for (const invalid of [{ price: 0 }, { durationDays: 0 }, { packageName: "" }]) {
      await create("Required Fields", invalid, 422);
    }
    assert.deepEqual(await get("/packages?includeOffSale=true", "admin"), before);
    const saved = await create("Required Fields", {});
    const matches = (await publicPackages("GYM")).filter((row) => row.packageName === saved.packageName);
    assert.deepEqual(matches.map((row) => row.packageId), [saved.packageId]);
  });

  // Keep Spa tests independent of the package-management assertions.
  if (!spaId) spaId = (await create("Spa fixture", spaFields)).packageId;

  await t.test("TC-UC2.8-01 used-up Spa stays in filtered purchase history with its invoice", async () => {
    const old = await buy(5);
    await visit(old);
    const rows = await get("/members/me/purchased-packages?packageType=SPA&state=USED_UP&pageSize=100", "member");
    const match = rows.find((row) => row.purchasedPackageId === old.purchasedPackageId);
    assert.equal(match?.invoiceId, old.invoiceId);
    assert.equal(match.state, "USED_UP");
    assert.equal(match.remainingSessions, 0);
  });

  await t.test("TC-UC2.8-03 partial: member without purchases has an empty package history", async (caseTest) => {
    const member = await createMember(pool, 60, day);
    assert.deepEqual(await get("/members/" + member + "/purchased-packages", "desk"), []);
    caseTest.diagnostic("Check the no-registered-packages message while signed in as the member.");
  });

  await t.test("TC-UC2.8-04 partial: stored package quotas, inclusive expiry and plan metadata", async (caseTest) => {
    const pt = await get("/purchased-packages/1", "desk");
    const spa = await purchase(await buy(spaId));
    const gym = await purchase(await buy(2));
    assert.equal(pt.totalSessions, 10);
    assert.equal(pt.hasTrainingPlan, true);
    assert.equal(spa.totalSessions, 3);
    assert.equal(spa.remainingSessions, 3);
    assert.equal(gym.totalSessions, null);
    assert.equal(gym.remainingSessions, null);
    assert.equal(gym.startDate, day);
    assert.equal(gym.endDate, addDays(day, 364));
    const boundary = (await pool.request().input("end", gym.endDate).input("next", addDays(gym.endDate, 1))
      .input("id", gym.purchasedPackageId).query(`
        SELECT 'end' AS Position, State FROM dbo.fn_PurchasedPackage_State(@end) WHERE PurchasedPackageID = @id
        UNION ALL
        SELECT 'next', State FROM dbo.fn_PurchasedPackage_State(@next) WHERE PurchasedPackageID = @id;
      `)).recordset;
    assert.deepEqual(Object.fromEntries(boundary.map((row) => [row.Position, row.State])), { end: "Valid", next: "Expired" });
    caseTest.diagnostic("Verify quota/status rendering and download a real PT training-plan file in the browser.");
  });

  await t.test("TC-UC2.8-05 partial: stored points and next-tier gap are correct", async (caseTest) => {
    const id = await createMember(pool, 61, day);
    await pool.request().input("id", id).query("UPDATE dbo.MEMBER SET LoyaltyPoints = 47 WHERE MemberID = @id");
    const result = await get("/members/" + id + "/loyalty", "desk");
    assert.equal(result.loyaltyPoints, 47);
    assert.equal(result.tier.tierName, "Silver");
    assert.equal(result.discountPercent, 0);
    assert.equal(result.nextTier.tierName, "Gold");
    assert.equal(result.pointsToNextTier, 53);
    caseTest.diagnostic("Verify points, current tier and missing points appear in the member dashboard.");
  });

  await t.test("TC-UC2.8-06 partial: desk looks up the same member by ID and phone", async (caseTest) => {
    const [byId] = await get("/members?memberId=1", "desk");
    const [byPhone] = await get("/members?phone=0901234567", "desk");
    assert.equal(byId.memberId, 1);
    assert.deepEqual(byId, byPhone);
    assert.equal((await get("/members/1/loyalty", "desk")).memberId, 1);
    assert.ok((await get("/members/1/purchased-packages", "desk")).length > 0);
    assert.deepEqual(await get("/members?memberId=2147483647", "desk"), []);
    caseTest.diagnostic("Scan the QR code and verify that an unknown search clears the previous profile in the browser.");
  });

  await t.test("TC-UC2.8-07 partial: zero current-year points keep the Silver tier", async (caseTest) => {
    const id = await createMember(pool, 62, day);
    const result = await get("/members/" + id + "/loyalty", "desk");
    assert.equal(result.loyaltyPoints, 0);
    assert.equal(result.pointsYear, Number(day.slice(0, 4)));
    assert.equal(result.tier.tierName, "Silver");
    caseTest.diagnostic("Verify that the screen renders 0 rather than a blank field.");
  });

  await t.test("TC-UC2.54-01 partial: confirm one Spa visit and read back the deducted session", async (caseTest) => {
    const row = await buy(spaId);
    const before = await purchase(row);
    assert.equal(before.totalSessions, 3);
    assert.equal(before.remainingSessions, 3);
    assert.equal((await visit(row)).remainingSessions, 2);
    const after = await purchase(row);
    assert.deepEqual(after, { ...before, remainingSessions: 2 });
    const columns = (await pool.request().query(`
      SELECT name FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.PURCHASED_PACKAGE')
        AND name IN ('VisitTime', 'VisitBranchID', 'VisitDate');
    `)).recordset;
    assert.deepEqual(columns, []);
    caseTest.diagnostic("Verify the receptionist shows the quota before confirmation and after reload.");
  });

  await t.test("TC-UC2.54-02 Gym purchase and malformed ID are rejected without writes", async () => {
    const gym = await buy(2);
    const before = await purchase(gym);
    await visit(gym, 409, "NOT_A_SPA_PACKAGE");
    await visit({ purchasedPackageId: "bad" }, 422, "VALIDATION_ERROR");
    assert.deepEqual(await purchase(gym), before);
  });

  await t.test("TC-UC2.54-03 partial: expired Spa is rejected without reducing sessions", async (caseTest) => {
    const row = await buy(5, 1, addDays(day, -1));
    const before = await purchase(row);
    assert.equal(before.state, "EXPIRED");
    await visit(row, 409, "PACKAGE_NOT_VALID");
    assert.deepEqual(await purchase(row), before);
    caseTest.diagnostic("Verify the expiry explanation and purchase guidance in the profile.");
  });

  await t.test("TC-UC2.54-04 disabled member is rejected with sessions intact", async () => {
    const id = await createMember(pool, 70, day);
    const row = await buy(spaId, id);
    const before = await purchase(row);
    await pool.request().input("id", id).query(`
      UPDATE a SET Status = 'Disabled' FROM dbo.ACCOUNT a JOIN dbo.MEMBER m ON m.AccountID = a.AccountID
      WHERE m.MemberID = @id;
    `);
    await visit(row, 409, "MEMBER_ACCOUNT_DISABLED");
    assert.deepEqual(await purchase(row), before);
  });

  await t.test("TC-UC2.54-05 two receptionist sessions can spend the last Spa visit only once", async () => {
    const row = await buy(5);
    const path = "/purchased-packages/" + row.purchasedPackageId + "/spa-visits";
    // Read raw status through the shared request helper so either desk may win.
    const [a, b] = await Promise.all([request("POST", path, { role: "desk", raw: true }),
      request("POST", path, { role: "deskB2", raw: true })]);
    const [winner, loser] = [a, b].sort((left, right) => left.status - right.status);
    assert.equal(winner.status, 201);
    assert.equal(winner.body.data.remainingSessions, 0);
    assert.equal(loser.status, 409);
    assert.equal(loser.body.error.code, "NO_SESSIONS_LEFT");
    assert.equal((await purchase(row)).remainingSessions, 0);
  });

  await t.test("TC-UC2.54-06 partial: used-up Spa and an account without Spa purchases", async (caseTest) => {
    const row = await buy(5);
    await visit(row);
    await visit(row, 409, "NO_SESSIONS_LEFT");
    const used = await purchase(row);
    assert.equal(used.state, "USED_UP");
    assert.equal(used.remainingSessions, 0);
    const id = await createMember(pool, 71, day);
    assert.deepEqual(await get("/members/" + id + "/purchased-packages?packageType=SPA", "desk"), []);
    caseTest.diagnostic("Verify the empty/used-up explanations and counter purchase guidance in the browser.");
  });
}

module.exports = { runMembershipCases };
