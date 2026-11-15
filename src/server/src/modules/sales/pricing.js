'use strict';
const { fail } = require('../../shared/salesUtils');
// VND arithmetic uses BigInt throughout intermediate multiplication and rounding.
const money = (value) => {
  if (!Number.isSafeInteger(value) || value < 0) fail(422,'VALIDATION_ERROR','Số tiền không hợp lệ.','Invalid VND amount.');
  return BigInt(value);
};
const roundedPercent = (amount, percent) => (amount * BigInt(percent) + 50n) / 100n;
function calculate(lines, tierDiscountPercent = 0, discountAmount = 0, isMember = false) {
  if (!Number.isInteger(tierDiscountPercent) || tierDiscountPercent < 0 || tierDiscountPercent > 100) throw new Error('Invalid tier percent');
  const subtotal = lines.reduce((sum,line) => {
    if (!Number.isSafeInteger(line.quantity) || line.quantity <= 0) fail(422,'VALIDATION_ERROR','Số lượng không hợp lệ.','Invalid quantity.');
    return sum + money(line.unitPrice) * BigInt(line.quantity);
  },0n);
  const tierDiscountAmount = roundedPercent(subtotal, isMember ? tierDiscountPercent : 0);
  const amountBeforeVat = subtotal - tierDiscountAmount - money(discountAmount);
  if (amountBeforeVat < 0n) fail(422,'DISCOUNT_EXCEEDS_SUBTOTAL','Giảm giá vượt quá số tiền phải trả.','Discount exceeds the amount due.');
  const vatAmount = roundedPercent(amountBeforeVat,8);
  const totalAmount = amountBeforeVat + vatAmount;
  if (totalAmount > 1000000000000n) fail(422,'VALIDATION_ERROR','Giá trị hóa đơn quá lớn.','Invoice exceeds the supported VND limit.');
  return { subtotal:Number(subtotal), tierDiscountPercent:isMember?tierDiscountPercent:0,
    tierDiscountAmount:Number(tierDiscountAmount), discountAmount, amountBeforeVat:Number(amountBeforeVat),
    vatPercent:8,vatAmount:Number(vatAmount),totalAmount:Number(totalAmount),pointsToEarn:isMember?Number(totalAmount/100000n):0 };
}
module.exports = { calculate };
