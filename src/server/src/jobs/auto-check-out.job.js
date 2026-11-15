'use strict';

/**
 * AutoCheckOutJob - UC 2.21, function F1, CHK-04 (API Contract v1.2, Table 29).
 *
 * Each branch has its own closing time, and the Admin can change it at any moment (UC 2.23), so instead
 * of one cron entry per branch the job runs every minute and closes every open check-in whose branch has
 * already closed, with CheckOutTime = the closing time of that day (sp_CloseOpenCheckIns). On a minute
 * when no branch has just closed it finds nothing and changes nothing (UC 2.21, alternative flow 1).
 * It also runs once at start-up, so check-ins left open while the API was stopped are closed too.
 */
module.exports = {
  name: 'auto-check-out',
  schedule: '* * * * *',
  runOnStart: true,
  retry: false, // the next minute is the retry
  async run({ logger }) {
    const checkInService = require('../modules/membership/check-in.service');
    const closed = await checkInService.autoCheckOutAtClosing();
    if (closed > 0) logger.info({ closed }, 'Auto check-out: open check-ins closed at closing time');
    return { closed };
  },
};
