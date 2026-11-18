"use strict";
// Small helpers used by the retail modules (catalog, sales, inventory, reporting).
const { AppError } = require("./errors");
const enums = require("./enums");

// Throws an error that the error handler sends to the client.
// status: HTTP status, code: error code of the API Contract, vi / en: message in each language.
function fail(status, code, vi, en) {
  if (en === undefined) en = vi;
  throw new AppError(status, code, { vi: vi, en: en });
}

// Today's date in Vietnam, as text "yyyy-MM-dd".
function today() {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

// SQL Server can return big money numbers (BIGINT) as text. These columns are turned back into numbers.
// Identifiers such as NationalID are NOT in this list: they must stay text.
const MONEY_COLUMNS = [
  "Price",
  "UnitPrice",
  "PricePaid",
  "TotalAmount",
  "TotalRevenue",
  "Revenue",
  "Subtotal",
  "TierDiscountAmount",
  "DiscountAmount",
  "ComputedTotal",
  "PackageSubtotal",
  "ProductSubtotal",
  "LineAmount",
  "InvoiceCount",
  "PointsFromInvoices",
  "Difference",
];

// Enumeration columns: the database value (for example 'VNPay') is changed to the API value ('VNPAY').
// API Contract v1.2, Table 7.
const ENUM_COLUMNS = {
  ProductType: enums.ProductType,
  PackageType: enums.PackageType,
  PaymentMethod: enums.PaymentMethod,
  AccountStatus: enums.AccountStatus,
  Gender: enums.Gender,
};

// Changes a column name to the API field name: "ProductID" -> "productId", "IsOnSale" -> "isOnSale".
function toFieldName(columnName) {
  let name = columnName[0].toLowerCase() + columnName.slice(1);
  if (name.endsWith("ID")) name = name.slice(0, -2) + "Id";
  return name;
}

// Changes one database row into one API object.
function camel(row) {
  if (!row) return row;

  const result = {};
  for (const column of Object.keys(row)) {
    let value = row[column];

    const isText = typeof value === "string" || typeof value === "bigint";
    if (value !== null && MONEY_COLUMNS.includes(column) && isText) {
      value = Number(value);
      if (!Number.isSafeInteger(value)) {
        fail(
          500,
          "INTERNAL_ERROR",
          "Giá trị tiền vượt giới hạn hệ thống.",
          "Database amount exceeds safe integer precision.",
        );
      }
    }

    if (value !== null && ENUM_COLUMNS[column]) {
      const apiValue = ENUM_COLUMNS[column].toApi(value);
      if (apiValue) value = apiValue;
    }

    result[toFieldName(column)] = value;
  }
  return result;
}

// Changes every row of a query result.
function rows(queryResult) {
  return queryResult.recordset.map(camel);
}

// Branch scope (API Contract v1.2, Section 3.2): a Receptionist or Branch Manager may only use
// the branch of their token. The Admin may use every branch. Returns the branch id as a number.
function scope(user, branchId) {
  if (user.role !== "ADMIN" && Number(branchId) !== user.branchId) {
    fail(
      403,
      "BRANCH_SCOPE_VIOLATION",
      "Dữ liệu thuộc chi nhánh khác.",
      "The data belongs to another branch.",
    );
  }
  return Number(branchId);
}

// Builds the "meta" part of a paged list (API Contract v1.2, Section 2.6).
function pageMeta(page, pageSize, totalItems) {
  return {
    page: page,
    pageSize: pageSize,
    totalItems: totalItems,
    totalPages: Math.ceil(totalItems / pageSize),
  };
}

module.exports = { fail, today, camel, rows, scope, pageMeta };
