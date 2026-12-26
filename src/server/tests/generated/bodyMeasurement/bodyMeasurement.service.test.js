'use strict';
const {
  assert,
  fakeTransaction,
  rejectsWith,
  dbError,
  useFakes,
  restoreFakes,
} = require('../../helpers');
const { describe, it, afterEach } = require('node:test');

const bodyRepository = require('../../../src/modules/bodyMeasurement/bodyMeasurement.repository');
const unitOfWork = require('../../../src/db/unitOfWork');
const { ROLES } = require('../../../src/middleware/auth');
const bodyService = require('../../../src/modules/bodyMeasurement/bodyMeasurement.service');

const TX = { fake: 'tx' };

const memberUser = { role: ROLES.MEMBER, personId: 7 };
const receptionist = { role: ROLES.RECEPTIONIST, personId: 100, branchId: 1 };
const pt = { role: ROLES.PT, personId: 55 };

// Fixed dates only: nothing depends on the real date of today.
function row(overrides) {
  return {
    MeasureDate: '2026-11-15',
    Weight: 70,
    Height: 175,
    WaistSize: 85,
    BodyFatPercent: 20,
    MuscleMass: 32,
    ...overrides,
  };
}

function firstRow(overrides) {
  return row({
    MeasureDate: '2026-01-10',
    Weight: 75,
    Height: 175,
    WaistSize: 90,
    BodyFatPercent: null,
    MuscleMass: 30,
    ...overrides,
  });
}

// Installs fakes on the repository and records every call by name.
function fakeRepository(fakes) {
  const calls = {};
  const wrapped = {};
  for (const name of Object.keys(fakes)) {
    calls[name] = [];
    wrapped[name] = async (...args) => {
      calls[name].push(args);
      return fakes[name](...args);
    };
  }
  useFakes(bodyRepository, wrapped);
  return calls;
}

afterEach(() => {
  restoreFakes();
});

describe('bmiOf', () => {
  it('UC 2.50, 2.51: bmiOf returns an exact value without rounding noise', () => {
    assert.equal(bodyService.bmiOf(100, 200), 25);
  });
});

describe('listMeasurements', () => {
  it('UC 2.51: listMeasurements converts decimal strings and keeps missing optional values as null', async () => {
    fakeRepository({
      memberExists: () => true,
      listMeasurements: () => [row({ Weight: '70.00', Height: '175.00', WaistSize: null, BodyFatPercent: undefined, MuscleMass: null })],
      findFirstMeasurement: () => firstRow({ Weight: '75.50' }),
    });

    const [m] = await bodyService.listMeasurements(receptionist, 7, {});

    assert.equal(m.weight, 70);
    assert.equal(m.height, 175);
    assert.equal(m.waistSize, null);
    assert.equal(m.bodyFatPercent, null);
    assert.equal(m.muscleMass, null);
    assert.equal(m.changeSinceFirst.weight, -5.5);
    assert.equal(m.changeSinceFirst.waistSize, null);
    assert.equal(m.changeSinceFirst.muscleMass, null);
  });

  it('UC 2.51: listMeasurements passes an empty period when none is given', async () => {
    const calls = fakeRepository({
      memberExists: () => true,
      listMeasurements: () => [],
      findFirstMeasurement: () => null,
    });

    await bodyService.listMeasurements(receptionist, '7');

    assert.deepEqual(calls.listMeasurements[0], [null, 7, {}]);
  });

  it('UC 2.51: listMeasurements returns an empty list without reading the first measurement', async () => {
    const calls = fakeRepository({
      memberExists: () => true,
      listMeasurements: () => [],
      findFirstMeasurement: () => firstRow(),
    });

    const result = await bodyService.listMeasurements(receptionist, '7', {});

    assert.deepEqual(result, []);
    assert.equal(calls.findFirstMeasurement.length, 0);
  });

  it('UC 2.51: listMeasurements lets a member read their own id given as a number', async () => {
    fakeRepository({ memberExists: () => true, listMeasurements: () => [] });

    assert.deepEqual(await bodyService.listMeasurements(memberUser, '7', {}), []);
  });

});

describe('recordToday', () => {
  it('UC 2.50: recordToday inserts the measurement of today in a transaction and returns it', async () => {
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    const inserted = row({ MeasureDate: '2026-12-20' });
    const calls = fakeRepository({
      memberExists: () => true,
      findTodayMeasurement: () => null,
      insertTodayMeasurement: () => inserted,
      findFirstMeasurement: () => firstRow(),
    });

    const result = await bodyService.recordToday(7, { weight: 70, height: 175, waistSize: 85, bodyFatPercent: 20, muscleMass: 32 });

    assert.deepEqual(calls.memberExists[0], [TX, 7]);
    assert.deepEqual(calls.findTodayMeasurement[0], [TX, 7]);
    assert.deepEqual(calls.insertTodayMeasurement[0], [
      TX,
      7,
      { weight: 70, height: 175, waistSize: 85, bodyFatPercent: 20, muscleMass: 32 },
    ]);
    assert.deepEqual(calls.findFirstMeasurement[0], [null, 7]);
    assert.equal(result.measureDate, '2026-12-20');
    assert.equal(result.bmi, 22.9);
    assert.equal(result.changeSinceFirst.weight, -5);
  });

  it('UC 2.50: recordToday sends null for the optional values that are not given', async () => {
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    const calls = fakeRepository({
      memberExists: () => true,
      findTodayMeasurement: () => null,
      insertTodayMeasurement: () => row({ WaistSize: null, BodyFatPercent: null, MuscleMass: null }),
      findFirstMeasurement: () => null,
    });

    await bodyService.recordToday(7, { weight: 70, height: 175 });

    assert.deepEqual(calls.insertTodayMeasurement[0][2], {
      weight: 70,
      height: 175,
      waistSize: null,
      bodyFatPercent: null,
      muscleMass: null,
    });
  });

  it('UC 2.50: recordToday rejects a muscle mass above the weight with 422 VALIDATION_ERROR before any database work', async () => {
    let transactions = 0;
    useFakes(unitOfWork, { withTransaction: async (work) => { transactions += 1; return fakeTransaction(work); } });
    fakeRepository({ memberExists: () => true, insertTodayMeasurement: () => row() });

    await assert.rejects(bodyService.recordToday(7, { weight: 70, height: 175, muscleMass: 71 }), (err) => {
      assert.equal(err.status, 422);
      assert.equal(err.code, 'VALIDATION_ERROR');
      assert.equal(err.details.length, 1);
      assert.equal(err.details[0].field, 'muscleMass');
      assert.equal(err.details[0].code, 'OUT_OF_RANGE');
      return true;
    });
    assert.equal(transactions, 0);
  });

  it('UC 2.50: recordToday accepts a muscle mass just below the weight', async () => {
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    fakeRepository({
      memberExists: () => true,
      findTodayMeasurement: () => null,
      insertTodayMeasurement: () => row({ MuscleMass: 69.99 }),
      findFirstMeasurement: () => null,
    });

    const result = await bodyService.recordToday(7, { weight: 70, height: 175, muscleMass: 69.99 });
    assert.equal(result.muscleMass, 69.99);
  });

  it('UC 2.50: recordToday turns a unique index violation 2601 into 409 ALREADY_MEASURED_TODAY', async () => {
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    fakeRepository({
      memberExists: () => true,
      findTodayMeasurement: () => null,
      insertTodayMeasurement: () => { throw dbError(2601); },
    });

    await rejectsWith(bodyService.recordToday(7, { weight: 70, height: 175 }), 409, 'ALREADY_MEASURED_TODAY');
  });

  it('UC 2.50: recordToday passes any other database error through', async () => {
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    fakeRepository({
      memberExists: () => true,
      findTodayMeasurement: () => null,
      insertTodayMeasurement: () => { throw dbError(547); },
    });

    await rejectsWith(bodyService.recordToday(7, { weight: 70, height: 175 }), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('correct', () => {
  it('UC 2.50: correct ignores the date and the member in the changes (BOD-05)', async () => {
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    const calls = fakeRepository({
      findMeasurement: () => row(),
      updateMeasurement: () => 1,
      findFirstMeasurement: () => firstRow(),
    });

    await bodyService.correct(7, '2026-11-15', { measureDate: '2026-12-01', memberId: 8, height: 176 });

    const [, memberId, measureDate, values] = calls.updateMeasurement[0];
    assert.equal(memberId, 7);
    assert.equal(measureDate, '2026-11-15');
    assert.deepEqual(Object.keys(values).sort(), ['bodyFatPercent', 'height', 'muscleMass', 'waistSize', 'weight']);
    assert.equal(values.height, 176);
  });

  it('UC 2.50: correct measures the change from the row itself when there is no first measurement', async () => {
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    fakeRepository({
      findMeasurement: () => row(),
      updateMeasurement: () => 1,
      findFirstMeasurement: () => null,
    });

    const result = await bodyService.correct(7, '2026-11-15', {});

    assert.equal(result.changeSinceFirst.weight, 0);
    assert.equal(result.changeSinceFirst.bmi, 0);
  });

  it('UC 2.50: correct accepts a large muscle mass once the muscle mass is cleared', async () => {
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    const calls = fakeRepository({
      findMeasurement: () => row({ MuscleMass: 32 }),
      updateMeasurement: () => 1,
      findFirstMeasurement: () => firstRow(),
    });

    await bodyService.correct(7, '2026-11-15', { weight: 30, muscleMass: null });

    assert.equal(calls.updateMeasurement.length, 1);
  });

  it('UC 2.50: correct turns a key violation into 409 ALREADY_MEASURED_TODAY', async () => {
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    fakeRepository({
      findMeasurement: () => row(),
      updateMeasurement: () => { throw dbError(2627); },
    });

    await rejectsWith(bodyService.correct(7, '2026-11-15', { weight: 68 }), 409, 'ALREADY_MEASURED_TODAY');
  });

  it('UC 2.50: correct passes a deadlock error through as 503 SERVICE_UNAVAILABLE', async () => {
    useFakes(unitOfWork, { withTransaction: fakeTransaction });
    fakeRepository({
      findMeasurement: () => row(),
      updateMeasurement: () => { throw dbError(1205); },
    });

    await rejectsWith(bodyService.correct(7, '2026-11-15', { weight: 68 }), 503, 'SERVICE_UNAVAILABLE');
  });
});
