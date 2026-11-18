"use strict";
// Date formats of the API Contract (Table 4). The database driver returns DATE, TIME and DATETIME values
// as local JavaScript Dates (the server runs in Asia/Ho_Chi_Minh).
//   toIsoDate     -> "yyyy-MM-dd"
//   toTime        -> "HH:mm"
//   toIsoDateTime -> "yyyy-MM-ddTHH:mm:ss+07:00"

function pad(number) {
  return String(number).padStart(2, "0");
}

function toIsoDate(value) {
  if (value === null || value === undefined) return null;

  const date = value instanceof Date ? value : new Date(value);
  return (
    date.getFullYear() +
    "-" +
    pad(date.getMonth() + 1) +
    "-" +
    pad(date.getDate())
  );
}

function toTime(value) {
  if (value === null || value === undefined) return null;

  if (typeof value === "string") return value.slice(0, 5); // "18:00:00" -> "18:00"

  return pad(value.getHours()) + ":" + pad(value.getMinutes());
}

function toIsoDateTime(value) {
  if (value === null || value === undefined) return null;
  return (
    toIsoDate(value) +
    "T" +
    pad(value.getHours()) +
    ":" +
    pad(value.getMinutes()) +
    ":" +
    pad(value.getSeconds()) +
    "+07:00"
  );
}

// Today in the server time zone, "yyyy-MM-dd".
function today() {
  return toIsoDate(new Date());
}

module.exports = { toIsoDate, toTime, toIsoDateTime, today };
