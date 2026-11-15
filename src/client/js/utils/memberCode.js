/**
 * Member code shown on the member card and encoded in the member's QR code.
 * The QR code is generated from MemberID when it is shown and is never stored (UC 2.20, CHK-02):
 *   memberId 128  <->  "FL-00128"
 *
 *   import { formatMemberCode, parseScan } from '../../utils/memberCode.js';
 *   formatMemberCode(128)        // 'FL-00128'
 *   parseScan('FL-00128')        // { memberId: 128 }
 *   parseScan('0901 234 567')    // { phone: '0901234567' }
 *   parseScan('abc')             // null
 */
const PREFIX = 'FL-';

export function formatMemberCode(memberId) {
  return `${PREFIX}${String(memberId).padStart(5, '0')}`;
}

/**
 * Reads what the QR scanner (it types like a keyboard) or the Receptionist entered:
 * a member code (FL-00128, fl00128) or a phone number (9-15 digits, spaces and dots ignored).
 */
export function parseScan(text) {
  const value = String(text || '').trim();
  const code = /^FL-?0*(\d{1,9})$/i.exec(value);
  if (code) return { memberId: Number(code[1]) };
  const digits = value.replace(/[\s.-]/g, '');
  if (/^\+?\d{9,15}$/.test(digits)) return { phone: digits.replace(/^\+84/, '0') };
  return null;
}
