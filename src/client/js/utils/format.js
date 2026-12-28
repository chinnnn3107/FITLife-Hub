/**
 * Display formatting. Always format at render time; keep raw values
 * (numbers, ISO strings) in state and when sending to the API.
 */

const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('vi-VN');

/** 1250000 -> "1.250.000 ₫" */
export function formatCurrency(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '—';
  return vnd.format(Number(amount));
}

/** 12500 -> "12.500" */
export function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return num.format(Number(value));
}

/** Bytes -> "820 KB" or "1,4 MB" */
export function formatFileSize(bytes) {
  if (bytes < 1024 * 1024) return `${formatNumber(Math.max(1, Math.round(bytes / 1024)))} KB`;
  return `${formatNumber(Math.round((bytes / 1024 / 1024) * 10) / 10)} MB`;
}

function toDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

const pad = (n) => String(n).padStart(2, '0');

/** ISO -> "08/11/2026" */
export function formatDate(value) {
  const d = toDate(value);
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : '—';
}

/** ISO -> "19:00" */
export function formatTime(value) {
  const d = toDate(value);
  return d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '—';
}

/** ISO -> "08/11/2026 19:00" */
export function formatDateTime(value) {
  const d = toDate(value);
  return d ? `${formatDate(d)} ${formatTime(d)}` : '—';
}

/** Date -> "2026-11-12" in local time (the API date format, API Contract Table 4). */
export function toIsoDate(value = new Date()) {
  const d = toDate(value);
  return d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : null;
}

/** New Date moved by n days (n may be negative). */
export function addDays(value, n) {
  const d = new Date(toDate(value) || Date.now());
  d.setDate(d.getDate() + n);
  return d;
}
