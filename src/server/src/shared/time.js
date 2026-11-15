'use strict';
/**
 * Local time helpers. The API Contract fixes every time to Asia/Ho_Chi_Minh (UTC+7, no daylight saving),
 * config/env.js sets process.env.TZ to it, and the database stores local DATETIME values (pool: useUTC false).
 */

const pad = (n, size = 2) => String(n).padStart(size, '0');

/** 'YYYY-MM-DD' of a Date in local time. */
const toDateString = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** 'HH:mm:ss' of a Date in local time (compared with branch OpenTime / CloseTime). */
const toTimeString = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

/** ISO 8601 with the local offset, e.g. 2026-11-10T18:05:41+07:00 (API Contract, Section 2). */
function toIsoLocal(d) {
  if (!d) return null;
  const date = d instanceof Date ? d : new Date(d);
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  return `${toDateString(date)}T${toTimeString(date)}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** 'HH:mm' or 'HH:mm:ss' -> 'HH:mm:ss', so times compare correctly as strings. */
const normalizeTime = (t) => (t && t.length === 5 ? `${t}:00` : t);

/** True when `now` is inside [openTime, closeTime) of a branch (CHK-04). Times are 'HH:mm' or 'HH:mm:ss'. */
function isWithinOpeningHours(now, openTime, closeTime) {
  const t = toTimeString(now);
  return t >= normalizeTime(openTime) && t < normalizeTime(closeTime);
}

module.exports = { toDateString, toTimeString, toIsoLocal, normalizeTime, isWithinOpeningHours };
