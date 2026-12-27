"use strict";

const assert = require("node:assert/strict");
const { today } = require("../../../src/shared/salesUtils");

const { addDays, issueInvoice } = require("./fixtures");

async function runRevenueCases(t, pool, request) {
  // The seed dates follow the day it ran and it has no invoice on D-100 or D-99.
  const currentDay = today();
  const historyDay = addDays(currentDay, -100);
  const emptyDay = addDays(currentDay, -99);
  const issue = (options) => issueInvoice(pool, options);

  async function storedInvoices(branch, from, to = from) {
    const result = await pool.request().input("branch", branch).input("from", from).input("to", to).query(`
      SELECT InvoiceID, CONVERT(char(10), IssuedAt, 23) AS BusinessDate, TotalAmount
      FROM dbo.INVOICE WHERE BranchID = @branch
        AND IssuedAt >= @from AND IssuedAt < DATEADD(day, 1, CAST(@to AS date));
    `);
    return result.recordset;
  }

  const sumAmounts = (rows) => rows.reduce((sum, invoice) => sum + Number(invoice.TotalAmount), 0);
  const get = (path, role = "admin", status = 200) => request("GET", path, { role, status });
  const daily = (branch, date, role) => get("/branches/" + branch + "/daily-revenue?date=" + date, role);
  const list = (branch, date, role) => get("/invoices?pageSize=100&branchId=" + branch + "&date=" + date, role);

  const bottle = { variantId: 5, quantity: 1 };
  const mixed = await issue({
    date: historyDay, member: 2, packages: [3], products: [{ ...bottle, quantity: 2 }], discount: 39000,
  });
  const plain = await issue({ date: historyDay, products: [bottle] });
  const historicalB2 = await issue({ date: historyDay, branch: 2, products: [{ ...bottle, quantity: 2 }] });
  const todayB1 = await issue({ date: currentDay, member: 2, packages: [3], products: [bottle] });
  const todayB2 = await issue({ date: currentDay, branch: 2, products: [bottle] });

  await t.test("TC-UC2.32-01 Receptionist sees today's own-branch invoices and detail", async () => {
    const invoices = await get("/invoices?pageSize=100", "desk");
    assert.ok(invoices.some((invoice) => invoice.invoiceId === todayB1.InvoiceID));
    assert.ok(invoices.every((invoice) => invoice.branchId === 1));
    assert.ok(invoices.every((invoice) => invoice.invoiceId !== todayB2.InvoiceID));
    const expected = await storedInvoices(1, currentDay);
    assert.deepEqual(invoices.map((x) => x.invoiceId).sort(), expected.map((x) => x.InvoiceID).sort());
    const invoice = await get("/invoices/" + todayB1.InvoiceID, "desk");
    assert.equal(invoice.productLines[0].variantId, 5);
    assert.equal(invoice.purchasedPackages[0].packageId, 3);
    const totals = await daily(1, currentDay, "desk");
    assert.equal(totals.invoiceCount, expected.length);
    assert.equal(totals.totalRevenue, sumAmounts(expected));
  });

  await t.test("TC-UC2.32-04 Manager and Admin read historical invoices within branch scope", async () => {
    const managerInvoices = await list(1, historyDay, "manager");
    assert.deepEqual(managerInvoices.map((x) => x.invoiceId).sort(), [mixed.InvoiceID, plain.InvoiceID].sort());
    const ownDetail = await get("/invoices/" + mixed.InvoiceID, "manager");
    assert.equal(ownDetail.invoice.branchId, 1);
    assert.equal(ownDetail.purchasedPackages[0].packageId, 3);
    for (const [branch, count, invoice] of [[1, 2, mixed], [2, 1, historicalB2]]) {
      const adminInvoices = await list(branch, historyDay, "admin");
      assert.equal(adminInvoices.length, count);
      assert.ok(adminInvoices.every((row) => row.branchId === branch));
      assert.ok(adminInvoices.some((row) => row.invoiceId === invoice.InvoiceID));
      assert.equal((await get("/invoices/" + invoice.InvoiceID)).invoice.totalAmount, Number(invoice.TotalAmount));
      assert.equal((await daily(branch, historyDay)).invoiceCount, count);
    }
    await get("/invoices?branchId=2&date=" + historyDay, "manager", 403);
  });

  await t.test("TC-UC2.32-05 daily revenue reconciles discounted net invoices and count", async () => {
    const detail = await get("/invoices/" + mixed.InvoiceID);
    assert.equal(detail.invoice.discountAmount, 39000);
    assert.ok(detail.invoice.totalAmount < detail.invoice.subtotal);
    const totals = await daily(1, historyDay, "manager");
    const expected = await storedInvoices(1, historyDay);
    assert.equal(expected.length, 2);
    assert.equal(totals.invoiceCount, expected.length);
    assert.equal(totals.totalRevenue, sumAmounts(expected));
  });

  await t.test("TC-UC2.32-06 partial: empty invoice day returns an empty list and zero revenue", async (caseTest) => {
    assert.deepEqual(await storedInvoices(1, emptyDay), []);
    assert.deepEqual(await list(1, emptyDay), []);
    assert.deepEqual(await daily(1, emptyDay), {
      branchId: 1, date: emptyDay, invoiceCount: 0, totalRevenue: 0,
    });
    caseTest.diagnostic("API/SQL evidence: verify the no-records message in the browser.");
  });

  await t.test("TC-UC2.33-01 revenue groups by day, month, quarter and year", async () => {
    const from = addDays(currentDay, -200);   // seed invoices of branch 1 on D-200, D-120, D-60, D-45
    const to = addDays(currentDay, -40);
    const invoices = await storedInvoices(1, from, to);
    assert.ok(new Set(invoices.map((invoice) => invoice.BusinessDate.slice(0, 7))).size > 1);
    const periodFor = {
      DAY: (date) => date,
      MONTH: (date) => date.slice(0, 7),
      QUARTER: (date) => date.slice(0, 4) + "-Q" + Math.ceil(Number(date.slice(5, 7)) / 3),
      YEAR: (date) => date.slice(0, 4),
    };
    for (const [granularity, key] of Object.entries(periodFor)) {
      const expected = new Map();
      for (const invoice of invoices) {
        const period = key(invoice.BusinessDate);
        const totals = expected.get(period) ?? { period, totalRevenue: 0, invoiceCount: 0 };
        totals.totalRevenue += Number(invoice.TotalAmount);
        totals.invoiceCount += 1;
        expected.set(period, totals);
      }
      const actual = await get("/reports/revenue?from=" + from + "&to=" + to + "&granularity=" + granularity, "manager");
      assert.deepEqual(actual, [...expected.values()].sort((a, b) => a.period.localeCompare(b.period)));
    }
  });

  await t.test("TC-UC2.33-02 Admin compares branches and Manager is limited to B1", async () => {
    const filter = "?date=" + historyDay;
    const comparison = await get("/reports/revenue/branch-comparison" + filter);
    const amountB1 = Number(mixed.TotalAmount) + Number(plain.TotalAmount);
    const amountB2 = Number(historicalB2.TotalAmount);
    assert.notEqual(amountB1, amountB2);
    for (const [branch, totalRevenue, invoiceCount] of [[1, amountB1, 2], [2, amountB2, 1]]) {
      const row = comparison.find((entry) => entry.branchId === branch);
      assert.ok(row, "missing branch " + branch);
      assert.equal(row.totalRevenue, totalRevenue);
      assert.equal(row.invoiceCount, invoiceCount);
      assert.deepEqual(await get("/reports/revenue" + filter + "&branchId=" + branch), [
        { period: historyDay, totalRevenue, invoiceCount },
      ]);
    }
    assert.deepEqual(await get("/reports/revenue" + filter, "manager"), [
      { period: historyDay, totalRevenue: amountB1, invoiceCount: 2 },
    ]);
    await get("/reports/revenue" + filter + "&branchId=2", "manager", 403);
    await get("/reports/revenue/branch-comparison" + filter, "manager", 403);
  });

  await t.test("TC-UC2.33-03 top packages include the rolling six-month boundary across branches", async () => {
    const dates = (await pool.request().input("endDate", currentDay).query(`
      SELECT CONVERT(char(10), DATEADD(month, -6, CAST(@endDate AS date)), 23) AS Boundary,
        CONVERT(char(10), DATEADD(day, -1, DATEADD(month, -6, CAST(@endDate AS date))), 23) AS BeforeBoundary;
    `)).recordset[0];
    async function createPackage(name, price) {
      return request("POST", "/packages", {
        role: "admin", status: 201,
        payload: { packageName: "S4 Report " + name, packageType: "GYM", durationDays: 30, price },
      });
    }
    const inside = await createPackage("Inside", 5000000);
    const atBoundary = await createPackage("Boundary", 3500000);
    const outside = await createPackage("Outside", 7000000);
    const insideInvoice = await issue({ date: currentDay, branch: 2, member: 3, packages: [inside.packageId] });
    const boundaryInvoice = await issue({ date: dates.Boundary, member: 2, packages: [atBoundary.packageId] });
    await issue({ date: dates.BeforeBoundary, member: 2, packages: [outside.packageId] });

    const ranking = await get("/reports/top-packages");
    assert.ok(ranking.every((row) => row.packageId !== outside.packageId));
    const selected = ranking.filter((row) => [inside.packageId, atBoundary.packageId].includes(row.packageId));
    assert.deepEqual(selected.map(({ packageId, quantity, revenue }) => ({ packageId, quantity, revenue })), [
      { packageId: inside.packageId, quantity: 1, revenue: Number(insideInvoice.TotalAmount) },
      { packageId: atBoundary.packageId, quantity: 1, revenue: Number(boundaryInvoice.TotalAmount) },
    ]);
  });

  await t.test("TC-UC2.33-05 best-seller ranks, quantities and allocations match net sales", async () => {
    const best = await get("/reports/best-sellers?date=" + historyDay + "&limit=100", "manager");
    // Package gross 3.6M and products gross 300k on the mixed invoice.
    const productShare = Math.floor(Number(mixed.TotalAmount) * 300000 / 3900000);
    assert.deepEqual(best.map(({ itemType, itemId, quantity, revenue }) => ({ itemType, itemId, quantity, revenue })), [
      { itemType: "PACKAGE", itemId: 3, quantity: 1, revenue: Number(mixed.TotalAmount) - productShare },
      { itemType: "PRODUCT", itemId: 5, quantity: 3, revenue: productShare + Number(plain.TotalAmount) },
    ]);
    assert.equal(best.reduce((sum, item) => sum + item.revenue, 0), sumAmounts(await storedInvoices(1, historyDay)));
  });

  await t.test("TC-UC2.33-06 partial: empty report clears revenue and best-seller data", async (caseTest) => {
    for (const path of ["/reports/revenue", "/reports/best-sellers"]) {
      assert.ok((await get(path + "?date=" + historyDay, "manager")).length > 0);
      assert.deepEqual(await get(path + "?date=" + emptyDay, "manager"), []);
    }
    caseTest.diagnostic("API/SQL evidence: verify empty-state text and cleared charts in the browser.");
  });
}

module.exports = { runRevenueCases };
