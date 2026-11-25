'use strict';
const { assert, fakeTransaction, rejectsWith, dbError, useFakes, restoreFakes } = require('./helpers');
const { describe, it, beforeEach } = require('node:test');
const bodyService = require('../src/modules/bodyMeasurement/bodyMeasurement.service');
const bodyRepository = require('../src/modules/bodyMeasurement/bodyMeasurement.repository');
const unitOfWork = require('../src/db/unitOfWork');

const TODAY = '2026-11-24';

/** Gives the real body-measurement service the in-memory repository and transaction of a test. */
function createBodyService({ repo, withTransaction }) {
  restoreFakes();
  useFakes(bodyRepository, repo);
  useFakes(unitOfWork, { withTransaction });
  return bodyService;
}

/** In-memory MEMBER ids and BODY_MEASUREMENT rows (database column names, as the repository returns them). */
function createFakeRepo() {
  const db = {
    memberIds: [1, 2],
    rows: [
      { MemberID: 1, MeasureDate: '2026-09-01', Weight: 75, Height: 175, WaistSize: 88, BodyFatPercent: 24, MuscleMass: 30 },
      { MemberID: 1, MeasureDate: '2026-10-01', Weight: 72.5, Height: 175, WaistSize: null, BodyFatPercent: 22.5, MuscleMass: null },
    ],
  };
  const of = (memberId) => db.rows.filter((r) => r.MemberID === memberId).sort((a, b) => a.MeasureDate.localeCompare(b.MeasureDate));
  const strip = ({ MemberID, ...row }) => row; // eslint-disable-line no-unused-vars
  const repo = {
    async memberExists(_ex, id) {
      return db.memberIds.includes(id);
    },
    async listMeasurements(_ex, id, { from, to } = {}) {
      return of(id)
        .filter((r) => (!from || r.MeasureDate >= from) && (!to || r.MeasureDate <= to))
        .map(strip);
    },
    // PT 5 has an appointment with member 1 only.
    async ptHasAppointmentWith(_ex, memberId, trainerId) {
      return trainerId === 5 && memberId === 1;
    },
    async findFirstMeasurement(_ex, id) {
      return of(id).map(strip)[0] || null;
    },
    async findMeasurement(_ex, id, date) {
      const row = of(id).find((r) => r.MeasureDate === date);
      return row ? strip(row) : null;
    },
    async findTodayMeasurement(_ex, id) {
      return repo.findMeasurement(_ex, id, TODAY);
    },
    async insertTodayMeasurement(_ex, id, v) {
      const row = { MemberID: id, MeasureDate: TODAY, Weight: v.weight, Height: v.height, WaistSize: v.waistSize, BodyFatPercent: v.bodyFatPercent, MuscleMass: v.muscleMass };
      db.rows.push(row);
      return strip(row);
    },
    async updateMeasurement(_ex, id, date, v) {
      const row = db.rows.find((r) => r.MemberID === id && r.MeasureDate === date);
      Object.assign(row, { Weight: v.weight, Height: v.height, WaistSize: v.waistSize, BodyFatPercent: v.bodyFatPercent, MuscleMass: v.muscleMass });
      return 1;
    },
  };
  return { db, repo };
}

const member = (personId) => ({ role: 'MEMBER', personId });
const receptionist = { role: 'RECEPTIONIST', personId: 7 };
const pt = (personId) => ({ role: 'PT', personId });

describe('Body measurement service (UC 2.50, UC 2.51, BOD-01 to BOD-05)', () => {
  let fake;
  let service;

  beforeEach(() => {
    fake = createFakeRepo();
    service = createBodyService({ repo: fake.repo, withTransaction: fakeTransaction });
  });

  it('TC-BODY-01 the BMI is weight / (height / 100)^2 to one decimal', () => {
    assert.equal(service.bmiOf(70, 175), 22.9);
    assert.equal(service.bmiOf(100, 200), 25);
    assert.equal(service.bmiOf(50, 160), 19.5);
  });

  it('TC-BODY-02 the Receptionist records today: the BMI is returned but never stored, the first one has no change', async () => {
    const m = await service.recordToday(2, { weight: 80, height: 180 });
    assert.equal(m.measureDate, TODAY);
    assert.equal(m.bmi, 24.7);
    assert.equal(m.waistSize, null);
    assert.equal(m.changeSinceFirst.weight, 0, 'the first measurement is the reference');
    assert.equal('bmi' in fake.db.rows.find((r) => r.MemberID === 2), false, 'the BMI is not a stored column (BOD-04)');
  });

  it('TC-BODY-03 a later measurement shows the change since the first one', async () => {
    const m = await service.recordToday(1, { weight: 70, height: 175, waistSize: 85, bodyFatPercent: 20 });
    assert.equal(m.changeSinceFirst.weight, -5);
    assert.equal(m.changeSinceFirst.waistSize, -3);
    assert.equal(m.changeSinceFirst.bodyFatPercent, -4);
    assert.equal(m.changeSinceFirst.muscleMass, null, 'a value that is missing on one side has no change');
    assert.equal(m.changeSinceFirst.bmi, -1.6);
  });

  it('TC-BODY-04 a second measurement the same day is 409 ALREADY_MEASURED_TODAY and names the date to correct', async () => {
    await service.recordToday(1, { weight: 70, height: 175 });
    await assert.rejects(service.recordToday(1, { weight: 71, height: 175 }), (err) => {
      assert.equal(err.status, 409);
      assert.equal(err.code, 'ALREADY_MEASURED_TODAY');
      assert.deepEqual(err.details, [{ measureDate: TODAY }]);
      return true;
    });
    assert.equal(fake.db.rows.filter((r) => r.MemberID === 1 && r.MeasureDate === TODAY).length, 1);
  });

  it('TC-BODY-05 the muscle mass must be below the weight (422), when recording and when correcting', async () => {
    await rejectsWith(service.recordToday(2, { weight: 60, height: 170, muscleMass: 60 }), 422, 'VALIDATION_ERROR');
    await rejectsWith(service.correct(1, '2026-09-01', { muscleMass: 80 }), 422, 'VALIDATION_ERROR');
    await rejectsWith(service.correct(1, '2026-09-01', { weight: 25 }), 422, 'VALIDATION_ERROR'); // stored muscle mass is 30
    assert.equal(fake.db.rows.length, 2, 'nothing is saved after a validation failure');
  });

  it('TC-BODY-06 a correction changes values only: the date and member stay, unsent values keep, null clears an optional one', async () => {
    const m = await service.correct(1, '2026-09-01', { weight: 74, waistSize: null });
    assert.equal(m.measureDate, '2026-09-01');
    assert.deepEqual([m.weight, m.height, m.waistSize, m.bodyFatPercent, m.muscleMass], [74, 175, null, 24, 30]);
    assert.equal(m.bmi, 24.2);
    assert.equal(fake.db.rows.filter((r) => r.MemberID === 1).length, 2, 'no row was added or moved');
  });

  it('TC-BODY-07 correcting a day without a measurement, or a member that does not exist, is 404', async () => {
    await rejectsWith(service.correct(1, '2026-08-15', { weight: 70 }), 404, 'NOT_FOUND');
    await rejectsWith(service.correct(99, '2026-09-01', { weight: 70 }), 404, 'NOT_FOUND');
    await rejectsWith(service.recordToday(99, { weight: 70, height: 170 }), 404, 'NOT_FOUND');
  });

  it('TC-BODY-08 a Member reads their own history (me), oldest first, each with its BMI and change since the first', async () => {
    const list = await service.listMeasurements(member(1), 'me', {});
    assert.deepEqual(
      list.map((m) => [m.measureDate, m.bmi, m.changeSinceFirst.weight]),
      [
        ['2026-09-01', 24.5, 0],
        ['2026-10-01', 23.7, -2.5],
      ],
    );
  });

  it('TC-BODY-09 the change is still measured from the first measurement when the period starts later', async () => {
    const list = await service.listMeasurements(member(1), 'me', { from: '2026-10-01' });
    assert.equal(list.length, 1);
    assert.equal(list[0].changeSinceFirst.weight, -2.5);
    assert.deepEqual(await service.listMeasurements(member(1), 'me', { from: '2027-01-01' }), []);
  });

  it('TC-BODY-10 a Member cannot read another member (403); the Receptionist reads any member; me is not for staff', async () => {
    await rejectsWith(service.listMeasurements(member(2), 1, {}), 403, 'FORBIDDEN');
    assert.equal((await service.listMeasurements(receptionist, 1, {})).length, 2);
    assert.deepEqual(await service.listMeasurements(receptionist, 2, {}), [], 'no measurements yet: an empty list');
    await rejectsWith(service.listMeasurements(receptionist, 'me', {}), 404, 'NOT_FOUND');
    await rejectsWith(service.listMeasurements(receptionist, 99, {}), 404, 'NOT_FOUND');
  });

  it('TC-BODY-10a a PT reads the history of a member who has an appointment with them', async () => {
    const list = await service.listMeasurements(pt(5), 1, {});

    assert.equal(list.length, 2);
  });

  it('TC-BODY-10b a PT cannot read a member without an appointment with them (404), nor use me', async () => {
    await rejectsWith(service.listMeasurements(pt(5), 2, {}), 404, 'NOT_FOUND');
    await rejectsWith(service.listMeasurements(pt(6), 1, {}), 404, 'NOT_FOUND');
    await rejectsWith(service.listMeasurements(pt(5), 'me', {}), 404, 'NOT_FOUND');
  });

  it('TC-BODY-11 two requests for the same day at the same time: the loser gets 409 ALREADY_MEASURED_TODAY', async () => {
    const racing = createBodyService({
      repo: fake.repo,
      withTransaction: async () => {
        throw dbError(2627);
      },
    });
    await rejectsWith(racing.recordToday(2, { weight: 70, height: 170 }), 409, 'ALREADY_MEASURED_TODAY');
  });
});
