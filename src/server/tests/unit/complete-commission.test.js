'use strict';
// UC 2.17 AF3 (TC-UC2.17-04): a PT without a session commission cannot complete a session.
// EMP-02 (CK_Employee_Commission) keeps such a PT out of the database, so the guard in booking.service
// is reached only if that rule is ever relaxed: it is checked here with the repository mocked.
const { test } = require('node:test');
const assert = require('node:assert/strict');
Object.assign(process.env, { NODE_ENV: 'test', DB_SERVER: 'unused', DB_USER: 'unused', DB_PASSWORD: 'unused', JWT_SECRET: 'complete-commission-test-secret-'.repeat(3), LOG_LEVEL: 'silent' });
const unitOfWork = require('../../src/db/unitOfWork');
const bookingRepository = require('../../src/modules/booking/booking.repository');
const membershipRepository = require('../../src/modules/membership/membership.repository');
const bookingService = require('../../src/modules/booking/booking.service');

const pt = { role: 'PT', personId: 3 };
const endedBooked = { appointmentId: 41, status: 'BOOKED', hasEnded: true, purchasedPackageId: 8, trainer: { trainerId: 3 }, branch: { branchId: 1 }, member: { memberId: 1 } };

function mockAppointment(t, commission) {
  let completed = false;
  t.mock.method(unitOfWork, 'withTransaction', async (work) => work({}));
  t.mock.method(bookingRepository, 'findAppointment', async () => (completed ? { ...endedBooked, status: 'COMPLETED' } : endedBooked));
  t.mock.method(bookingRepository, 'findEmployee', async () => ({ EmployeeID: 3, SessionCommission: commission }));
  t.mock.method(membershipRepository, 'findPlanKey', async () => 'plans/plan.pdf');
  t.mock.method(bookingRepository, 'completeAppointment', async () => {
    completed = true;
    return 1;
  });
  return () => completed;
}

test('a PT with no session commission gets 409 NO_SESSION_COMMISSION and the appointment is unchanged', async (t) => {
  const wasCompleted = mockAppointment(t, null);
  await assert.rejects(bookingService.complete(41, null, pt), (err) => err.status === 409 && err.code === 'NO_SESSION_COMMISSION');
  assert.equal(wasCompleted(), false);
});

test('a PT with a commission of 0 completes the session', async (t) => {
  const wasCompleted = mockAppointment(t, 0);
  const result = await bookingService.complete(41, null, pt);
  assert.equal(result.status, 'COMPLETED');
  assert.equal(wasCompleted(), true);
});
