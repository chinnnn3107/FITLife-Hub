'use strict';
// SQL of the branch stock (table BRANCH_INVENTORY).
// Every function takes `tx`: the transaction to use, or null to use the connection pool.
const { query } = require('../../db/unitOfWork');
const { rows, camel } = require('../../shared/salesUtils');

// GET /branches/{id}/inventory: one page of the stock of a branch.
// Returns { data: [stock lines], total: number of lines of every page }.
async function list(tx, branchId, filters) {
  const belowMinimum = filters.belowMinimum || false;
  const q = filters.q || '';
  const page = filters.page || 1;
  const pageSize = filters.pageSize || 20;

  const from = `
    FROM dbo.BRANCH_INVENTORY i
    JOIN dbo.PRODUCT_VARIANT v ON v.VariantID = i.VariantID
    JOIN dbo.PRODUCT p ON p.ProductID = v.ProductID
    WHERE i.BranchID = @branchId
      AND p.ProductName LIKE @q
      AND (@belowMinimum = 0 OR i.QuantityOnHand <= i.MinimumQuantity)`;

  const sql = `
    SELECT COUNT(*) AS Total ${from};
    SELECT i.*, p.ProductName, v.Size, v.Flavour, v.Colour, v.Price, v.IsOnSale,
           CAST(CASE WHEN i.QuantityOnHand > 0 THEN 1 ELSE 0 END AS bit) AS IsInStock,
           CAST(CASE WHEN i.QuantityOnHand <= i.MinimumQuantity THEN 1 ELSE 0 END AS bit) AS IsBelowMinimum
    ${from}
    ORDER BY i.VariantID
    OFFSET @skip ROWS FETCH NEXT @pageSize ROWS ONLY`;

  const result = await query(tx, sql, {
    branchId: branchId,
    belowMinimum: belowMinimum,
    q: '%' + q + '%',
    skip: (page - 1) * pageSize,
    pageSize: pageSize,
  });
  return { data: result.recordsets[1].map(camel), total: result.recordsets[0][0].Total };
}

// The stock of one variant at one branch, or undefined when the branch does not sell it.
// lock = true keeps the row locked until the transaction ends.
async function get(tx, branchId, variantId, lock) {
  const lockHint = lock ? 'WITH (UPDLOCK, HOLDLOCK)' : '';
  const sql = `SELECT * FROM dbo.BRANCH_INVENTORY ${lockHint} WHERE BranchID = @branchId AND VariantID = @variantId`;
  const result = await query(tx, sql, { branchId: branchId, variantId: variantId });
  return rows(result)[0];
}

// Saves the stock: UPDATE when the row exists, otherwise INSERT a new row.
async function save(tx, branchId, variantId, quantityOnHand, minimumQuantity, exists) {
  let sql;
  if (exists) {
    sql = `UPDATE dbo.BRANCH_INVENTORY
           SET QuantityOnHand = @quantityOnHand, MinimumQuantity = @minimumQuantity
           WHERE BranchID = @branchId AND VariantID = @variantId`;
  } else {
    sql = `INSERT dbo.BRANCH_INVENTORY (BranchID, VariantID, QuantityOnHand, MinimumQuantity)
           VALUES (@branchId, @variantId, @quantityOnHand, @minimumQuantity)`;
  }
  await query(tx, sql, {
    branchId: branchId,
    variantId: variantId,
    quantityOnHand: quantityOnHand,
    minimumQuantity: minimumQuantity,
  });
}

// true when the employee is a Working Admin with an Active account.
async function isActiveAdmin(tx, employeeId) {
  const sql = `
    SELECT e.EmployeeID
    FROM dbo.EMPLOYEE e WITH (HOLDLOCK)
    JOIN dbo.ACCOUNT a WITH (HOLDLOCK) ON a.AccountID = e.AccountID
    WHERE e.EmployeeID = @employeeId AND e.Role = 'Admin' AND e.Status = 'Working' AND a.Status = 'Active'`;
  const result = await query(tx, sql, { employeeId: employeeId });
  return result.recordset.length > 0;
}

// true when the employee is a Working Branch Manager, with an Active account, assigned to the branch today.
async function isActiveManagerOfBranch(tx, employeeId, branchId) {
  const sql = `
    SELECT ba.BranchAssignmentID
    FROM dbo.BRANCH_ASSIGNMENT ba WITH (HOLDLOCK)
    JOIN dbo.EMPLOYEE e WITH (HOLDLOCK) ON e.EmployeeID = ba.EmployeeID
    JOIN dbo.ACCOUNT a WITH (HOLDLOCK) ON a.AccountID = e.AccountID
    WHERE ba.EmployeeID = @employeeId AND ba.BranchID = @branchId
      AND e.Role = 'BranchManager' AND e.Status = 'Working' AND a.Status = 'Active'
      AND ba.StartDate <= CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS date)
      AND (ba.EndDate IS NULL OR CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS date) < ba.EndDate)`;
  const result = await query(tx, sql, { employeeId: employeeId, branchId: branchId });
  return result.recordset.length > 0;
}

async function branchExists(tx, branchId) {
  const sql = 'SELECT BranchID FROM dbo.BRANCH WITH (HOLDLOCK) WHERE BranchID = @branchId';
  const result = await query(tx, sql, { branchId: branchId });
  return result.recordset.length > 0;
}

module.exports = { list, get, save, isActiveAdmin, isActiveManagerOfBranch, branchExists };
