'use strict';
const { AppError, msg } = require('./errors');

/**
 * Maps SQL Server errors to AppError. The API never sends SQL text to the client (API Contract),
 * so the original message is only logged by the error handler.
 *  2627/2601 unique violation -> 409 DUPLICATE_VALUE (services should pre-check to return a precise field)
 *  547 FK/CHECK violation     -> 409 BUSINESS_RULE_VIOLATION
 *  1205 deadlock victim       -> 503 SERVICE_UNAVAILABLE (the contract asks for one retry before this)
 *  50000-59999 THROW from src/database/triggers/03-integrity-triggers.sql -> 409 BUSINESS_RULE_VIOLATION
 * Services should check the rule first and throw a specific code (PT_SLOT_TAKEN, ...); this is the safety net.
 * The SQL Server error number is kept on the result as `dbNumber`, so a service can turn it into a precise code
 * (for example 2601 on UQ_CheckIn_Open -> ALREADY_CHECKED_IN, THROW 50071 -> BRANCH_CLOSED).
 */
function mapDbError(err) {
  const num = err && err.number;
  if (!num) return null;
  const mapped = toAppError(num);
  if (mapped) mapped.dbNumber = num;
  return mapped;
}

function toAppError(num) {
  if (num === 2627 || num === 2601) {
    return new AppError(409, 'DUPLICATE_VALUE', msg('Giá trị đã được sử dụng.', 'The value is already used.'));
  }
  if (num === 1205) {
    return new AppError(503, 'SERVICE_UNAVAILABLE', msg('Hệ thống đang bận, vui lòng thử lại.', 'The service is busy, please retry.'));
  }
  if (num === 547 || (num >= 50000 && num < 60000)) {
    return new AppError(409, 'BUSINESS_RULE_VIOLATION', msg('Thao tác vi phạm quy tắc nghiệp vụ.', 'The request breaks a business rule.'));
  }
  return null;
}

// query() already turns 1205 into an AppError(503) that keeps dbNumber, so check both.
const isDeadlock = (err) => !!err && (err.number === 1205 || err.dbNumber === 1205);

module.exports = { mapDbError, isDeadlock };
