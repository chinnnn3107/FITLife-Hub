"use strict";

const assert = require("node:assert/strict");
const { today } = require("../../../src/shared/salesUtils");
const { addDays, createMember, issueInvoice } = require("./fixtures");

async function runAnalyticsCases(t, pool, request) {
  const day = today();
  const get = (name, query = {}, role = "admin", status = 200) =>
    request("GET", "/reports/" + name + "?" + new URLSearchParams(query), { role, status });
  const range = (from, to = from, branchId = 1) => ({ from, to, branchId });
  // The seed dates follow the day it ran: D-195 = work schedule 1, D-188 = 2, D-181 = 3, D-174 = 4, D-167 = 5,
  // D-160 = 6 (Hung's PT sessions with Huy at branch 1), D+3 = Vy's Booked session with Huy at branch 2.
  const seedDay = (offset) => addDays(day, offset);
  const empty = range("2000-01-01");
  const retention = (query) => get("retention", { branchId: 1, pageSize: 100, ...query });

  await t.test("TC-UC2.34-01 distinct first purchases and renewals are attributed by branch", async () => {
    const date = "2026-08-04";
    const renewalDate = "2026-08-06";
    const query = { from: date, to: renewalDate };
    const registrationDay = { from: date, to: date, branchId: 1 };
    const before = await get("membership-growth", query);
    const beforeRegistrations = await get("membership-growth", registrationDay);
    const member = await createMember(pool, 1, date);
    await issueInvoice(pool, { date: "2026-08-05", member, packages: [2, 3] });
    await issueInvoice(pool, { date, branch: 2, member: await createMember(pool, 2, date), packages: [2] });
    await issueInvoice(pool, { date: renewalDate, member, packages: [2, 3] });
    const after = await get("membership-growth", query);
    const registrations = await get("membership-growth", registrationDay);
    assert.equal(registrations.branches[0].newMembers, beforeRegistrations.branches[0].newMembers + 1);
    for (const branchId of [1, 2]) {
      const baseline = before.branches.find((row) => row.branchId === branchId);
      const row = after.branches.find((entry) => entry.branchId === branchId);
      assert.equal(row.newMembers, baseline.newMembers + 1);
      assert.equal(row.renewals, baseline.renewals + (branchId === 1 ? 1 : 0));
      const scoped = await get("membership-growth", range(date, renewalDate, branchId));
      assert.deepEqual(scoped.branches, [row]);
      const stored = (await pool.request().input("today", day).input("branch", branchId).query(`
        SELECT COUNT(*) AS Quantity FROM dbo.fn_PurchasedPackage_State(@today)
        WHERE SoldAtBranchID = @branch AND State = 'Valid';
      `)).recordset[0].Quantity;
      assert.equal(row.validPurchasedPackages, stored);
    }
  });

  await t.test("TC-UC2.34-02 expiry window includes both endpoints", async () => {
    const ids = [];
    for (const [index, offset] of [-1, 0, 7, 8].entries()) {
      const date = addDays(day, offset - 89);
      const member = await createMember(pool, 10 + index, date);
      await issueInvoice(pool, { date, member, packages: [1] });
      ids.push(member);
    }
    const rows = (await retention({ kind: "EXPIRING", endsWithinDays: 7 }))
      .filter((row) => ids.includes(row.member.memberId));
    assert.deepEqual(rows.map((row) => [row.member.memberId, row.packageEndDate]), [
      [ids[1], day], [ids[2], addDays(day, 7)],
    ]);
  });

  await t.test("TC-UC2.34-03 inactive report uses last check-in and current package coverage", async () => {
    const [old, recent, expired] = await Promise.all(
      [20, 21, 22].map((key) => createMember(pool, key, addDays(day, -90))),
    );
    for (const [member, offset, packageId] of [[old, -31, 2], [recent, -2, 2], [expired, -90, 1]]) {
      const purchaseDate = addDays(day, offset);
      await issueInvoice(pool, { date: purchaseDate, member, packages: [packageId] });
      await pool.request().input("member", member).input("at", purchaseDate + "T17:00:00").query(`
        INSERT INTO dbo.CHECK_IN (MemberID, BranchID, CheckInTime, CheckOutTime)
        VALUES (@member, 1, @at, DATEADD(minute, 15, CAST(@at AS datetime)));
      `);
    }
    const rows = (await retention({ kind: "INACTIVE", inactiveDays: 30 }))
      .filter((row) => [old, recent, expired].includes(row.member.memberId));
    assert.equal(rows.length, 1);
    const [item] = rows;
    assert.equal(item.member.memberId, old);
    assert.equal(item.lastCheckIn.slice(0, 10), addDays(day, -31));
    assert.equal(item.packageEndDate, addDays(day, 333));
  });

  await t.test("TC-UC2.34-04 partial: tier distribution totals, percentage and access", async (caseTest) => {
    const rows = await get("tier-distribution");
    const expected = (await pool.request().query(`
      SELECT t.TierName, COUNT(m.MemberID) AS Quantity
      FROM dbo.MEMBER_TIER t LEFT JOIN dbo.MEMBER m ON m.TierID = t.TierID GROUP BY t.TierName;
    `)).recordset;
    const total = expected.reduce((sum, row) => sum + row.Quantity, 0);
    assert.equal(rows.length, expected.length);
    for (const { TierName, Quantity } of expected) {
      const item = rows.find((row) => row.tier === TierName);
      assert.equal(item?.memberCount, Quantity);
      assert.ok(Math.abs(Number(item.percentage) - Quantity * 100 / total) < 0.01);
    }
    await get("tier-distribution", {}, "manager", 403);
    caseTest.diagnostic("Verify the tier-distribution section is hidden for the Manager in the browser.");
  });

  await t.test("TC-UC2.34-05 partial: an empty period does not borrow growth events", async (caseTest) => {
    const data = await get("membership-growth", empty);
    assert.deepEqual(data.months, []);
    assert.ok(data.branches.every((row) => row.newMembers === 0 && row.renewals === 0));
    caseTest.diagnostic("Verify no-data guidance and a suggestion to change the period in the browser.");
  });

  await t.test("TC-UC2.35-01 occupancy assigns the 18:00 boundary to the next slot", async () => {
    // D-27: the seed has one check-in of Hung at branch 1 (17:45-19:10).
    const visitDay = seedDay(-27);
    await pool.request().query(`
      INSERT INTO dbo.CHECK_IN (MemberID, BranchID, CheckInTime, CheckOutTime) VALUES
        (1, 1, '${visitDay}T17:05:00', '${visitDay}T17:15:00'),
        (1, 1, '${visitDay}T17:20:00', '${visitDay}T17:30:00'),
        (1, 1, '${visitDay}T18:00:00', '${visitDay}T18:15:00');
    `);
    const rows = await get("occupancy", range(visitDay));
    assert.equal(rows[0].timeSlot.startTime, "17:00");
    for (const [hour, count] of [["17:00", 3], ["18:00", 1]]) {
      const row = rows.find((item) => item.timeSlot.startTime === hour);
      assert.equal(row?.checkInCount, count);
      assert.ok(Math.abs(Number(row.occupancyRate) - count * 100 / 300) < 0.001);
    }
    assert.equal(rows.reduce((sum, row) => sum + row.checkInCount, 0), 4);
  });

  await t.test("TC-UC2.35-02 PT utilisation distinguishes booked, completed and cancelled", async () => {
    const b1 = await get("pt-utilisation", range(seedDay(-195), seedDay(-188)));
    const b2 = await get("pt-utilisation", range(seedDay(3), seedDay(3), 2));
    assert.deepEqual(b1.map((r) => [r.trainer.trainerId, r.bookedCount, r.completedCount]), [[3, 0, 1]]);
    assert.deepEqual(b2.map((r) => [r.trainer.trainerId, r.bookedCount, r.completedCount]), [[3, 1, 0]]);
  });

  await t.test("TC-UC2.35-03 booking demand is grouped by branch, date and slot", async () => {
    const date = seedDay(16);   // Vy's Pending booking request
    const b2 = await get("booking-demand", range(date, date, 2));
    assert.deepEqual(b2.map((r) => [r.date, r.branch.branchId, r.timeSlot.startTime, r.requestCount]), [[date, 2, "17:00", 1]]);
    assert.deepEqual(await get("booking-demand", range(date)), []);
    assert.deepEqual(await get("booking-demand", range(seedDay(17), seedDay(17), 2)), []);
  });

  await t.test("TC-UC2.35-04 group fill counts registered places and excludes cancelled sessions", async () => {
    // Session 2 has one seeded registration. Add seven members with paid Group Class packages.
    for (let key = 30; key < 37; key++) {
      const member = await createMember(pool, key, seedDay(-10));
      const invoice = await issueInvoice(pool, { date: seedDay(-10), member, packages: [3] });
      await pool.request().input("member", member).input("invoice", invoice.InvoiceID)
        .input("now", seedDay(-9) + "T10:00:00").query(`
        DECLARE @purchase int = (SELECT PurchasedPackageID FROM dbo.PURCHASED_PACKAGE WHERE InvoiceID = @invoice);
        EXEC dbo.sp_RegisterGroupSession @MemberID = @member, @GroupSessionID = 2,
          @PurchasedPackageID = @purchase, @Now = @now;
      `);
    }
    await pool.request().query("UPDATE dbo.GROUP_SESSION SET Status = 'Cancelled' WHERE GroupSessionID = 3");
    const rows = await get("group-fill-rate", range(seedDay(2), seedDay(4)));   // seed sessions 2 (D+2) and 3 (D+4)
    assert.deepEqual(rows.map((r) => [r.groupClass.groupClassId, r.instructor.instructorId, r.sessionCount,
      r.registeredCount, r.capacity, Number(r.fillRate)]), [[2, 11, 1, 8, 20, 40]]);
  });

  await t.test("TC-UC2.35-05 partial: operational endpoints return arrays without stale data", async (caseTest) => {
    for (const name of ["occupancy", "pt-utilisation", "booking-demand", "group-fill-rate"]) {
      assert.deepEqual(await get(name, empty), []);
    }
    caseTest.diagnostic("Verify old bars, busiest-slot labels and activity rows clear in the browser.");
  });

  await t.test("TC-UC2.35-07 Manager gets default B1 scope and cannot force B2", async () => {
    for (const name of ["occupancy", "pt-utilisation", "booking-demand", "group-fill-rate"]) {
      const { from, to } = range("2026-01-01", "2026-11-30");
      const b1 = await get(name, { from, to, branchId: 1 });
      assert.deepEqual(await get(name, { from, to }, "manager"), b1);
      await get(name, { from, to, branchId: 2 }, "manager", 403);
      await get(name, { from, to }, "desk", 403);
    }
  });

  await t.test("TC-UC2.36-01 three completed sessions with 5, 3 and no rating yield mean 4", async () => {
    await pool.request().query(`
      DECLARE @five int = (SELECT AppointmentID FROM dbo.PT_APPOINTMENT WHERE WorkScheduleID = 3 AND Status = 'Completed');
      DECLARE @three int = (SELECT AppointmentID FROM dbo.PT_APPOINTMENT WHERE WorkScheduleID = 4 AND Status = 'Completed');
      EXEC dbo.sp_RatePTAppointment @AppointmentID = @five, @MemberID = 1, @Rating = 5;
      EXEC dbo.sp_RatePTAppointment @AppointmentID = @three, @MemberID = 1, @Rating = 3;
    `);
    const [row] = await get("pt-ratings", range(seedDay(-181), seedDay(-167)));
    assert.equal(row.trainer.trainerId, 3);
    assert.equal(row.sessionsTaught, 3);
    assert.equal(Number(row.averageRating), 4);
    assert.deepEqual(row.distribution, { 1: 0, 2: 0, 3: 1, 4: 0, 5: 1 });
  });

  await t.test("TC-UC2.36-02 partial: branch and period filters reconcile completed session details", async (caseTest) => {
    const query = range(seedDay(-195), seedDay(-188));
    const [summary] = await get("pt-ratings", query);
    const rows = (await pool.request().input("from", query.from).input("to", query.to)
      .input("trainer", summary.trainer.trainerId).query(`
        SELECT Status, Rating FROM dbo.vw_PTAppointment_Detail
        WHERE BranchID = 1 AND TrainerID = @trainer AND WorkDate BETWEEN @from AND @to;
      `)).recordset;
    assert.ok(rows.some((row) => row.Status === "Cancelled"));
    const completed = rows.filter((row) => row.Status === "Completed");
    assert.equal(summary.sessionsTaught, completed.length);
    assert.equal(summary.distribution[5], completed.filter((row) => row.Rating === 5).length);
    assert.deepEqual(await get("pt-ratings", { ...query, branchId: 2 }), []);
    caseTest.diagnostic("Verify the trainer/period drill-down in the browser.");
  });

  await t.test("TC-UC2.36-03 partial: empty rating window returns no trainers", async (caseTest) => {
    assert.deepEqual(await get("pt-ratings", empty), []);
    caseTest.diagnostic("Verify no-data guidance in the browser.");
  });

  await t.test("TC-UC2.36-04 partial: completed unrated sessions keep a trainer without a score", async (caseTest) => {
    const [row] = await get("pt-ratings", range(seedDay(-160)));
    assert.equal(row.trainer.trainerId, 3);
    assert.equal(row.sessionsTaught, 1);
    assert.equal(row.averageRating, null);
    assert.equal(row.hasReviews, false);
    assert.deepEqual(row.distribution, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
    caseTest.diagnostic("Verify the No reviews yet label in the browser.");
  });

  await t.test("TC-UC2.36-06 rating access is branch-scoped for Manager and denied to desk", async () => {
    const { from, to } = range(seedDay(-365), day);
    const b1 = await get("pt-ratings", { from, to, branchId: 1 });
    const b2 = await get("pt-ratings", { from, to, branchId: 2 });
    assert.ok(b1.length > 0 && b2.length > 0);
    assert.notDeepEqual(b1, b2);
    assert.deepEqual(await get("pt-ratings", { from, to }, "manager"), b1);
    await get("pt-ratings", { from, to, branchId: 2 }, "manager", 403);
    await get("pt-ratings", { from, to }, "desk", 403);
  });
}

module.exports = { runAnalyticsCases };
