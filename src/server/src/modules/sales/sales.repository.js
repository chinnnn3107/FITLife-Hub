"use strict";
// SQL of the counter checkout and the invoices (UC 2.31, UC 2.32).
// Every function takes `tx`: the transaction to use, or null to use the connection pool.
const { query } = require("../../db/unitOfWork");
const { camel, rows } = require("../../shared/salesUtils");
const { Gender, PaymentMethod } = require("../../shared/enums");

// Reads in one go everything the checkout needs to check and price the cart:
// the packages, the variants with the stock of the branch, and the member tiers.
// HOLDLOCK keeps the rows unchanged until the transaction ends (nobody can change a price in the middle).
async function cart(tx, branchId, body) {
  const packageIds = [];
  const variantIds = [];
  for (const line of body.lines) {
    if (line.type === "PACKAGE") packageIds.push(line.packageId);
    else variantIds.push(line.variantId);
  }

  const sql = `
    SELECT * FROM dbo.PACKAGE WITH (HOLDLOCK)
    WHERE PackageID IN (SELECT CAST(value AS int) FROM OPENJSON(@packageIds));

    SELECT v.*, i.QuantityOnHand
    FROM dbo.PRODUCT_VARIANT v WITH (HOLDLOCK)
    LEFT JOIN dbo.BRANCH_INVENTORY i ON i.VariantID = v.VariantID AND i.BranchID = @branchId
    WHERE v.VariantID IN (SELECT CAST(value AS int) FROM OPENJSON(@variantIds));

    SELECT * FROM dbo.MEMBER_TIER WITH (HOLDLOCK) ORDER BY MinYearlyPoints;`;

  const result = await query(tx, sql, {
    packageIds: JSON.stringify(packageIds),
    variantIds: JSON.stringify(variantIds),
    branchId: branchId,
  });

  return {
    packages: result.recordsets[0].map(camel),
    variants: result.recordsets[1].map(camel),
    tiers: result.recordsets[2].map(camel),
  };
}

// A member with their tier and account status, or undefined.
// lock = true keeps the member row locked until the transaction ends (the points are changed by the invoice).
async function member(tx, memberId, lock) {
  const lockHint = lock ? "WITH (UPDLOCK, HOLDLOCK)" : "";
  const sql = `
    SELECT m.*, t.TierName, t.TierRank, a.Status AS AccountStatus
    FROM dbo.MEMBER m ${lockHint}
    JOIN dbo.MEMBER_TIER t ON t.TierID = m.TierID
    JOIN dbo.ACCOUNT a ON a.AccountID = m.AccountID
    WHERE m.MemberID = @memberId`;
  const result = await query(tx, sql, { memberId: memberId });
  return rows(result)[0];
}

// true when the user is a Working Receptionist, with an Active account, assigned to their branch today (INV-05).
async function assignment(tx, user) {
  const sql = `
    SELECT ba.BranchID
    FROM dbo.BRANCH_ASSIGNMENT ba WITH (HOLDLOCK)
    JOIN dbo.EMPLOYEE e WITH (HOLDLOCK) ON e.EmployeeID = ba.EmployeeID
    JOIN dbo.ACCOUNT a WITH (HOLDLOCK) ON a.AccountID = e.AccountID
    WHERE ba.EmployeeID = @employeeId AND ba.BranchID = @branchId
      AND e.Role = 'Receptionist' AND e.Status = 'Working' AND a.Status = 'Active'
      AND ba.StartDate <= CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS date)
      AND (ba.EndDate IS NULL OR CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS date) < ba.EndDate)`;
  const result = await query(tx, sql, {
    employeeId: user.personId,
    branchId: user.branchId,
  });
  return result.recordset.length > 0;
}

// Creates the account and the member profile of a new customer (stored procedure sp_CreateMember).
// Returns { memberId, accountId }.
async function createMember(tx, data, passwordHash) {
  const sql = `
    DECLARE @newMemberId int;
    EXEC dbo.sp_CreateMember
      @Email = @email, @PasswordHash = @passwordHash, @FullName = @fullName, @PhoneNumber = @phoneNumber,
      @NationalID = @nationalId, @Gender = @gender, @DateOfBirth = @dateOfBirth, @MemberID = @newMemberId OUTPUT;
    SELECT MemberID, AccountID FROM dbo.MEMBER WHERE MemberID = @newMemberId;`;
  const result = await query(tx, sql, {
    email: data.email,
    passwordHash: passwordHash,
    fullName: data.fullName,
    phoneNumber: data.phoneNumber,
    nationalId: data.nationalId,
    gender: Gender.toDb(data.gender),
    dateOfBirth: data.dateOfBirth,
  });
  return rows(result)[0];
}

// Creates the invoice with the stored procedure sp_CreateInvoice: invoice, product lines, stock decrease,
// purchased packages, loyalty points and tier (INV-10). Returns the new invoice id.
async function createInvoice(tx, user, body) {
  const productLines = body.lines.filter((line) => line.type === "PRODUCT");
  const packageLines = body.lines.filter((line) => line.type === "PACKAGE");

  const sql = `
    DECLARE @newInvoiceId int;
    EXEC dbo.sp_CreateInvoice
      @BranchID = @branchId, @EmployeeID = @employeeId, @MemberID = @memberId,
      @PaymentMethod = @paymentMethod, @DiscountAmount = @discountAmount,
      @Products = @products, @Packages = @packages,
      @InvoiceID = @newInvoiceId OUTPUT;
    SELECT @newInvoiceId AS InvoiceID;`;
  const result = await query(tx, sql, {
    branchId: user.branchId,
    employeeId: user.personId,
    memberId: body.memberId ?? null,
    paymentMethod: PaymentMethod.toDb(body.paymentMethod),
    discountAmount: body.discountAmount,
    products: JSON.stringify(productLines),
    packages: JSON.stringify(packageLines),
  });
  return rows(result)[0].invoiceId;
}

// One invoice with its totals, product lines and purchased packages, or null.
async function detail(tx, invoiceId) {
  const sql = `
    SELECT InvoiceID, BranchID, EmployeeID, MemberID, IssuedAt, PaymentMethod,
           PackageSubtotal, ProductSubtotal, Subtotal, TierDiscountPercent, TierDiscountAmount, DiscountAmount,
           TotalAmount, ComputedTotal, LineCount, PointsEarned
    FROM dbo.vw_Invoice_Totals WHERE InvoiceID = @invoiceId;
    SELECT * FROM dbo.vw_InvoiceProductLine WHERE InvoiceID = @invoiceId;
    SELECT * FROM dbo.vw_PurchasedPackage WHERE InvoiceID = @invoiceId;`;
  const result = await query(tx, sql, { invoiceId: invoiceId });
  if (result.recordsets[0].length === 0) {
    return null;
  }
  return {
    invoice: camel(result.recordsets[0][0]),
    productLines: result.recordsets[1].map(camel),
    purchasedPackages: result.recordsets[2].map(camel),
  };
}

// GET /invoices: one page of invoices, newest first.
// filters: { branchId?, memberId?, from, to, page, pageSize }
async function list(tx, filters) {
  const page = filters.page || 1;
  const pageSize = filters.pageSize || 20;

  const where = `
    (@branchId IS NULL OR i.BranchID = @branchId)
    AND (@memberId IS NULL OR i.MemberID = @memberId)
    AND i.IssuedAt >= @from
    AND i.IssuedAt < DATEADD(day, 1, CAST(@to AS date))`;

  const sql = `
    SELECT COUNT(*) AS Total FROM dbo.INVOICE i WHERE ${where};
    SELECT i.InvoiceID, i.BranchID, i.EmployeeID, i.MemberID, i.IssuedAt, i.TierDiscountPercent,
           i.DiscountAmount, i.TotalAmount, i.PaymentMethod,
           m.FullName AS MemberName, e.FullName AS CreatedBy, b.BranchName
    FROM dbo.INVOICE i
    LEFT JOIN dbo.MEMBER m ON m.MemberID = i.MemberID
    JOIN dbo.EMPLOYEE e ON e.EmployeeID = i.EmployeeID
    JOIN dbo.BRANCH b ON b.BranchID = i.BranchID
    WHERE ${where}
    ORDER BY i.IssuedAt DESC, i.InvoiceID DESC
    OFFSET @skip ROWS FETCH NEXT @pageSize ROWS ONLY`;

  const result = await query(tx, sql, {
    branchId: filters.branchId ?? null,
    memberId: filters.memberId ?? null,
    from: filters.from,
    to: filters.to,
    skip: (page - 1) * pageSize,
    pageSize: pageSize,
  });
  return {
    data: result.recordsets[1].map(camel),
    total: result.recordsets[0][0].Total,
  };
}

module.exports = {
  cart,
  member,
  assignment,
  createMember,
  createInvoice,
  detail,
  list,
};
