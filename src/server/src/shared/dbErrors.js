"use strict";
const { AppError, msg } = require("./errors");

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
  const business = {
    50150: [404, "NOT_FOUND", "Không tìm thấy gói đã mua.", "Purchased package not found."],
    50151: [409, "NOT_A_SPA_PACKAGE", "Đây không phải gói Spa.", "This is not a Spa package."],
    50152: [409, "MEMBER_ACCOUNT_DISABLED", "Tài khoản hội viên đã bị khóa.", "The member account is disabled."],
    50153: [409, "PACKAGE_NOT_VALID", "Gói không có hiệu lực hôm nay.", "The package is not valid today."],
    50154: [409, "NO_SESSIONS_LEFT", "Gói đã hết lượt Spa.", "No Spa sessions remain."],
    50064: [
      409,
      "INSUFFICIENT_STOCK",
      "Không đủ hàng tại chi nhánh.",
      "Insufficient branch stock.",
    ],
    50063: [
      409,
      "ITEM_NOT_FOR_SALE",
      "Sản phẩm hoặc giá đã thay đổi.",
      "The variant or its price changed.",
    ],
    50102: [
      409,
      "ITEM_NOT_FOR_SALE",
      "Mặt hàng không được bán.",
      "The item is not on sale.",
    ],
    50101: [
      422,
      "MEMBER_REQUIRED",
      "Gói tập cần hội viên.",
      "A package requires a member.",
    ],
    50103: [
      422,
      "DISCOUNT_EXCEEDS_SUBTOTAL",
      "Giảm giá không hợp lệ.",
      "Invalid invoice discount.",
    ],
    50061: [
      403,
      "FORBIDDEN",
      "Phân công lễ tân không hợp lệ.",
      "The receptionist assignment is not valid.",
    ],
    50080: [
      409,
      "BUSINESS_RULE_VIOLATION",
      "Không thể đổi cấu trúc gói đã bán.",
      "A sold package cannot change its structure.",
    ],
  };

  if (business[num]) {
    const [status, code, vi, en] = business[num];
    return new AppError(status, code, msg(vi, en));
  }

  if (num === 2627 || num === 2601)
    return new AppError(
      409,
      "DUPLICATE_VALUE",
      msg("Giá trị đã được sử dụng.", "The value is already used."),
    );

  if (num === 1205)
    return new AppError(
      503,
      "SERVICE_UNAVAILABLE",
      msg(
        "Hệ thống đang bận, vui lòng thử lại.",
        "The service is busy, please retry.",
      ),
    );

  if (num === 547 || (num >= 50000 && num < 60000))
    return new AppError(
      409,
      "BUSINESS_RULE_VIOLATION",
      msg(
        "Thao tác vi phạm quy tắc nghiệp vụ.",
        "The request breaks a business rule.",
      ),
    );
  return null;
}

// query() already turns 1205 into an AppError(503) that keeps dbNumber, so check both.
const isDeadlock = (err) =>
  !!err && (err.number === 1205 || err.dbNumber === 1205);

module.exports = { mapDbError, isDeadlock };
