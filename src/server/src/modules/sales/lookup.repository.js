'use strict';
// SQL of the member search at the desk (GET /members).
const { query } = require('../../db/unitOfWork');
const { camel } = require('../../shared/salesUtils');

// filters: { memberId?, phone?, q?, page, pageSize }
// Returns { data: [members], total: number of members of every page }.
async function members(filters, { deskProfile = false } = {}) {
  const where = `
    (@memberId IS NULL OR m.MemberID = @memberId)
    AND (@phone IS NULL OR m.PhoneNumber = @phone)
    AND m.FullName LIKE @q`;

  const sql = `
    SELECT COUNT(*) AS Total FROM dbo.MEMBER m WHERE ${where};
    SELECT m.MemberID, m.AccountID, m.FullName, m.PhoneNumber, m.TierID, t.TierName, t.TierRank, t.DiscountPercent,
           a.Status AS AccountStatus${deskProfile ? `, a.Email,
           (SELECT COUNT(*) FROM dbo.vw_PurchasedPackage_Today p
            WHERE p.MemberID = m.MemberID AND p.State = 'Valid') AS ValidPackages` : ''}
    FROM dbo.MEMBER m
    JOIN dbo.MEMBER_TIER t ON t.TierID = m.TierID
    JOIN dbo.ACCOUNT a ON a.AccountID = m.AccountID
    WHERE ${where}
    ORDER BY m.MemberID
    OFFSET @skip ROWS FETCH NEXT @pageSize ROWS ONLY`;

  const result = await query(null, sql, {
    memberId: filters.memberId ?? null,
    phone: filters.phone ?? null,
    q: '%' + (filters.q || '') + '%',
    skip: (filters.page - 1) * filters.pageSize,
    pageSize: filters.pageSize,
  });

  // The tier is returned as one object (API Contract v1.2, Table 7). discountPercent is used by the POS screen.
  const data = [];
  for (const row of result.recordsets[1].map(camel)) {
    data.push({
      memberId: row.memberId,
      // The Admin locks or unlocks the member with PATCH /accounts/{accountId}/status (UC 2.5, alt. flow 4).
      accountId: row.accountId,
      fullName: row.fullName,
      phoneNumber: row.phoneNumber,
      accountStatus: row.accountStatus,
      ...(deskProfile ? { email: row.email, validPackages: row.validPackages } : {}),
      tier: {
        tierId: row.tierId,
        tierName: row.tierName,
        tierRank: row.tierRank,
        discountPercent: row.discountPercent,
      },
    });
  }
  return { data: data, total: result.recordsets[0][0].Total };
}

module.exports = { members };
