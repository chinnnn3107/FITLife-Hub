'use strict';
// SQL of the revenue reports. Every function receives `filters` = { branchId, from, to }
// made by reporting.service.filters(). branchId null means all branches.
const { query } = require('../../db/unitOfWork');
const { rows } = require('../../shared/salesUtils');

// The invoices issued from the first moment of `from` until the end of the day `to`.
const INVOICE_DATES = 'IssuedAt >= @from AND IssuedAt < DATEADD(day, 1, CAST(@to AS date))';

// GET /branches/{id}/daily-revenue: total revenue and number of invoices of one branch.
async function daily(filters) {
  const sql = `
    SELECT ISNULL(SUM(TotalAmount), 0) AS TotalRevenue, COUNT(*) AS InvoiceCount
    FROM dbo.INVOICE
    WHERE BranchID = @branchId AND ${INVOICE_DATES}`;
  const result = await query(null, sql, filters);
  const totals = rows(result)[0];
  return {
    branchId: filters.branchId,
    date: filters.from,
    totalRevenue: totals.totalRevenue,
    invoiceCount: totals.invoiceCount,
  };
}

// The SQL that groups an invoice time into a day, a month, a quarter or a year.
const PERIOD_SQL = {
  DAY: 'CONVERT(varchar(10), IssuedAt, 23)', // 2026-11-15
  MONTH: 'CONVERT(varchar(7), IssuedAt, 23)', // 2026-11
  QUARTER: "CONCAT(YEAR(IssuedAt), '-Q', DATEPART(quarter, IssuedAt))", // 2026-Q4
  YEAR: 'CONVERT(varchar(4), YEAR(IssuedAt))', // 2026
};

// GET /reports/revenue: revenue for each period.
async function revenue(filters, options) {
  const granularity = options.granularity || 'DAY';
  const period = PERIOD_SQL[granularity];
  const sql = `
    SELECT ${period} AS Period, SUM(TotalAmount) AS TotalRevenue, COUNT(*) AS InvoiceCount
    FROM dbo.INVOICE
    WHERE (@branchId IS NULL OR BranchID = @branchId) AND ${INVOICE_DATES}
    GROUP BY ${period}
    ORDER BY Period`;
  const result = await query(null, sql, filters);
  return rows(result);
}

// GET /reports/revenue/branch-comparison: revenue of every branch and its share of the total (0 to 1).
async function comparison(filters) {
  const sql = `
    SELECT b.BranchID, b.BranchName,
           ISNULL(SUM(i.TotalAmount), 0) AS TotalRevenue,
           COUNT(i.InvoiceID) AS InvoiceCount,
           COALESCE(CAST(SUM(i.TotalAmount) AS decimal(30, 6)) / NULLIF(SUM(SUM(i.TotalAmount)) OVER (), 0), 0) AS Share
    FROM dbo.BRANCH b
    LEFT JOIN dbo.INVOICE i
      ON i.BranchID = b.BranchID
      AND i.IssuedAt >= @from AND i.IssuedAt < DATEADD(day, 1, CAST(@to AS date))
    GROUP BY b.BranchID, b.BranchName
    ORDER BY TotalRevenue DESC`;
  const result = await query(null, sql, filters);
  return rows(result);
}

// GET /reports/best-sellers: the products and packages with the highest revenue.
// itemType: null (both), 'PRODUCT' or 'PACKAGE'.
//
// The revenue of an item is its part of what the customer really paid (after the discounts):
//   part = invoice total x (line amount / invoice subtotal), rounded down.
// The VND lost by rounding down is added to the first line of the invoice,
// so the parts of an invoice always add up to exactly its total.
async function bestSellers(filters, options, itemType) {
  const sql = `
    WITH lines AS (
      -- every product line of the invoices
      SELECT i.InvoiceID, i.TotalAmount, 'PRODUCT' AS ItemType, v.VariantID AS ItemID, p.ProductName AS ItemName,
             l.Quantity, CAST(l.Quantity AS bigint) * l.UnitPrice AS GrossAmount, 0 AS Ord
      FROM dbo.INVOICE i
      JOIN dbo.INVOICE_PRODUCT_LINE l ON l.InvoiceID = i.InvoiceID
      JOIN dbo.PRODUCT_VARIANT v ON v.VariantID = l.VariantID
      JOIN dbo.PRODUCT p ON p.ProductID = v.ProductID
      WHERE (@branchId IS NULL OR i.BranchID = @branchId) AND i.IssuedAt >= @from AND i.IssuedAt < DATEADD(day, 1, CAST(@to AS date))
      UNION ALL
      -- every purchased package of the invoices
      SELECT i.InvoiceID, i.TotalAmount, 'PACKAGE', p.PackageID, p.PackageName,
             1, pp.PricePaid, pp.PurchasedPackageID
      FROM dbo.INVOICE i
      JOIN dbo.PURCHASED_PACKAGE pp ON pp.InvoiceID = i.InvoiceID
      JOIN dbo.PACKAGE p ON p.PackageID = pp.PackageID
      WHERE (@branchId IS NULL OR i.BranchID = @branchId) AND i.IssuedAt >= @from AND i.IssuedAt < DATEADD(day, 1, CAST(@to AS date))
    ),
    base AS (
      -- subtotal of the invoice, and the number of the line inside its invoice
      SELECT *,
             SUM(GrossAmount) OVER (PARTITION BY InvoiceID) AS Subtotal,
             ROW_NUMBER() OVER (PARTITION BY InvoiceID ORDER BY ItemType, ItemID, Ord) AS rn
      FROM lines
    ),
    allocated AS (
      -- the part of the invoice total for this line, rounded down
      SELECT *, CAST(FLOOR(CAST(TotalAmount AS decimal(30, 6)) * GrossAmount / NULLIF(Subtotal, 0)) AS bigint) AS Part
      FROM base
    ),
    final AS (
      -- the first line also gets the VND lost by rounding
      SELECT *, Part + CASE WHEN rn = 1 THEN TotalAmount - SUM(Part) OVER (PARTITION BY InvoiceID) ELSE 0 END AS NetRevenue
      FROM allocated
    )
    SELECT TOP (@limit) ItemType, ItemID, ItemName, SUM(Quantity) AS Quantity, SUM(NetRevenue) AS Revenue
    FROM final
    WHERE (@itemType IS NULL OR ItemType = @itemType)
    GROUP BY ItemType, ItemID, ItemName
    ORDER BY Revenue DESC, ItemType, ItemID`;

  const result = await query(null, sql, {
    branchId: filters.branchId,
    from: filters.from,
    to: filters.to,
    limit: options.limit || 10,
    itemType: itemType || null,
  });
  return rows(result);
}

// GET /reports/top-packages: the best-selling packages, with package field names.
async function topPackages(filters, options) {
  const items = await bestSellers(filters, options, 'PACKAGE');
  return items.map(function (item) {
    return {
      packageId: item.itemId,
      packageName: item.itemName,
      quantity: item.quantity,
      revenue: item.revenue,
    };
  });
}

module.exports = { daily, revenue, comparison, bestSellers, topPackages };
