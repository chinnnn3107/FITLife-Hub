"use strict";

const assert = require("node:assert/strict");
const identity = require("../../../src/modules/identity/identity.repository");
const { today } = require("../../../src/shared/salesUtils");

const bottle = (quantity = 1) => ({ type: "PRODUCT", variantId: 5, quantity });
const pt = { type: "PACKAGE", packageId: 4 };
const cart = (lines, fields = {}) => ({ discountAmount: 0, lines, ...fields });
const blueBottle = {
  productType: "WATER_BOTTLE",
  productName: "S4-11C Blue Bottle",
  description: "QA reusable bottle",
  variants: [{ size: "750 mL", colour: "Blue", price: 120000, imageUrl: "/uploads/s411c-bottle.png" }],
};

// Runs after the existing integration checks in their disposable SQL database.
async function runRetailCases(t, pool, request) {
  const get = (path, role) => request("GET", path, { role });
  const write = (method, path, role, payload, status, code) =>
    request(method, path, { role, payload, status, code });
  const stock = async (branchId, variantId = 5) => {
    const rows = await get("/branches/" + branchId + "/inventory?pageSize=100", "admin");
    return rows.find((row) => row.variantId === variantId);
  };
  const correct = (quantityOnHand, minimumQuantity = 10) =>
    write("PUT", "/branches/1/inventory/5", "manager", { quantityOnHand, minimumQuantity });
  const restock = (branch, variantId, role, quantity, minimumQuantity, status) =>
    write("POST", "/branches/" + branch + "/inventory/" + variantId + "/restock", role,
      { quantity, minimumQuantity }, status);
  const changeVariant = (payload) => write("PATCH", "/product-variants/5", "admin", payload);
  const createProduct = (payload, role = "admin", status = 201) =>
    write("POST", "/products", role, payload, status);
  const addVariant = (payload, status = 201, code) =>
    write("POST", "/products/2/variants", "admin", payload, status, code);
  const preview = (payload, status, code) =>
    write("POST", "/invoices/preview", "desk", payload, status, code);
  const submit = (payload, expectedTotalAmount, paymentMethod = "CASH", status = 201, code) =>
    write("POST", "/invoices", "desk", { ...payload, expectedTotalAmount, paymentMethod }, status, code);
  const invoiceLine = async (invoiceId) => {
    const detail = await get("/invoices/" + invoiceId, "admin");
    return detail.productLines.find(({ variantId }) => variantId === 5);
  };

  async function checkoutState(memberId) {
    return (await pool.request().input("memberId", memberId).query(`
      SELECT
        (SELECT COUNT(*) FROM dbo.INVOICE) AS Invoices,
        (SELECT COUNT(*) FROM dbo.INVOICE_PRODUCT_LINE) AS ProductLines,
        (SELECT COUNT(*) FROM dbo.PURCHASED_PACKAGE) AS Packages,
        (SELECT LoyaltyPoints FROM dbo.MEMBER WHERE MemberID = @memberId) AS Points,
        (SELECT QuantityOnHand FROM dbo.BRANCH_INVENTORY WHERE BranchID = 1 AND VariantID = 5) AS StockB1,
        (SELECT QuantityOnHand FROM dbo.BRANCH_INVENTORY WHERE BranchID = 2 AND VariantID = 5) AS StockB2;
    `)).recordset[0];
  }

  async function resetTier(memberId, name, points) {
    await pool.request().input("memberId", memberId).input("tier", name)
      .input("points", points).input("year", Number(today().slice(0, 4))).query(`
        UPDATE m SET LoyaltyPoints = @points, PointsYear = @year, TierID = t.TierID
        FROM dbo.MEMBER m CROSS JOIN dbo.MEMBER_TIER t
        WHERE m.MemberID = @memberId AND t.TierName = @tier;
      `);
  }

  async function packageDates(invoiceId) {
    return (await pool.request().input("invoiceId", invoiceId).query(`
      SELECT pp.MemberID, CONVERT(char(10), pp.StartDate, 23) AS StartDate,
        CONVERT(char(10), pp.EndDate, 23) AS EndDate,
        CONVERT(char(10), pp.IssuedAt, 23) AS InvoiceDate
      FROM dbo.vw_PurchasedPackage pp WHERE pp.InvoiceID = @invoiceId;
    `)).recordset;
  }

  await t.test("TC-UC2.30-01 catalog and stock writes respect role and branch", async () => {
    const created = await createProduct({ ...blueBottle, productName: "S4-11C Role Bottle" });
    assert.equal(created.variants.length, 1);
    await write("PATCH", "/product-variants/" + created.variants[0].variantId, "admin", { price: 125000 });
    assert.equal((await get("/products/" + created.productId)).variants[0].price, 125000);

    const before = await stock(1);
    const beforeB2 = await stock(2);
    await restock(1, 5, "manager", 1);
    await restock(2, 5, "manager", 1, undefined, 403);
    await createProduct({ ...blueBottle, productName: "S4-11C Forbidden Bottle" }, "desk", 403);
    await write("PATCH", "/product-variants/" + created.variants[0].variantId, "desk", { price: 1 }, 403);
    await restock(1, 5, "desk", 1, undefined, 403);
    assert.deepEqual(await get("/products?q=S4-11C%20Forbidden%20Bottle"), []);
    assert.equal((await stock(1)).quantityOnHand, before.quantityOnHand + 1);
    assert.deepEqual(await stock(2), beforeB2);
    assert.equal((await get("/products/" + created.productId)).variants[0].price, 125000);
  });

  await t.test("TC-UC2.30-02 restock and correct B1 without changing B2", async () => {
    await correct(46);
    const b2 = await stock(2);
    assert.deepEqual(await restock(1, 5, "manager", 4), { previousQuantity: 46, newQuantity: 50 });
    assert.equal((await stock(1)).quantityOnHand, 50);
    for (const quantity of [6, 0]) {
      await correct(quantity, 3);
      const row = await stock(1);
      assert.equal(row.quantityOnHand, quantity);
      assert.equal(row.minimumQuantity, 3);
    }
    assert.deepEqual(await stock(2), b2);
  });

  await t.test("TC-UC2.30-04 reject a duplicate option tuple at a different price", async () => {
    const before = await get("/products/2?includeOffSale=true", "admin");
    await addVariant({ size: "1L", flavour: null, colour: "Black", price: 160000 }, 409, "DUPLICATE_VALUE");
    assert.deepEqual(await get("/products/2?includeOffSale=true", "admin"), before);
  });

  await t.test("TC-UC2.30-05 low-stock filter includes zero and the exact threshold", async (caseTest) => {
    const variants = [];
    for (const quantity of [0, 3, 4]) {
      const { variantId } = await addVariant({ size: "QA-low-" + quantity, colour: "Teal", price: 120000 });
      await write("PUT", "/branches/1/inventory/" + variantId, "manager", { quantityOnHand: quantity, minimumQuantity: 3 });
      const row = await stock(1, variantId);
      assert.equal(row.isBelowMinimum, quantity <= 3);
      assert.equal(row.quantityOnHand, quantity);
      assert.equal(row.minimumQuantity, 3);
      variants.push(variantId);
    }
    const low = await get("/branches/1/inventory?belowMinimum=true&pageSize=100", "manager");
    assert.deepEqual(low.filter((row) => variants.includes(row.variantId)).map((row) => row.variantId), variants.slice(0, 2));
    caseTest.diagnostic("API/SQL evidence: verify the report labels in the browser.");
  });

  await t.test("TC-UC2.30-06 persist an on-sale variant and an optionless default variant", async (caseTest) => {
    const product = await createProduct(blueBottle);
    const saved = await get("/products/" + product.productId);
    assert.equal(saved.productName, blueBottle.productName);
    assert.equal(saved.productType, blueBottle.productType);
    assert.equal(saved.description, blueBottle.description);
    assert.equal(saved.variants.length, 1);
    for (const [key, value] of Object.entries(blueBottle.variants[0])) assert.equal(saved.variants[0][key], value);
    assert.equal(saved.variants[0].isOnSale, true);

    const optionless = await createProduct({
      productName: "S4-11C Default Bottle", productType: "WATER_BOTTLE", variants: [{ price: 120000 }],
    });
    const { variants } = await get("/products/" + optionless.productId);
    assert.equal(variants.length, 1);
    for (const field of ["size", "flavour", "colour"]) assert.equal(variants[0][field], null);
    caseTest.diagnostic("API evidence: image URL persisted; browser rendering and file upload were not exercised.");
  });

  await t.test("TC-UC2.30-07 reject invalid variant prices then accept one valid correction", async () => {
    const tuple = { size: "QA-price", colour: "Blue" };
    const before = await get("/products/2?includeOffSale=true", "admin");
    for (const price of [undefined, 0, -1]) await addVariant({ ...tuple, price }, 422, "VALIDATION_ERROR");
    assert.deepEqual(await get("/products/2?includeOffSale=true", "admin"), before);
    const { variantId } = await addVariant({ ...tuple, price: 120000 });
    const after = await get("/products/2?includeOffSale=true", "admin");
    assert.equal(after.variants.length, before.variants.length + 1);
    assert.equal(after.variants.find((row) => row.variantId === variantId).price, 120000);
  });

  await t.test("TC-UC2.30-09 create the missing B1/V2 stock row without touching B2", async () => {
    // The earlier generic restock test creates this row in the same disposable database.
    await pool.request().query("DELETE FROM dbo.BRANCH_INVENTORY WHERE BranchID = 1 AND VariantID = 2");
    const otherBranch = await stock(2, 2);
    assert.equal(await stock(1, 2), undefined);
    assert.deepEqual(await restock(1, 2, "manager", 4, 2), { previousQuantity: 0, newQuantity: 4 });
    const result = await get("/branches/1/inventory?pageSize=100", "manager");
    const matching = result.filter((row) => row.variantId === 2);
    assert.equal(matching.length, 1);
    assert.equal(matching[0].quantityOnHand, 4);
    assert.equal(matching[0].minimumQuantity, 2);
    assert.deepEqual(await stock(2, 2), otherBranch);
  });

  await t.test("TC-UC2.30-10 off-sale variants disappear from the public product and cannot be sold", async (caseTest) => {
    const historic = await invoiceLine(5);
    assert.ok(historic);
    caseTest.after(() => changeVariant({ isOnSale: true }));
    await changeVariant({ isOnSale: false });
    const publicProduct = await get("/products/2");
    assert.ok(publicProduct.variants.every((row) => row.variantId !== 5));
    await preview(cart([bottle()]), 409, "ITEM_NOT_FOR_SALE");
    assert.deepEqual(await invoiceLine(5), historic);
  });

  await t.test("TC-UC2.30-11 price update affects a new quote but leaves old invoices unchanged", async (caseTest) => {
    const historic = await invoiceLine(5);
    assert.equal(historic.unitPrice, 150000);
    await correct(46);
    caseTest.after(() => changeVariant({ price: 150000 }));
    await changeVariant({ price: 160000 });
    assert.equal((await preview(cart([bottle()]))).totalAmount, 160000);
    assert.deepEqual(await invoiceLine(5), historic);
  });

  await t.test("TC-UC2.31-01 persist a discounted invoice and deduct stock only at B1", async (caseTest) => {
    await correct(46);
    await resetTier(1, "Gold", 100);
    const before = await checkoutState(1);
    const payload = cart([bottle(2)], { memberId: 1, discountAmount: 10000 });
    const quote = await preview(payload);
    assert.equal(quote.subtotal, 300000);
    assert.equal(quote.tierDiscountAmount, 15000);
    assert.equal(quote.discountAmount, 10000);
    assert.equal(quote.totalAmount, 275000);
    assert.equal(Object.hasOwn(quote, "vatAmount"), false);
    assert.deepEqual(await checkoutState(1), before);

    const { invoice } = await submit(payload, 275000);
    assert.equal(invoice.memberId, 1);
    assert.equal(invoice.employeeId, 2);
    assert.equal(invoice.branchId, 1);
    assert.equal(invoice.totalAmount, 275000);
    const line = await invoiceLine(invoice.invoiceId);
    assert.equal(line.quantity, 2);
    assert.equal(line.unitPrice, 150000);
    const after = await checkoutState(1);
    assert.equal(after.Invoices, before.Invoices + 1);
    assert.equal(after.StockB1, 44);
    assert.equal(after.StockB2, before.StockB2);
    caseTest.diagnostic("API/SQL evidence: verify QR lookup and receipt rendering in the browser.");
  });

  await t.test("TC-UC2.31-02 sell PT without a trainer and verify the business dates and quota", async () => {
    const pre = cart([pt], { memberId: 2 });
    const { totalAmount } = await preview(pre);
    const { invoice, purchasedPackages } = await submit(pre, totalAmount, "CARD");
    assert.equal(purchasedPackages.length, 1);
    assert.equal(purchasedPackages[0].packageId, 4);
    assert.equal(purchasedPackages[0].remainingSessions, 10);
    assert.equal(purchasedPackages[0].trainerId ?? null, null);
    const [purchase] = await packageDates(invoice.invoiceId);
    assert.equal(purchase.MemberID, 2);
    assert.equal(purchase.StartDate, purchase.InvoiceDate);
    const end = new Date(purchase.InvoiceDate + "T00:00:00Z");
    end.setUTCDate(end.getUTCDate() + 179);
    assert.equal(purchase.EndDate, end.toISOString().slice(0, 10));
  });

  await t.test("TC-UC2.31-03 reject overstock preview and recheck stock at confirmation", async (caseTest) => {
    await correct(46);
    caseTest.after(() => correct(46));
    const baseline = await checkoutState(1);
    await preview(cart([bottle(47)], { memberId: 1 }), 409, "INSUFFICIENT_STOCK");
    assert.deepEqual(await checkoutState(1), baseline);
    const candidate = cart([bottle(2)], { memberId: 1 });
    const { totalAmount } = await preview(candidate);
    await correct(1);
    const afterCorrection = await checkoutState(1);
    await submit(candidate, totalAmount, "CASH", 409, "INSUFFICIENT_STOCK");
    assert.deepEqual(await checkoutState(1), afterCorrection);
    assert.equal((await preview(cart([bottle()], { memberId: 1 }))).lines[0].quantity, 1);
  });

  await t.test("TC-UC2.31-04 reject the stale price then issue once at the revised total", async (caseTest) => {
    await correct(46);
    const historic = await invoiceLine(5);
    const payload = cart([bottle()]);
    assert.equal((await preview(payload)).totalAmount, 150000);
    const before = await checkoutState(1);
    caseTest.after(() => changeVariant({ price: 150000 }));
    await changeVariant({ price: 160000 });
    await submit(payload, 150000, "CASH", 409, "PRICE_CHANGED");
    assert.deepEqual(await checkoutState(1), before);
    assert.equal((await preview(payload)).totalAmount, 160000);
    const { invoice } = await submit(payload, 160000);
    assert.equal(invoice.totalAmount, 160000);
    const after = await checkoutState(1);
    assert.equal(after.Invoices, before.Invoices + 1);
    assert.equal(after.StockB1, before.StockB1 - 1);
    assert.deepEqual(await invoiceLine(5), historic);
  });

  await t.test("TC-UC2.31-05 walk-in invoice has no member, discount or points", async () => {
    const payload = cart([bottle()]);
    const before = await checkoutState(1);
    const { totalAmount } = await preview(payload);
    const result = await submit(payload, totalAmount);
    assert.equal(result.invoice.memberId, null);
    assert.equal(result.invoice.tierDiscountPercent, 0);
    assert.equal(result.invoice.discountAmount, 0);
    assert.equal(result.invoice.pointsEarned, 0);
    assert.equal(result.pointsEarned, 0);
    assert.equal(result.memberTierAfter, null);
    const after = await checkoutState(1);
    assert.equal(after.StockB1, before.StockB1 - 1);
    assert.equal(after.Points, before.Points);
  });

  await t.test("TC-UC2.31-06 partial: abandoned unpaid preview leaves SQL state unchanged", async (caseTest) => {
    const before = await checkoutState(1);
    await preview(cart([pt, bottle()], { memberId: 1 }));
    // Payment is collected at the counter; the API creates an invoice only on confirmation.
    assert.deepEqual(await checkoutState(1), before);
    caseTest.diagnostic("API/SQL evidence only; exercise the payment confirmation control in the browser.");
  });

  await t.test("TC-UC2.31-07 require a member for packages and allow the corrected draft", async () => {
    const before = await checkoutState(2);
    await preview(cart([pt]), 422, "MEMBER_REQUIRED");
    assert.equal((await preview(cart([pt], { memberId: 2 }))).lines[0].packageId, 4);
    assert.deepEqual(await checkoutState(2), before);
  });

  await t.test("TC-UC2.31-09 award the 100th point and apply Gold on the next quote", async () => {
    await resetTier(2, "Silver", 99);
    const payload = cart([bottle()], { memberId: 2 });
    const quote = await preview(payload);
    assert.equal(quote.totalAmount, 150000);
    assert.equal(quote.tierDiscountPercent, 0);
    const result = await submit(payload, quote.totalAmount);
    assert.equal(result.invoice.tierDiscountPercent, 0);
    assert.equal(result.pointsEarned, 1);
    assert.equal(result.memberTierAfter.tierName, "Gold");
    assert.equal(result.memberTierAfter.loyaltyPoints, 100);
    const next = await preview(payload);
    assert.equal(next.tierDiscountPercent, 5);
    assert.equal(next.totalAmount, 142500);
  });

  await t.test("TC-UC2.31-10 persist the new profile, account, invoice and PT purchase", async () => {
    const newMember = {
      fullName: "S4-11C New Buyer", phoneNumber: "0999008733", nationalId: "079999908733",
      gender: "FEMALE", dateOfBirth: "2000-01-01", email: "buyer.s411c@fitlife.test",
    };
    const payload = cart([pt], { newMember });
    const { totalAmount } = await preview(payload);
    const result = await submit(payload, totalAmount);
    assert.deepEqual(Object.keys(result.newMember).sort(), ["accountId", "memberId"]);
    assert.equal(result.invoice.memberId, result.newMember.memberId);

    const account = await identity.findAccountById(result.newMember.accountId);
    assert.equal(account.Email, newMember.email);
    assert.equal(account.MemberID, result.newMember.memberId);
    const purchases = await packageDates(result.invoice.invoiceId);
    assert.equal(purchases.length, 1);
    assert.equal(purchases[0].MemberID, result.newMember.memberId);
    assert.equal(purchases[0].StartDate, purchases[0].InvoiceDate);
    assert.equal(result.purchasedPackages[0].packageId, 4);
  });
}

module.exports = { runRetailCases };
