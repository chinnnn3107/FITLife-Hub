'use strict';
// The member profile (UC 2.5, API Contract v1.2 Section 4.3).
//  - A Member sees their own profile and changes only the phone number and the email.
//    The full name, national ID, gender and date of birth are corrected by staff (403 FORBIDDEN for a Member).
//  - The phone number and national ID may not belong to another member, the email not to another account
//    (ACC-01, ACC-05): 409 DUPLICATE_VALUE with the fields. The email is stored in the member's ACCOUNT.
//  - The tier is read-only here (UC 2.40, 2.41), and so is the account status (the Admin locks an account in UC 2.5/2.25).
const memberRepository = require('./member.repository');
const unitOfWork = require('../../db/unitOfWork');
const { resolveMemberId, assertMayReachMember } = require('./memberAccess');
const { Gender, AccountStatus } = require('../../shared/enums');
const { ROLES } = require('../../middleware/auth');
const { AppError, msg, notFound, forbidden } = require('../../shared/errors');

const STAFF_ONLY_FIELDS = ['fullName', 'nationalId', 'gender', 'dateOfBirth'];

// ---------- Converting database rows to API objects ----------

function toMember(row) {
  return {
    memberId: row.MemberID,
    fullName: row.FullName,
    phoneNumber: row.PhoneNumber,
    nationalId: row.NationalID,
    gender: Gender.toApi(row.Gender),
    dateOfBirth: row.DateOfBirth,
    email: row.Email,
    registeredDate: row.RegisteredDate,
    tier: { tierId: row.TierID, tierName: row.TierName, tierRank: row.TierRank },
    accountStatus: AccountStatus.toApi(row.AccountStatus),
  };
}

// ---------- Errors ----------

function duplicateError(fields) {
  const details = fields.map((field) => ({ field: field, code: 'DUPLICATE_VALUE' }));
  return new AppError(
    409,
    'DUPLICATE_VALUE',
    msg('Số điện thoại, CCCD hoặc email đã thuộc hồ sơ hoặc tài khoản khác.', 'The phone number, national ID or email already belongs to another profile or account.'),
    details,
  );
}

// SQL Server unique violation of two requests at the same time (UQ_Member_Phone, UQ_Member_NationalID, UQ_Account_Email).
async function inTransaction(work) {
  try {
    return await unitOfWork.withTransaction(work);
  } catch (err) {
    if (err && (err.dbNumber === 2601 || err.dbNumber === 2627)) throw duplicateError([]);
    throw err;
  }
}

// ---------- Profile ----------

// GET /members/{memberId} (a Member: their own; REC, BM, ADM: any member)
async function getMember(user, rawMemberId) {
  const memberId = resolveMemberId(user, rawMemberId);
  assertMayReachMember(user, memberId);
  const row = await memberRepository.findMemberById(null, memberId);
  if (!row) throw notFound('member');
  return toMember(row);
}

// PATCH /members/{memberId}: only the fields that are sent change.
async function updateMember(user, rawMemberId, changes) {
  const memberId = resolveMemberId(user, rawMemberId);
  assertMayReachMember(user, memberId);
  if (user.role === ROLES.MEMBER && STAFF_ONLY_FIELDS.some((field) => changes[field] !== undefined)) {
    throw forbidden(msg('Hội viên chỉ được đổi số điện thoại và email.', 'A member can change only the phone number and the email.'));
  }

  await inTransaction(async function (tx) {
    const current = await memberRepository.findMemberById(tx, memberId, { lock: true });
    if (!current) throw notFound('member');

    // A value that is not changed is not compared with the other members.
    const toCheck = {
      phoneNumber: changes.phoneNumber !== current.PhoneNumber ? changes.phoneNumber : undefined,
      nationalId: changes.nationalId !== current.NationalID ? changes.nationalId : undefined,
      email: changes.email !== current.Email ? changes.email : undefined,
    };
    const used = await memberRepository.findProfileDuplicates(tx, toCheck, memberId, current.AccountID);
    const fields = [];
    if (used.phone) fields.push('phoneNumber');
    if (used.nationalId) fields.push('nationalId');
    if (used.email) fields.push('email');
    if (fields.length > 0) throw duplicateError(fields);

    await memberRepository.updateProfile(tx, memberId, current.AccountID, {
      ...changes,
      gender: changes.gender !== undefined ? Gender.toDb(changes.gender) : undefined,
    });
  });
  return getMember(user, memberId);
}

module.exports = { getMember, updateMember };
