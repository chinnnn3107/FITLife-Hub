'use strict';
const { AppError } = require('./errors');
const fail = (status, code, vi, en = vi) => { throw new AppError(status, code, { vi, en }); };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
// SQL BIGINT may be returned as a string. Never coerce identifiers such as NationalID.
const integerValues = new Set(['Price','UnitPrice','PricePaid','TotalAmount','TotalRevenue','Revenue','Subtotal',
  'TierDiscountAmount','DiscountAmount','VatAmount','AmountBeforeVat','ComputedTotal','PackageSubtotal',
  'ProductSubtotal','LineAmount','InvoiceCount','PointsFromInvoices','Difference']);
function camel(row) {
  if (!row) return row;
  return Object.fromEntries(Object.entries(row).map(([k, v]) => {
    if (v !== null && integerValues.has(k) && (typeof v === 'string' || typeof v === 'bigint')) {
      v = Number(v);
      if (!Number.isSafeInteger(v)) fail(500, 'INTERNAL_ERROR', 'Giá trị tiền vượt giới hạn hệ thống.', 'Database amount exceeds safe integer precision.');
    }
    return [(k[0].toLowerCase() + k.slice(1)).replace(/ID$/, 'Id'), v];
  }));
}
const rows = (result) => result.recordset.map(camel);
function scope(user, branchId) {
  if (user.role !== 'ADMIN' && Number(branchId) !== user.branchId) fail(403, 'FORBIDDEN', 'Bạn không có quyền xem chi nhánh này.', 'This branch is outside your assignment.');
  return Number(branchId);
}
module.exports = { fail, today, camel, rows, scope };
