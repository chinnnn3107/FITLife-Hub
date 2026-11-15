'use strict';
/**
 * Date formats of the API Contract (Table 4). The pool uses useUTC = false and the process runs in
 * Asia/Ho_Chi_Minh, so DATE / TIME / DATETIME values arrive as local JS Dates.
 *   toIsoDate -> 'yyyy-MM-dd'   toTime -> 'HH:mm'   toIsoDateTime -> 'yyyy-MM-ddTHH:mm:ss+07:00'
 */
const pad = (n) => String(n).padStart(2, '0');

function toIsoDate(d) {
  if (d == null) return null;
  const x = d instanceof Date ? d : new Date(d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}

function toTime(d) {
  if (d == null) return null;
  if (typeof d === 'string') return d.slice(0, 5);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toIsoDateTime(d) {
  if (d == null) return null;
  return `${toIsoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}+07:00`;
}

/** 'yyyy-MM-dd' for today in the server time zone. */
const today = () => toIsoDate(new Date());

module.exports = { toIsoDate, toTime, toIsoDateTime, today };
