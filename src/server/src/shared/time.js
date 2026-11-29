"use strict";
// Local time helpers. The API Contract fixes every time to Asia/Ho_Chi_Minh (UTC+7, no daylight saving).
// config/env.js sets process.env.TZ to it, and the database stores local DATETIME values.

// 7 -> "07"
function pad(number) {
  return String(number).padStart(2, "0");
}

// "YYYY-MM-DD" of a Date in local time.
function toDateString(date) {
  return (
    date.getFullYear() +
    "-" +
    pad(date.getMonth() + 1) +
    "-" +
    pad(date.getDate())
  );
}

// "HH:mm:ss" of a Date in local time (compared with the OpenTime and CloseTime of a branch).
function toTimeString(date) {
  return (
    pad(date.getHours()) +
    ":" +
    pad(date.getMinutes()) +
    ":" +
    pad(date.getSeconds())
  );
}

// ISO 8601 with the local offset, for example "2026-11-10T18:05:41+07:00" (API Contract, Section 2).
function toIsoLocal(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  const offsetMinutes = -date.getTimezoneOffset(); // +420 in Vietnam
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const hours = Math.floor(Math.abs(offsetMinutes) / 60);
  const minutes = Math.abs(offsetMinutes) % 60;
  return (
    toDateString(date) +
    "T" +
    toTimeString(date) +
    sign +
    pad(hours) +
    ":" +
    pad(minutes)
  );
}

// "HH:mm" -> "HH:mm:ss", so that two times can be compared as text.
function normalizeTime(time) {
  if (time && time.length === 5) {
    return time + ":00";
  }
  return time;
}

// true when `now` is inside [openTime, closeTime) of a branch (CHK-04). Times are "HH:mm" or "HH:mm:ss".
function isWithinOpeningHours(now, openTime, closeTime) {
  const time = toTimeString(now);
  return time >= normalizeTime(openTime) && time < normalizeTime(closeTime);
}

module.exports = {
  toDateString,
  toTimeString,
  toIsoLocal,
  normalizeTime,
  isWithinOpeningHours,
};
