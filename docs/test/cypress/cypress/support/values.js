// Expected values of the screens: the same formats as src/client/js/utils/format.js, and dates relative to the seed day.
const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
const pad = (n) => String(n).padStart(2, '0');

/** 285000 -> '285.000 ₫' */
export const money = (amount) => vnd.format(amount);

/** day(-45) -> '2026-11-05': the ISO date 45 days before today. */
export function day(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** '2026-11-05' -> '05/11/2026' */
export const dmy = (iso) => iso.split('-').reverse().join('/');
