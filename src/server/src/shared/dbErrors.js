'use strict';
const { AppError } = require('./errors');

/**
 * Maps SQL Server errors to AppError. Custom THROW numbers 50010-50014 come from the triggers in
 * database/02_integrity_rules.sql; their message text is already written for users.
 * 2627/2601 = unique violation, 547 = FK/CHECK violation, 1205 = deadlock victim.
 */
function mapDbError(err) {
  const num = err && err.number;
  if (!num) return null;
  if (num === 2627 || num === 2601) return new AppError(409, 'DUPLICATE', 'Dữ liệu đã tồn tại');
  if (num === 547) return new AppError(409, 'CONSTRAINT_VIOLATION', 'Dữ liệu vi phạm ràng buộc');
  if (num === 1205) return new AppError(503, 'DEADLOCK', 'Hệ thống đang bận, vui lòng thử lại');
  if (num >= 50000 && num < 60000) return new AppError(409, `DB_RULE_${num}`, err.message);
  return null;
}

module.exports = { mapDbError };
