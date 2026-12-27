'use strict';
// Time slots: the fixed one-hour slots of the day used by PT bookings, group sessions, booking requests and
// occupancy reports (UC 2.24, API Contract v1.2 Section 4.2). GET /time-slots is answered by the booking module.
//  - A slot lasts exactly one hour and starts before it ends (CK_TimeSlot_Time, CK_TimeSlot_1Hour): 422.
//  - Two slots never share a start time (409 DUPLICATE_VALUE) and never overlap (409 TIME_SLOT_OVERLAP, OCC-01).
//  - A slot used by an appointment, a group session or a booking request is never changed or deleted
//    (409 IN_USE, OCC-01). The rules are checked here first to give a precise error; the trigger
//    TR_TimeSlot_Guard and the unique index stay as the safety net for two requests at the same time.
const timeSlotRepository = require('./timeSlot.repository');
const unitOfWork = require('../../db/unitOfWork');
const { AppError, msg, notFound, conflict, validation } = require('../../shared/errors');

const SLOT_MINUTES = 60;

// ---------- Converting database rows to API objects ----------

function toTimeSlot(row) {
  return {
    timeSlotId: row.TimeSlotID,
    startTime: row.StartTime,
    endTime: row.EndTime,
    isUsed: Boolean(row.IsUsed),
  };
}

// ---------- Errors ----------

function duplicateStart() {
  return new AppError(409, 'DUPLICATE_VALUE', msg('Đã có khung giờ bắt đầu vào giờ này.', 'Another time slot starts at this time.'), [
    { field: 'startTime', code: 'DUPLICATE_VALUE' },
  ]);
}

const overlap = () => conflict('TIME_SLOT_OVERLAP', msg('Khung giờ bị chồng lên khung giờ khác.', 'The time slot overlaps another time slot.'));
const inUse = () =>
  conflict('IN_USE', msg('Khung giờ đã được sử dụng nên không sửa hoặc xóa được.', 'The time slot is in use and cannot be changed or deleted.'));

// SQL Server errors (unique index, trigger, foreign key) -> contract errors, for two requests at the same time.
const DB_ERRORS = { 2601: duplicateStart, 2627: duplicateStart, 50023: inUse, 50024: overlap, 547: inUse };

async function inTransaction(work) {
  try {
    return await unitOfWork.withTransaction(work);
  } catch (err) {
    const mapped = err && DB_ERRORS[err.dbNumber];
    if (mapped) throw mapped();
    throw err;
  }
}

// ---------- Checks ----------

const toMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

// OCC-01: the start is before the end and the slot lasts one hour. 422 on the end time.
function checkShape(startTime, endTime) {
  if (toMinutes(startTime) >= toMinutes(endTime)) {
    throw validation([{ field: 'endTime', code: 'OUT_OF_RANGE', message: msg('Giờ bắt đầu phải trước giờ kết thúc.', 'The start time must be before the end time.') }]);
  }
  if (toMinutes(endTime) - toMinutes(startTime) !== SLOT_MINUTES) {
    throw validation([{ field: 'endTime', code: 'OUT_OF_RANGE', message: msg('Một khung giờ dài đúng một tiếng (OCC-01).', 'A time slot lasts exactly one hour (OCC-01).') }]);
  }
}

// The same start time, then an overlap, ignoring the slot being changed.
async function checkFree(tx, startTime, endTime, excludeId) {
  if (await timeSlotRepository.findTimeSlotByStart(tx, startTime, excludeId)) throw duplicateStart();
  if (await timeSlotRepository.findOverlappingTimeSlot(tx, startTime, endTime, excludeId)) throw overlap();
}

async function getUnused(tx, timeSlotId) {
  const current = await timeSlotRepository.findTimeSlotById(tx, timeSlotId);
  if (!current) throw notFound('time slot');
  if (current.IsUsed) throw inUse();
  return current;
}

// ---------- Time slots (Admin) ----------

// POST /time-slots
async function createTimeSlot(data) {
  const id = await inTransaction(async function (tx) {
    checkShape(data.startTime, data.endTime);
    await checkFree(tx, data.startTime, data.endTime, null);
    return timeSlotRepository.insertTimeSlot(tx, data);
  });
  return toTimeSlot(await timeSlotRepository.findTimeSlotById(null, id));
}

// PATCH /time-slots/{id}: the times of an unused slot. A field that is not sent keeps its stored value.
async function updateTimeSlot(timeSlotId, changes) {
  await inTransaction(async function (tx) {
    const current = await getUnused(tx, timeSlotId);
    const startTime = changes.startTime ?? current.StartTime;
    const endTime = changes.endTime ?? current.EndTime;
    checkShape(startTime, endTime);
    await checkFree(tx, startTime, endTime, timeSlotId);
    await timeSlotRepository.updateTimeSlot(tx, timeSlotId, { startTime, endTime });
  });
  return toTimeSlot(await timeSlotRepository.findTimeSlotById(null, timeSlotId));
}

// DELETE /time-slots/{id}: an unused slot.
async function deleteTimeSlot(timeSlotId) {
  await inTransaction(async function (tx) {
    await getUnused(tx, timeSlotId);
    await timeSlotRepository.deleteTimeSlot(tx, timeSlotId);
  });
}

module.exports = { createTimeSlot, updateTimeSlot, deleteTimeSlot };
