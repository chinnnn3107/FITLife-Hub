'use strict';
// S5-05 (SCRUM-114), defect B007 / TC-UC2.42-06: a registration refused for a time conflict names the activity
// the member already has in the slot (UC 2.42 AF3). In-memory repositories, no database.
const { assert, useFakes, restoreFakes } = require('./helpers');
const { describe, it, beforeEach, afterEach } = require('node:test');
const service = require('../src/modules/groupClass/groupClass.service');
const repository = require('../src/modules/groupClass/groupClass.repository');
const membershipRepository = require('../src/modules/membership/membership.repository');
const unitOfWork = require('../src/db/unitOfWork');

const member = { role: 'MEMBER', personId: 2, branchId: null };
const session = {
  groupSessionId: 7,
  sessionDate: '2026-12-10',
  timeSlot: { timeSlotId: 13, startTime: '18:00', endTime: '19:00' },
  status: 'SCHEDULED',
  hasStarted: false,
  freePlaces: 5,
  groupClass: { groupClassId: 3, className: 'Zumba Party' },
};
const groupPackage = {
  purchasedPackageId: 5,
  member: { memberId: 2 },
  package: { packageType: 'GROUP_CLASS' },
  startDate: '2026-12-01',
  endDate: '2027-05-31',
};

function useRepository(overlap) {
  const registered = [];
  useFakes(unitOfWork, { withTransaction: async (work) => work({ fake: 'tx' }) });
  useFakes(membershipRepository, { findById: async () => groupPackage });
  useFakes(repository, {
    findSession: async () => ({ ...session }),
    memberIsRegistered: async () => false,
    findMemberOverlap: async () => overlap,
    register: async (_tx, id, pp) => registered.push([id, pp]),
  });
  return registered;
}

async function refusal(overlap) {
  const registered = useRepository(overlap);
  let error;
  await service.register(7, { purchasedPackageId: 5 }, member).catch((err) => (error = err));
  assert.ok(error, 'the registration is refused');
  assert.equal(error.status, 409);
  assert.equal(error.code, 'MEMBER_SLOT_OVERLAP');
  assert.deepEqual(registered, [], 'no participation is created');
  return error;
}

describe('Group registration: time conflict shows the conflicting activity (UC 2.42 AF3, B007)', () => {
  beforeEach(() => restoreFakes());
  afterEach(() => restoreFakes());

  it('TC-UC2.42-06 another group session in the slot: its class, date and time are returned', async () => {
    const overlap = {
      type: 'GROUP_SESSION',
      groupSessionId: 1,
      className: 'Morning Yoga',
      date: '2026-12-10',
      timeSlot: { timeSlotId: 13, startTime: '18:00', endTime: '19:00' },
    };
    const error = await refusal(overlap);
    assert.deepEqual(error.details, [{ conflict: overlap }]);
    assert.match(error.i18n.en, /Morning Yoga on 2026-12-10 18:00-19:00/);
    assert.match(error.i18n.vi, /Morning Yoga/);
  });

  it('TC-UC2.42-06 a PT appointment in the slot: the PT and the time are returned', async () => {
    const overlap = {
      type: 'PT_APPOINTMENT',
      appointmentId: 4,
      ptName: 'James Parker',
      date: '2026-12-10',
      timeSlot: { timeSlotId: 13, startTime: '18:00', endTime: '19:00' },
    };
    const error = await refusal(overlap);
    assert.equal(error.details[0].conflict.type, 'PT_APPOINTMENT');
    assert.match(error.i18n.en, /PT appointment with James Parker on 2026-12-10 18:00-19:00/);
  });

  it('no conflict: the member is registered', async () => {
    const registered = useRepository(null);
    const result = await service.register(7, { purchasedPackageId: 5 }, member);
    assert.equal(result.status, 'REGISTERED');
    assert.deepEqual(registered, [[7, 5]]);
  });
});
