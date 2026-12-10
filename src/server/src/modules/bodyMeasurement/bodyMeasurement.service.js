'use strict';
// Body measurements (UC 2.50, UC 2.51, API Contract v1.2 Section 4.14, BOD-01 to BOD-05).
//  - Only a Receptionist records or corrects a measurement, at the counter. A member has at most one a day
//    (409 ALREADY_MEASURED_TODAY, and the error names the date so the measurement can be corrected).
//  - Weight and height are above 0, the waist size and the muscle mass above 0 when given, the muscle mass is
//    below the weight, the body fat percent is between 0 and 100 (422).
//  - The date of a measurement and its member never change: the date is the key and PATCH sends only values (BOD-05).
//  - The BMI is never stored: weight / (height / 100)^2, computed on every read (rounded to one decimal).
//  - A Member reads only their own measurements (403 for another member); the Receptionist reads any member;
//    a PT reads only the members who have a not cancelled appointment with them (404 for any other member).
const bodyRepository = require('./bodyMeasurement.repository');
const unitOfWork = require('../../db/unitOfWork');
const { resolveMemberId, assertMayReachMember } = require('../member/memberAccess');
const { ROLES } = require('../../middleware/auth');
const { AppError, msg, notFound, validation } = require('../../shared/errors');

const VALUES = ['weight', 'height', 'waistSize', 'bodyFatPercent', 'muscleMass'];

// ---------- Converting database rows to API objects ----------

const number = (value) => (value === null || value === undefined ? null : Number(value));
const round = (value, digits) => Math.round(value * 10 ** digits) / 10 ** digits;

// BMI = weight (kg) / (height (cm) / 100)^2, to one decimal.
function bmiOf(weight, height) {
  return round(weight / (height / 100) ** 2, 1);
}

function valuesOf(row) {
  const v = {
    weight: number(row.Weight),
    height: number(row.Height),
    waistSize: number(row.WaistSize),
    bodyFatPercent: number(row.BodyFatPercent),
    muscleMass: number(row.MuscleMass),
  };
  v.bmi = bmiOf(v.weight, v.height);
  return v;
}

// The change of each value since the first measurement of the member (UC 2.51 step 4); null when one side is missing.
function changeSince(first, current) {
  const change = {};
  for (const key of [...VALUES, 'bmi']) {
    change[key] = first[key] === null || current[key] === null ? null : round(current[key] - first[key], 2);
  }
  return change;
}

function toMeasurement(row, firstRow) {
  const values = valuesOf(row);
  return { measureDate: row.MeasureDate, ...values, changeSinceFirst: changeSince(valuesOf(firstRow), values) };
}

// ---------- Errors and checks ----------

function alreadyMeasuredToday(measureDate) {
  return new AppError(
    409,
    'ALREADY_MEASURED_TODAY',
    msg('Hội viên đã được đo hôm nay. Hãy sửa số đo của hôm nay.', 'The member already has a measurement today. Correct the measurement of today.'),
    measureDate ? [{ measureDate: measureDate }] : undefined,
  );
}

// BOD-03: the checks that need two values. Each value alone is checked by the route (positive, 0-100, size).
function checkValues(v) {
  const details = [];
  if (v.muscleMass !== null && v.muscleMass >= v.weight) {
    details.push({ field: 'muscleMass', code: 'OUT_OF_RANGE', message: msg('Khối lượng cơ phải nhỏ hơn cân nặng (BOD-03).', 'The muscle mass must be less than the weight (BOD-03).') });
  }
  if (details.length > 0) throw validation(details);
}

// A primary key violation (2627) is a second measurement for the same day by two requests at the same time.
async function inTransaction(work) {
  try {
    return await unitOfWork.withTransaction(work);
  } catch (err) {
    if (err && (err.dbNumber === 2627 || err.dbNumber === 2601)) throw alreadyMeasuredToday(null);
    throw err;
  }
}

async function requireMember(tx, memberId) {
  if (!(await bodyRepository.memberExists(tx, memberId))) throw notFound('member');
}

// ---------- Reading (Member: own, Receptionist: any member) ----------

// GET /members/{memberId}/body-measurements?from=&to=
async function listMeasurements(user, rawMemberId, period) {
  const memberId = resolveMemberId(user, rawMemberId);
  assertMayReachMember(user, memberId);
  await requireMember(null, memberId);
  // A PT sees the history of the members who booked an appointment with them; the record of others is not revealed.
  if (user.role === ROLES.PT && !(await bodyRepository.ptHasAppointmentWith(null, memberId, user.personId))) {
    throw notFound('member');
  }

  const rows = await bodyRepository.listMeasurements(null, memberId, period || {});
  if (rows.length === 0) return [];
  // The change is measured from the first measurement of the member, also when the period starts later.
  const first = await bodyRepository.findFirstMeasurement(null, memberId);
  return rows.map((row) => toMeasurement(row, first));
}

// ---------- Writing (Receptionist) ----------

// POST /members/{memberId}/body-measurements: the measurement of today (UC 2.50).
async function recordToday(memberId, data) {
  const values = { weight: data.weight, height: data.height, waistSize: data.waistSize ?? null, bodyFatPercent: data.bodyFatPercent ?? null, muscleMass: data.muscleMass ?? null };
  checkValues(values);

  const row = await inTransaction(async function (tx) {
    await requireMember(tx, memberId);
    const existing = await bodyRepository.findTodayMeasurement(tx, memberId);
    if (existing) throw alreadyMeasuredToday(existing.MeasureDate);
    return bodyRepository.insertTodayMeasurement(tx, memberId, values);
  });

  const first = (await bodyRepository.findFirstMeasurement(null, memberId)) || row;
  return toMeasurement(row, first);
}

// PATCH /members/{memberId}/body-measurements/{measureDate}: corrects values; the date and the member cannot change (BOD-05).
// A value that is not sent keeps its stored value, and null clears an optional one.
async function correct(memberId, measureDate, changes) {
  const row = await inTransaction(async function (tx) {
    const current = await bodyRepository.findMeasurement(tx, memberId, measureDate);
    if (!current) {
      await requireMember(tx, memberId);
      throw notFound('bodyMeasurement');
    }
    const stored = valuesOf(current);
    const values = {};
    for (const key of VALUES) values[key] = changes[key] !== undefined ? changes[key] : stored[key];
    checkValues(values);
    await bodyRepository.updateMeasurement(tx, memberId, measureDate, values);
    return bodyRepository.findMeasurement(tx, memberId, measureDate);
  });
  const first = (await bodyRepository.findFirstMeasurement(null, memberId)) || row;
  return toMeasurement(row, first);
}

module.exports = { bmiOf, listMeasurements, recordToday, correct };
