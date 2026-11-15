'use strict';

/**
 * LoyaltyCycleJob - UC 2.41, function F2, LOY-06 (API Contract v1.2, Table 29).
 *
 * At 00:05 on 1 January: each member gets the tier earned with the points of the previous year (kept, raised
 * or lowered), the points go back to 0 and PointsYear becomes the new year. Members already processed
 * (PointsYear = this year, for example after an early invoice) are not processed twice, so the job can be
 * repeated. It also runs at start-up, in case the API was stopped on 1 January, and is retried on failure
 * (UC 2.41, alternative flow 2).
 */
module.exports = {
  name: 'loyalty-cycle',
  schedule: '5 0 1 1 *',
  runOnStart: true,
  retry: true,
  async run({ logger }) {
    const loyaltyService = require('../modules/sales/loyalty.service');
    const result = await loyaltyService.closeLoyaltyYear();
    if (result.processed > 0) logger.info(result, 'Loyalty year closed');
    return result;
  },
};
