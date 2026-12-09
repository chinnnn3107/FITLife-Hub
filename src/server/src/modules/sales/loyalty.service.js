"use strict";
// Loyalty points and member tiers (SAD 4.11; UC 2.8, UC 2.40, UC 2.41; LOY-01 to LOY-07).
//
// Rules:
//   - An invoice earns floor(TotalAmount / 100,000) points (LOY-02), added to the points of the current year.
//   - The tier of a member is the highest tier whose MinYearlyPoints <= the member's points (LOY-05).
//     During the year a tier is only raised, never lowered (LOY-04).
//   - On 1 January the tier is set from the points of the previous year (kept, raised or lowered), the points
//     go back to 0 and PointsYear becomes the new year (LOY-06, UC 2.41). An invoice that arrives before the
//     yearly job has run applies the same rule to that member first.
// (The stored procedure sp_CreateInvoice in src/database/procedures applies exactly the same rules in SQL.)
const loyaltyRepository = require("./loyalty.repository");
const unitOfWork = require("../../db/unitOfWork");
const clock = require("../../shared/clock");
const {
  AppError,
  msg,
  notFound,
  forbidden,
  validation,
} = require("../../shared/errors");
const { ROLES } = require("../../middleware/auth");

const VND_PER_POINT = 100000;

// Points earned by an invoice total (LOY-02; the same formula as dbo.fn_InvoicePoints).
function pointsForAmount(totalAmount) {
  const points = Math.floor(Number(totalAmount) / VND_PER_POINT);
  return Math.max(0, points);
}

// The highest tier reached with `points` (LOY-05), or null.
// tiers use the API shape { tierId, tierRank, minYearlyPoints }.
function findTierForPoints(tiers, points) {
  let best = null;
  for (const tier of tiers)
    if (tier.minYearlyPoints <= points)
      if (best === null || tier.minYearlyPoints > best.minYearlyPoints)
        best = tier;
  return best;
}

// Checks the tier ladder of UC 2.40 / LOY-01 and returns a list of field errors (empty list = valid):
// unique name, rank and threshold, and a higher rank needs a higher threshold.
function checkTierLadder(tiers) {
  const details = [];
  const usedNames = [];
  const usedRanks = [];
  const usedPoints = [];

  for (const tier of tiers) {
    const name = tier.tierName.trim().toLowerCase();
    if (usedNames.includes(name)) {
      details.push({
        field: "tierName",
        code: "DUPLICATE_VALUE",
        message: msg(
          'Tên hạng "' + tier.tierName + '" đã được dùng.',
          'Tier name "' + tier.tierName + '" is already used.',
        ),
      });
    }
    if (usedRanks.includes(tier.tierRank)) {
      details.push({
        field: "tierRank",
        code: "DUPLICATE_VALUE",
        message: msg(
          "Thứ hạng " + tier.tierRank + " đã được dùng.",
          "Rank " + tier.tierRank + " is already used.",
        ),
      });
    }
    if (usedPoints.includes(tier.minYearlyPoints)) {
      details.push({
        field: "minYearlyPoints",
        code: "DUPLICATE_VALUE",
        message: msg(
          tier.minYearlyPoints + " điểm đã là ngưỡng của một hạng khác.",
          tier.minYearlyPoints + " points is already the threshold of another tier.",
        ),
      });
    }
    usedNames.push(name);
    usedRanks.push(tier.tierRank);
    usedPoints.push(tier.minYearlyPoints);
  }

  // Sort a copy by rank, then compare each tier with the one below it.
  const byRank = tiers.slice().sort((a, b) => a.tierRank - b.tierRank);
  for (let i = 1; i < byRank.length; i++) {
    const lower = byRank[i - 1];
    const higher = byRank[i];
    if (higher.minYearlyPoints <= lower.minYearlyPoints) {
      details.push({
        field: "minYearlyPoints",
        code: "TIER_ORDER",
        message: msg(
          'Hạng cao hơn cần ngưỡng điểm cao hơn: "' + higher.tierName + '" (hạng ' + higher.tierRank +
            ") phải cần hơn " + lower.minYearlyPoints + " điểm.",
          'A higher rank needs a higher threshold: "' + higher.tierName + '" (rank ' + higher.tierRank +
            ") must need more than " + lower.minYearlyPoints + " points.",
        ),
      });
    }
  }
  return details;
}

// ---------- Converting database rows to API objects ----------

function toTier(row) {
  const tier = {
    tierId: row.TierID,
    tierName: row.TierName,
    tierRank: row.TierRank,
    minYearlyPoints: row.MinYearlyPoints,
    discountPercent: row.DiscountPercent,
  };
  if (row.MemberCount !== undefined) {
    tier.memberCount = row.MemberCount;
  }
  return tier;
}

// The short form of a tier used inside other answers.
function tierReference(tier) {
  if (!tier) return null;
  return {
    tierId: tier.tierId,
    tierName: tier.tierName,
    tierRank: tier.tierRank,
  };
}

async function readTiers(tx) {
  const rows = await loyaltyRepository.listTiers(tx);
  return rows.map(toTier);
}

// Checks `candidate` against the other tiers: duplicates give 409, a wrong order gives 422 (API Contract, Table 21).
function assertLadder(otherTiers, candidate) {
  const details = checkTierLadder(otherTiers.concat([candidate]));
  const duplicates = details.filter((d) => d.code === "DUPLICATE_VALUE");
  if (duplicates.length > 0) {
    throw new AppError(
      409,
      "DUPLICATE_VALUE",
      msg(
        "Tên, hạng hoặc ngưỡng điểm đã được dùng.",
        "The name, rank or threshold is already used.",
      ),
      duplicates,
    );
  }
  if (details.length > 0) {
    throw validation(details);
  }
}

// ---------- Tiers (Admin, UC 2.40) ----------

// GET /member-tiers
async function listTiers() {
  const rows = await loyaltyRepository.listTiers(null, { withCounts: true });
  return rows.map(toTier);
}

// POST /member-tiers
async function createTier(data) {
  const tierId = await unitOfWork.withTransaction(async function (tx) {
    const tiers = await readTiers(tx);
    assertLadder(tiers, data);
    return loyaltyRepository.insertTier(tx, data);
  });
  return toTier(await loyaltyRepository.findTierById(null, tierId));
}

// PATCH /member-tiers/{id}. A new discount applies only to later invoices (INV-09).
async function updateTier(tierId, changes) {
  await unitOfWork.withTransaction(async function (tx) {
    const tiers = await readTiers(tx);
    const current = tiers.find((t) => t.tierId === tierId);

    if (!current) throw notFound("memberTier");

    const updated = { ...current, ...changes };
    const otherTiers = tiers.filter((t) => t.tierId !== tierId);
    assertLadder(otherTiers, updated);
    await loyaltyRepository.updateTier(tx, tierId, updated);
  });
  return toTier(await loyaltyRepository.findTierById(null, tierId));
}

// DELETE /member-tiers/{id}: only a tier without members (UC 2.40, alternative flow 2).
async function deleteTier(tierId) {
  await unitOfWork.withTransaction(async function (tx) {
    const tiers = await readTiers(tx);
    const current = tiers.find((t) => t.tierId === tierId);

    if (!current) throw notFound("memberTier");

    const memberCount = await loyaltyRepository.countMembersInTier(tx, tierId);
    if (memberCount > 0) {
      throw new AppError(
        409,
        "TIER_HAS_MEMBERS",
        msg(
          "Không thể xóa hạng đang có hội viên.",
          "A tier that still has members cannot be deleted.",
        ),
      );
    }
    await loyaltyRepository.deleteTier(tx, tierId);
  });
}

// ---------- Points of one member (used inside the invoice transaction) ----------

// UC 2.41 for one member, inside the caller's transaction: only when PointsYear is before `year`.
async function ensurePointsYear(tx, member, year) {
  if (member.PointsYear >= year) return member;

  await loyaltyRepository.applyYearStart(tx, year, member.MemberID);

  return loyaltyRepository.findMemberLoyalty(tx, member.MemberID, {
    lock: true,
  });
}

// Before the invoice is inserted: locks the member row, applies the year-start rule if needed and returns
// the discount of the member's current tier, which the invoice keeps as TierDiscountPercent (INV-09).
async function prepareMemberForInvoice(tx, memberId, issuedAt) {
  if (issuedAt === undefined) issuedAt = clock.now();

  let member = await loyaltyRepository.findMemberLoyalty(tx, memberId, {
    lock: true,
  });

  if (!member) throw notFound("member");

  member = await ensurePointsYear(tx, member, issuedAt.getFullYear());

  return {
    memberId: memberId,
    tierId: member.TierID,
    tierName: member.TierName,
    discountPercent: member.DiscountPercent,
  };
}

// After the invoice is inserted, in the same transaction: adds the invoice points and raises the tier
// when a higher threshold is reached (LOY-02, LOY-04, LOY-05). Never lowers the tier during the year.
// invoice: { memberId, totalAmount, issuedAt? }
async function addInvoicePoints(tx, invoice) {
  const memberId = invoice.memberId;
  const issuedAt = invoice.issuedAt || clock.now();

  let member = await loyaltyRepository.findMemberLoyalty(tx, memberId, {
    lock: true,
  });

  if (!member) throw notFound("member");

  member = await ensurePointsYear(tx, member, issuedAt.getFullYear());

  const pointsEarned = pointsForAmount(invoice.totalAmount);
  const loyaltyPoints = member.LoyaltyPoints + pointsEarned;
  if (pointsEarned > 0)
    await loyaltyRepository.addPoints(tx, memberId, pointsEarned);

  const tiers = await readTiers(tx);
  const tierBefore = tiers.find((t) => t.tierId === member.TierID);
  const reachedTier = findTierForPoints(tiers, loyaltyPoints);
  const upgraded = Boolean(
    reachedTier && tierBefore && reachedTier.tierRank > tierBefore.tierRank,
  );

  if (upgraded)
    await loyaltyRepository.setMemberTier(tx, memberId, reachedTier.tierId);

  return {
    memberId: memberId,
    pointsEarned: pointsEarned,
    loyaltyPoints: loyaltyPoints,
    pointsYear: issuedAt.getFullYear(),
    tierBefore: tierReference(tierBefore),
    tierAfter: tierReference(upgraded ? reachedTier : tierBefore),
    upgraded: upgraded,
  };
}

// GET /members/{id}/loyalty (MEM: own; REC, BM, ADM): the stored tier and points (UC 2.8).
async function getMemberLoyalty(user, memberId) {
  if (
    user.role === ROLES.MEMBER &&
    Number(user.personId) !== Number(memberId)
  ) {
    throw forbidden();
  }

  const member = await loyaltyRepository.findMemberLoyalty(null, memberId);
  if (!member) throw notFound("member");

  const tiers = await readTiers(null);
  const tier = tiers.find((t) => t.tierId === member.TierID);
  const points = member.LoyaltyPoints;

  // The next tier is the one with the lowest rank above the member's rank.
  let nextTier = null;
  for (const t of tiers)
    if (t.tierRank > tier.tierRank)
      if (nextTier === null || t.tierRank < nextTier.tierRank) nextTier = t;

  let pointsToNextTier = null;
  if (nextTier)
    pointsToNextTier = Math.max(0, nextTier.minYearlyPoints - points);

  return {
    memberId: member.MemberID,
    tier: tierReference(tier),
    discountPercent: tier.discountPercent,
    loyaltyPoints: points,
    pointsYear: member.PointsYear,
    nextTier: tierReference(nextTier),
    pointsToNextTier: pointsToNextTier,
  };
}

// UC 2.41, called by the Scheduler on 1 January (and at start-up if it was missed). Safe to repeat.
async function closeLoyaltyYear(year) {
  if (year === undefined) year = clock.now().getFullYear();

  const pending = await loyaltyRepository.countMembersBeforeYear(null, year);
  if (pending === 0) return { year: year, processed: 0 };

  await unitOfWork.withTransaction(function (tx) {
    return loyaltyRepository.applyYearStart(tx, year, null);
  });

  return { year: year, processed: pending };
}

module.exports = {
  pointsForAmount,
  findTierForPoints,
  checkTierLadder,
  listTiers,
  createTier,
  updateTier,
  deleteTier,
  prepareMemberForInvoice,
  addInvoicePoints,
  getMemberLoyalty,
  closeLoyaltyYear,
};
