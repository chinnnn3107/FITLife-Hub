'use strict';
const { AppError, msg, notFound, forbidden, validation } = require('../../shared/errors');
const { ROLES } = require('../../middleware/rbac');

/**
 * LoyaltyService (SAD 4.11; UC 2.8, UC 2.40, UC 2.41; LOY-01 to LOY-07).
 *
 * Tier rules, used by the invoice transaction of S3-17 (POS, Dat) and by the year-end job:
 *   - An invoice earns floor(TotalAmount / 100,000) points (LOY-02), added to the points of the current year.
 *   - The tier of a member is the highest tier whose MinYearlyPoints <= the member's points (LOY-05).
 *     During the year a tier is only raised, never lowered (LOY-04).
 *   - On 1 January the tier is set from the points of the previous year (kept, raised or lowered), the points
 *     go back to 0 and PointsYear becomes the new year (LOY-06, UC 2.41). An invoice that arrives before the
 *     job has run applies the same rule to that member first.
 *
 * How S3-17 uses it, inside its own withTransaction (tx):
 *   const { discountPercent } = await loyalty.prepareMemberForInvoice(tx, memberId, issuedAt);   // INV-09
 *   ... create the invoice with TierDiscountPercent = discountPercent ...
 *   const result = await loyalty.addInvoicePoints(tx, { memberId, totalAmount, issuedAt });      // LOY-02, LOY-05
 *   // result.pointsEarned, result.loyaltyPoints, result.tierBefore, result.tierAfter, result.upgraded
 * (sp_CreateInvoice in src/database/procedures applies exactly the same rules in SQL.)
 */

const POINTS_PER_VND = 100000;

/** Points earned by an invoice total (LOY-02; same formula as dbo.fn_InvoicePoints). */
const pointsForAmount = (totalAmount) => Math.max(0, Math.floor(Number(totalAmount) / POINTS_PER_VND));

/** Highest tier reached with `points` (LOY-05). `tiers` uses the API shape { tierId, tierRank, minYearlyPoints }. */
function findTierForPoints(tiers, points) {
  return (
    [...tiers].filter((t) => t.minYearlyPoints <= points).sort((a, b) => b.minYearlyPoints - a.minYearlyPoints)[0] ||
    null
  );
}

/**
 * Checks the tier ladder of UC 2.40 / LOY-01 and returns field errors (empty = valid):
 * unique name, rank and threshold; a higher rank needs a higher threshold; the lowest rank starts at 0 points,
 * so every member always has a tier (new members start at the lowest tier, LOY-05).
 */
function checkTierLadder(tiers) {
  const details = [];
  const seen = { name: new Map(), rank: new Map(), points: new Map() };
  for (const t of tiers) {
    const name = t.tierName.trim().toLowerCase();
    if (seen.name.has(name))
      details.push({
        field: 'tierName',
        code: 'DUPLICATE_VALUE',
        message: `Tier name "${t.tierName}" is already used.`,
      });
    if (seen.rank.has(t.tierRank))
      details.push({ field: 'tierRank', code: 'DUPLICATE_VALUE', message: `Rank ${t.tierRank} is already used.` });
    if (seen.points.has(t.minYearlyPoints)) {
      details.push({
        field: 'minYearlyPoints',
        code: 'DUPLICATE_VALUE',
        message: `${t.minYearlyPoints} points is already the threshold of another tier.`,
      });
    }
    seen.name.set(name, t);
    seen.rank.set(t.tierRank, t);
    seen.points.set(t.minYearlyPoints, t);
  }
  const byRank = [...tiers].sort((a, b) => a.tierRank - b.tierRank);
  for (let i = 1; i < byRank.length; i += 1) {
    if (byRank[i].minYearlyPoints <= byRank[i - 1].minYearlyPoints) {
      details.push({
        field: 'minYearlyPoints',
        code: 'TIER_ORDER',
        message: `A higher rank needs a higher threshold: "${byRank[i].tierName}" (rank ${byRank[i].tierRank}) must need more than ${byRank[i - 1].minYearlyPoints} points.`,
      });
    }
  }
  if (byRank.length && byRank[0].minYearlyPoints !== 0) {
    details.push({
      field: 'minYearlyPoints',
      code: 'LOWEST_TIER_NOT_ZERO',
      message: 'The lowest tier must start at 0 points.',
    });
  }
  return details;
}

function createLoyaltyService(deps = {}) {
  const repo = deps.repo || require('./loyalty.repository');
  const withTransaction = deps.withTransaction || require('../../db/unitOfWork').withTransaction;
  const now = deps.now || (() => new Date());

  const tierDto = (t) => ({
    tierId: t.TierID,
    tierName: t.TierName,
    tierRank: t.TierRank,
    minYearlyPoints: t.MinYearlyPoints,
    discountPercent: t.DiscountPercent,
    ...(t.MemberCount !== undefined ? { memberCount: t.MemberCount } : {}),
  });
  const tierRef = (t) => (t ? { tierId: t.tierId, tierName: t.tierName, tierRank: t.tierRank } : null);

  // The unique constraints of the database answer this way when two Admins save at the same time.
  const duplicate = (details) =>
    new AppError(
      409,
      'DUPLICATE_VALUE',
      msg('Tên, hạng hoặc ngưỡng điểm đã được dùng.', 'The name, rank or threshold is already used.'),
      details,
    );

  async function listTiers() {
    return (await repo.listTiers(null, { withCounts: true })).map(tierDto);
  }

  /** Validates `candidate` against the other tiers: duplicates -> 409, wrong order -> 422 (API Contract, Table 21). */
  function assertLadder(others, candidate) {
    const details = checkTierLadder([...others, candidate]);
    const dup = details.filter((d) => d.code === 'DUPLICATE_VALUE');
    if (dup.length) throw duplicate(dup);
    if (details.length) throw validation(details);
  }

  /** POST /member-tiers (Admin). */
  async function createTier(data) {
    const tierId = await withTransaction(async (tx) => {
      const tiers = (await repo.listTiers(tx)).map(tierDto);
      assertLadder(tiers, data);
      return repo.insertTier(tx, data);
    });
    return tierDto(await repo.findTierById(null, tierId));
  }

  /** PATCH /member-tiers/{id} (Admin). A new discount applies only to later invoices (INV-09). */
  async function updateTier(tierId, patch) {
    await withTransaction(async (tx) => {
      const tiers = (await repo.listTiers(tx)).map(tierDto);
      const current = tiers.find((t) => t.tierId === tierId);
      if (!current) throw notFound('memberTier');
      const next = { ...current, ...patch };
      assertLadder(
        tiers.filter((t) => t.tierId !== tierId),
        next,
      );
      await repo.updateTier(tx, tierId, next);
    });
    return tierDto(await repo.findTierById(null, tierId));
  }

  /** DELETE /member-tiers/{id} (Admin): only a tier without members (UC 2.40, alternative flow 2). */
  async function deleteTier(tierId) {
    await withTransaction(async (tx) => {
      const tiers = (await repo.listTiers(tx)).map(tierDto);
      const current = tiers.find((t) => t.tierId === tierId);
      if (!current) throw notFound('memberTier');
      if ((await repo.countMembersInTier(tx, tierId)) > 0) {
        throw new AppError(
          409,
          'TIER_HAS_MEMBERS',
          msg('Không thể xóa hạng đang có hội viên.', 'A tier that still has members cannot be deleted.'),
        );
      }
      const rest = tiers.filter((t) => t.tierId !== tierId);
      if (!rest.length || checkTierLadder(rest).length) {
        throw new AppError(
          409,
          'BUSINESS_RULE_VIOLATION',
          msg('Phải luôn có một hạng bắt đầu từ 0 điểm.', 'There must always be a tier that starts at 0 points.'),
        );
      }
      await repo.deleteTier(tx, tierId);
    });
  }

  /** UC 2.41 for one member, inside the caller's transaction: only when PointsYear is before `year`. */
  async function ensurePointsYear(tx, member, year) {
    if (member.PointsYear >= year) return member;
    await repo.applyYearStart(tx, year, member.MemberID);
    return repo.findMemberLoyalty(tx, member.MemberID, { lock: true });
  }

  /**
   * For S3-17, before the invoice is inserted: locks the member row, applies the year-start rule if needed and
   * returns the discount of the member's current tier, which the invoice keeps as TierDiscountPercent (INV-09).
   */
  async function prepareMemberForInvoice(tx, memberId, issuedAt = now()) {
    let member = await repo.findMemberLoyalty(tx, memberId, { lock: true });
    if (!member) throw notFound('member');
    member = await ensurePointsYear(tx, member, issuedAt.getFullYear());
    return { memberId, tierId: member.TierID, tierName: member.TierName, discountPercent: member.DiscountPercent };
  }

  /**
   * For S3-17, after the invoice is inserted, in the same transaction: adds the invoice points and raises the
   * tier when a higher threshold is reached (LOY-02, LOY-04, LOY-05). Never lowers the tier during the year.
   */
  async function addInvoicePoints(tx, { memberId, totalAmount, issuedAt = now() }) {
    let member = await repo.findMemberLoyalty(tx, memberId, { lock: true });
    if (!member) throw notFound('member');
    member = await ensurePointsYear(tx, member, issuedAt.getFullYear());

    const pointsEarned = pointsForAmount(totalAmount);
    const loyaltyPoints = member.LoyaltyPoints + pointsEarned;
    if (pointsEarned > 0) await repo.addPoints(tx, memberId, pointsEarned);

    const tiers = (await repo.listTiers(tx)).map(tierDto);
    const tierBefore = tiers.find((t) => t.tierId === member.TierID);
    const reached = findTierForPoints(tiers, loyaltyPoints);
    const upgraded = !!reached && !!tierBefore && reached.tierRank > tierBefore.tierRank;
    if (upgraded) await repo.setMemberTier(tx, memberId, reached.tierId);

    return {
      memberId,
      pointsEarned,
      loyaltyPoints,
      pointsYear: issuedAt.getFullYear(),
      tierBefore: tierRef(tierBefore),
      tierAfter: tierRef(upgraded ? reached : tierBefore),
      upgraded,
    };
  }

  /**
   * GET /members/{id}/loyalty (MEM: own; REC, BM, ADM). Read-only: when the year-start rule has not run yet
   * for this member, the answer already shows what it will give (tier from last year's points, 0 points).
   */
  async function getMemberLoyalty(user, memberId) {
    if (user.role === ROLES.MEMBER && Number(user.personId) !== Number(memberId)) throw forbidden();
    const [member, rows] = await Promise.all([repo.findMemberLoyalty(null, memberId), repo.listTiers(null)]);
    if (!member) throw notFound('member');
    const tiers = rows.map(tierDto);
    const year = now().getFullYear();

    let tier = tiers.find((t) => t.tierId === member.TierID);
    let points = member.LoyaltyPoints;
    if (member.PointsYear < year) {
      const lastYearPoints = member.PointsYear === year - 1 ? member.LoyaltyPoints : 0;
      tier = findTierForPoints(tiers, lastYearPoints) || tier;
      points = 0;
    }
    const nextTier = tiers.filter((t) => t.tierRank > tier.tierRank).sort((a, b) => a.tierRank - b.tierRank)[0] || null;
    return {
      memberId: member.MemberID,
      tier: tierRef(tier),
      discountPercent: tier.discountPercent,
      loyaltyPoints: points,
      pointsYear: year,
      nextTier: tierRef(nextTier),
      pointsToNextTier: nextTier ? Math.max(0, nextTier.minYearlyPoints - points) : null,
    };
  }

  /** UC 2.41, called by the Scheduler on 1 January (and at start-up if it was missed). Safe to repeat. */
  async function closeLoyaltyYear(year = now().getFullYear()) {
    const pending = await repo.countMembersBeforeYear(null, year);
    if (pending === 0) return { year, processed: 0 };
    await withTransaction((tx) => repo.applyYearStart(tx, year, null));
    return { year, processed: pending };
  }

  return {
    listTiers,
    createTier,
    updateTier,
    deleteTier,
    prepareMemberForInvoice,
    addInvoicePoints,
    getMemberLoyalty,
    closeLoyaltyYear,
  };
}

module.exports = {
  createLoyaltyService,
  pointsForAmount,
  findTierForPoints,
  checkTierLadder,
  ...createLoyaltyService(),
};
