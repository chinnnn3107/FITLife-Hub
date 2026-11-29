'use strict';
// Freed PT slots (UC 2.48, REQ-05). When an appointment is cancelled, the slot is queued here; the Scheduler job
// jobs/freed-slot-notification.job.js sends it every minute by email to the members with a matching Pending
// booking request. No booking is made and there is no priority: the first member who books wins (PT-03).
// The queue is kept in API memory (API Contract v1.2, Table 29); a slot whose email fails is tried again.
const bookingRepository = require('./booking.repository');
const mailService = require('../identity/mailService');

const queue = []; // [{ date, timeSlotId, branchId, trainerName, branchName }]

function queueFreedSlot(slot) {
  queue.push({
    date: slot.date,
    timeSlotId: slot.timeSlotId,
    branchId: slot.branchId,
    trainerName: slot.trainerName,
    branchName: slot.branchName,
  });
}

// Sends every queued slot. Returns the number of emails sent.
async function sendQueuedSlots(logger) {
  const slots = queue.splice(0, queue.length);
  let sent = 0;
  for (const slot of slots) {
    try {
      const requests = await bookingRepository.findRequestsToNotify(null, {
        date: slot.date,
        timeSlotId: slot.timeSlotId,
        branchId: slot.branchId,
      });
      for (const request of requests) {
        await mailService.sendFreedSlot({
          to: request.email,
          fullName: request.fullName,
          date: request.date,
          startTime: request.startTime,
          endTime: request.endTime,
          trainerName: slot.trainerName,
          branchName: slot.branchName,
        });
        sent = sent + 1;
      }
    } catch (err) {
      logger.error({ err, slot: slot }, 'Freed-slot notification failed; it is tried again next minute');
      queue.push(slot);
    }
  }
  return sent;
}

module.exports = { queueFreedSlot, sendQueuedSlots };
