"use strict";
// Invoice totals (INV-08): total = subtotal - tier discount - extra discount. No VAT.
// The calculation uses BigInt (whole numbers of any size), so big VND amounts are never rounded wrongly.
const { fail } = require("../../shared/salesUtils");

const LARGEST_INVOICE_TOTAL = 1000000000000n; // 1,000 billion VND
const VND_PER_POINT = 100000n; // LOY-02: 1 point for every full 100,000 VND

// Checks that an amount is a whole, positive number of VND and turns it into a BigInt.
function toBigVnd(value) {
  if (!Number.isSafeInteger(value) || value < 0)
    fail(
      422,
      "VALIDATION_ERROR",
      "Số tiền không hợp lệ.",
      "Invalid VND amount.",
    );
  return BigInt(value);
}

// percent % of amount, rounded to the nearest VND (0.5 goes up).
function percentOf(amount, percent) {
  return (amount * BigInt(percent) + 50n) / 100n;
}

// lines: [{ unitPrice, quantity }]
// tierDiscountPercent: discount of the member's tier, 0 to 100
// discountAmount: extra discount given by the Receptionist
// isMember: walk-in customers get no tier discount and no points
function calculate(lines, tierDiscountPercent, discountAmount, isMember) {
  if (tierDiscountPercent === undefined) tierDiscountPercent = 0;
  if (discountAmount === undefined) discountAmount = 0;
  if (isMember === undefined) isMember = false;

  if (
    !Number.isInteger(tierDiscountPercent) ||
    tierDiscountPercent < 0 ||
    tierDiscountPercent > 100
  ) {
    throw new Error("Invalid tier percent");
  }

  // 1. Subtotal: price x quantity of every line.
  let subtotal = 0n;
  for (const line of lines) {
    if (!Number.isSafeInteger(line.quantity) || line.quantity <= 0) {
      fail(
        422,
        "VALIDATION_ERROR",
        "Số lượng không hợp lệ.",
        "Invalid quantity.",
      );
    }
    subtotal = subtotal + toBigVnd(line.unitPrice) * BigInt(line.quantity);
  }

  // 2. Tier discount, only for members.
  let appliedPercent = 0;
  if (isMember) appliedPercent = tierDiscountPercent;
  const tierDiscountAmount = percentOf(subtotal, appliedPercent);

  // 3. Total amount to pay.
  const totalAmount = subtotal - tierDiscountAmount - toBigVnd(discountAmount);
  if (totalAmount < 0n) {
    fail(
      422,
      "DISCOUNT_EXCEEDS_SUBTOTAL",
      "Giảm giá vượt quá số tiền phải trả.",
      "Discount exceeds the amount due.",
    );
  }
  if (totalAmount > LARGEST_INVOICE_TOTAL) {
    fail(
      422,
      "VALIDATION_ERROR",
      "Giá trị hóa đơn quá lớn.",
      "Invoice exceeds the supported VND limit.",
    );
  }

  // 4. Loyalty points, only for members (BigInt division drops the decimals).
  let pointsToEarn = 0;
  if (isMember) pointsToEarn = Number(totalAmount / VND_PER_POINT);

  return {
    subtotal: Number(subtotal),
    tierDiscountPercent: appliedPercent,
    tierDiscountAmount: Number(tierDiscountAmount),
    discountAmount: discountAmount,
    totalAmount: Number(totalAmount),
    pointsToEarn: pointsToEarn,
  };
}

module.exports = { calculate };
