'use strict';

// FreedSlotNotificationJob - UC 2.48, function F3, REQ-05 (API Contract v1.2, Table 29).
// Every minute: emails the queued freed PT slots to the members with a matching Pending booking request.
// The queue is in memory (modules/booking/freedSlots.js); a slot whose email fails stays in the queue.
module.exports = {
  name: 'freed-slot-notification',
  schedule: '* * * * *',
  runOnStart: false,
  retry: false, // the next minute is the retry
  async run({ logger }) {
    const freedSlots = require('../modules/booking/freedSlots');
    const sent = await freedSlots.sendQueuedSlots(logger);
    if (sent > 0) logger.info({ sent }, 'Freed PT slots sent to the members who asked for them');
    return { sent };
  },
};
