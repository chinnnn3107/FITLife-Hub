'use strict';
const { assert, fakeTransaction, rejectsWith, dbError, restoreFakes } = require('../../helpers');
const { describe, it, beforeEach, afterEach, after } = require('node:test');

const { sql } = require('../../../src/db/pool');
const unitOfWork = require('../../../src/db/unitOfWork');

// bodyMeasurement.repository destructures `query` when it loads, so replace it on the exports first.
const realQuery = unitOfWork.query;
let calls = [];
let responses = [];
unitOfWork.query = async (ex, text, params) => {
  calls.push({ ex, text, params });
  const next = responses.shift();
  if (next instanceof Error) throw next;
  if (typeof next === 'function') return next(ex, text, params);
  return next || { recordset: [], rowsAffected: [0] };
};

const repo = require('../../../src/modules/bodyMeasurement/bodyMeasurement.repository');

const TX = { fake: 'tx' };
const reply = (...r) => {
  responses.push(...r);
};
const rows = (recordset) => ({ recordset, rowsAffected: [recordset.length] });
const affected = (n) => ({ recordset: [], rowsAffected: [n] });
const dec = (value) => [sql.Decimal(5, 2), value];

const measurementRow = (date, extra = {}) => ({
  MeasureDate: date,
  Weight: 70.5,
  Height: 172,
  WaistSize: 80,
  BodyFatPercent: 18.2,
  MuscleMass: 32.4,
  ...extra,
});

beforeEach(() => {
  calls = [];
  responses = [];
});

afterEach(() => {
  restoreFakes();
});

after(() => {
  unitOfWork.query = realQuery;
});

describe('memberExists', () => {
  it('UC 2.50, 2.51: memberExists returns true when the member row is found', async () => {
    reply(rows([{ Found: 1 }]));
    assert.equal(await repo.memberExists(null, 7), true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].ex, null);
    assert.deepEqual(calls[0].params, { id: [sql.Int, 7] });
    assert.match(calls[0].text, /dbo\.MEMBER/);
  });

  it('UC 2.50, 2.51: memberExists returns false when no member row is found', async () => {
    reply(rows([]));
    assert.equal(await repo.memberExists(null, 999), false);
  });

  it('UC 2.50, 2.51: memberExists passes the transaction to query', async () => {
    reply(rows([{ Found: 1 }]));
    await fakeTransaction((tx) => repo.memberExists(tx, 7));
    assert.deepEqual(calls[0].ex, TX);
  });

  it('UC 2.50, 2.51: memberExists rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.memberExists(null, 7), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('ptHasAppointmentWith', () => {
  it('UC 2.51: ptHasAppointmentWith sends the member and trainer ids as Int', async () => {
    reply(rows([{ Found: 1 }]));
    const result = await repo.ptHasAppointmentWith(TX, 7, 3);
    assert.equal(result, true);
    assert.equal(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, { memberId: [sql.Int, 7], trainerId: [sql.Int, 3] });
  });

  it('UC 2.51: ptHasAppointmentWith ignores cancelled appointments', async () => {
    reply(rows([{ Found: 1 }]));
    await repo.ptHasAppointmentWith(null, 7, 3);
    assert.match(calls[0].text, /vw_PTAppointment_Detail/);
    assert.match(calls[0].text, /Status <> 'Cancelled'/);
  });

  it('UC 2.51: ptHasAppointmentWith returns false when the PT has no appointment with the member', async () => {
    reply(rows([]));
    assert.equal(await repo.ptHasAppointmentWith(null, 7, 3), false);
  });

  it('UC 2.51: ptHasAppointmentWith rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.ptHasAppointmentWith(null, 7, 3), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('listMeasurements', () => {
  it('UC 2.51: listMeasurements returns the rows of the query', async () => {
    const data = [measurementRow('2026-10-01'), measurementRow('2026-11-01', { Weight: 69 })];
    reply(rows(data));
    const result = await repo.listMeasurements(TX, 7, { from: '2026-10-01', to: '2026-11-30' });
    assert.deepEqual(result, data);
    assert.equal(calls[0].ex, TX);
  });

  it('UC 2.51: listMeasurements sends from and to as VarChar(10) dates', async () => {
    reply(rows([]));
    await repo.listMeasurements(null, 7, { from: '2026-10-01', to: '2026-11-30' });
    assert.deepEqual(calls[0].params, {
      id: [sql.Int, 7],
      from: [sql.VarChar(10), '2026-10-01'],
      to: [sql.VarChar(10), '2026-11-30'],
    });
  });

  it('UC 2.51: listMeasurements sends null for from and to when no period is given', async () => {
    reply(rows([]));
    await repo.listMeasurements(null, 7);
    assert.deepEqual(calls[0].params, {
      id: [sql.Int, 7],
      from: [sql.VarChar(10), null],
      to: [sql.VarChar(10), null],
    });
  });

  it('UC 2.51: listMeasurements sends null for a missing bound of the period', async () => {
    reply(rows([]));
    await repo.listMeasurements(null, 7, { from: '2026-10-01' });
    assert.deepEqual(calls[0].params.from, [sql.VarChar(10), '2026-10-01']);
    assert.deepEqual(calls[0].params.to, [sql.VarChar(10), null]);
  });

  it('UC 2.51: listMeasurements uses inclusive bounds and orders the rows oldest first', async () => {
    reply(rows([]));
    await repo.listMeasurements(null, 7, {});
    assert.match(calls[0].text, /b\.MeasureDate >= CAST\(@from AS DATE\)/);
    assert.match(calls[0].text, /b\.MeasureDate <= CAST\(@to AS DATE\)/);
    assert.match(calls[0].text, /ORDER BY b\.MeasureDate(?!\s+DESC)/);
  });

  it('UC 2.51: listMeasurements returns dates as yyyy-MM-dd strings', async () => {
    reply(rows([]));
    await repo.listMeasurements(null, 7);
    assert.match(calls[0].text, /CONVERT\(VARCHAR\(10\), b\.MeasureDate, 23\) AS MeasureDate/);
  });

  it('UC 2.51: listMeasurements returns an empty list when the member has no measurement', async () => {
    reply(rows([]));
    assert.deepEqual(await repo.listMeasurements(null, 7), []);
  });

  it('UC 2.51: listMeasurements rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.listMeasurements(null, 7), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findFirstMeasurement', () => {
  it('UC 2.50, 2.51: findFirstMeasurement returns the oldest measurement of the member', async () => {
    const row = measurementRow('2026-01-05');
    reply(rows([row]));
    const result = await repo.findFirstMeasurement(TX, 7);
    assert.deepEqual(result, row);
    assert.equal(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, { id: [sql.Int, 7] });
    assert.match(calls[0].text, /TOP \(1\)/);
    assert.match(calls[0].text, /ORDER BY x\.MeasureDate(?!\s+DESC)/);
  });

  it('UC 2.50, 2.51: findFirstMeasurement does not filter on a period', async () => {
    reply(rows([]));
    await repo.findFirstMeasurement(null, 7);
    assert.doesNotMatch(calls[0].text, /@from|@to/);
  });

  it('UC 2.50, 2.51: findFirstMeasurement returns null when the member has no measurement', async () => {
    reply(rows([]));
    assert.equal(await repo.findFirstMeasurement(null, 7), null);
  });

  it('UC 2.50, 2.51: findFirstMeasurement rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.findFirstMeasurement(null, 7), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findMeasurement', () => {
  it('UC 2.50: findMeasurement looks up the key member and date', async () => {
    const row = measurementRow('2026-11-15');
    reply(rows([row]));
    const result = await repo.findMeasurement(TX, 7, '2026-11-15');
    assert.deepEqual(result, row);
    assert.equal(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, { id: [sql.Int, 7], date: [sql.VarChar(10), '2026-11-15'] });
    assert.match(calls[0].text, /b\.MeasureDate = CAST\(@date AS DATE\)/);
  });

  it('UC 2.50: findMeasurement returns null when there is no measurement that day', async () => {
    reply(rows([]));
    assert.equal(await repo.findMeasurement(null, 7, '2026-11-16'), null);
  });

  it('UC 2.50: findMeasurement rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.findMeasurement(null, 7, '2026-11-15'), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('findTodayMeasurement', () => {
  it('UC 2.50: findTodayMeasurement uses the database date for today (BOD-02)', async () => {
    const row = measurementRow('2026-12-20');
    reply(rows([row]));
    const result = await repo.findTodayMeasurement(TX, 7);
    assert.deepEqual(result, row);
    assert.equal(calls[0].ex, TX);
    // Today comes from the database, never from a JavaScript date parameter.
    assert.deepEqual(calls[0].params, { id: [sql.Int, 7] });
    assert.match(calls[0].text, /b\.MeasureDate = CAST\(DATEADD\(HOUR, 7, GETUTCDATE\(\)\) AS DATE\)/);
  });

  it('UC 2.50: findTodayMeasurement returns null when the member has not been measured today', async () => {
    reply(rows([]));
    assert.equal(await repo.findTodayMeasurement(null, 7), null);
  });

  it('UC 2.50: findTodayMeasurement rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.findTodayMeasurement(null, 7), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('insertTodayMeasurement', () => {
  it('UC 2.50: insertTodayMeasurement maps the five values to Decimal(5,2) parameters', async () => {
    const row = measurementRow('2026-12-20');
    reply(rows([row]));
    const result = await repo.insertTodayMeasurement(TX, 7, {
      weight: 70.5,
      height: 172,
      waistSize: 80,
      bodyFatPercent: 18.2,
      muscleMass: 32.4,
    });
    assert.deepEqual(result, row);
    assert.equal(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, {
      id: [sql.Int, 7],
      weight: dec(70.5),
      height: dec(172),
      waist: dec(80),
      fat: dec(18.2),
      muscle: dec(32.4),
    });
  });

  it('UC 2.50: insertTodayMeasurement sends null for the values that are missing', async () => {
    reply(rows([measurementRow('2026-12-20')]));
    await repo.insertTodayMeasurement(null, 7, { weight: 70.5, height: null });
    assert.deepEqual(calls[0].params, {
      id: [sql.Int, 7],
      weight: dec(70.5),
      height: dec(null),
      waist: dec(null),
      fat: dec(null),
      muscle: dec(null),
    });
  });

  it('UC 2.50: insertTodayMeasurement keeps a zero value instead of null', async () => {
    reply(rows([measurementRow('2026-12-20')]));
    await repo.insertTodayMeasurement(null, 7, { weight: 70, bodyFatPercent: 0 });
    assert.deepEqual(calls[0].params.fat, dec(0));
  });

  it('UC 2.50: insertTodayMeasurement inserts on the database date and reads the row back', async () => {
    reply(rows([measurementRow('2026-12-20')]));
    await repo.insertTodayMeasurement(null, 7, { weight: 70 });
    assert.match(calls[0].text, /INSERT INTO dbo\.BODY_MEASUREMENT/);
    assert.match(calls[0].text, /VALUES \(@id, CAST\(DATEADD\(HOUR, 7, GETUTCDATE\(\)\) AS DATE\)/);
    assert.equal(calls[0].params.date, undefined);
  });

  it('UC 2.50: insertTodayMeasurement rejects a second measurement the same day with 409 DUPLICATE_VALUE (BOD-01)', async () => {
    reply(dbError(2627));
    await rejectsWith(repo.insertTodayMeasurement(null, 7, { weight: 70 }), 409, 'DUPLICATE_VALUE');
  });

  it('UC 2.50: insertTodayMeasurement keeps the SQL number 2627 on the error', async () => {
    reply(dbError(2627));
    await assert.rejects(repo.insertTodayMeasurement(null, 7, { weight: 70 }), (err) => err.dbNumber === 2627);
  });

  it('UC 2.50: insertTodayMeasurement rejects a check violation with 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(dbError(547));
    await rejectsWith(repo.insertTodayMeasurement(null, 7, { weight: 999 }), 409, 'BUSINESS_RULE_VIOLATION');
  });

  it('UC 2.50: insertTodayMeasurement rejects an unknown member with 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(dbError(547));
    await rejectsWith(repo.insertTodayMeasurement(null, 999, { weight: 70 }), 409, 'BUSINESS_RULE_VIOLATION');
  });
});

describe('updateMeasurement', () => {
  it('UC 2.50: updateMeasurement writes the five values for the key member and date', async () => {
    reply(affected(1));
    const result = await repo.updateMeasurement(TX, 7, '2026-11-15', {
      weight: 69,
      height: 172,
      waistSize: 79,
      bodyFatPercent: 17.5,
      muscleMass: 33,
    });
    assert.equal(result, 1);
    assert.equal(calls[0].ex, TX);
    assert.deepEqual(calls[0].params, {
      id: [sql.Int, 7],
      date: [sql.VarChar(10), '2026-11-15'],
      weight: dec(69),
      height: dec(172),
      waist: dec(79),
      fat: dec(17.5),
      muscle: dec(33),
    });
  });

  it('UC 2.50: updateMeasurement never changes the member or the date (BOD-05)', async () => {
    reply(affected(1));
    await repo.updateMeasurement(null, 7, '2026-11-15', { weight: 69 });
    const setClause = calls[0].text.split(/WHERE/)[0];
    assert.doesNotMatch(setClause, /MemberID\s*=/);
    assert.doesNotMatch(setClause, /MeasureDate\s*=/);
    assert.match(calls[0].text, /WHERE MemberID = @id AND MeasureDate = CAST\(@date AS DATE\)/);
  });

  it('UC 2.50: updateMeasurement sets a missing value to null', async () => {
    reply(affected(1));
    await repo.updateMeasurement(null, 7, '2026-11-15', { weight: 69 });
    assert.deepEqual(calls[0].params.height, dec(null));
    assert.deepEqual(calls[0].params.waist, dec(null));
    assert.deepEqual(calls[0].params.fat, dec(null));
    assert.deepEqual(calls[0].params.muscle, dec(null));
  });

  it('UC 2.50: updateMeasurement returns 0 when there is no measurement for that day', async () => {
    reply(affected(0));
    assert.equal(await repo.updateMeasurement(null, 7, '2026-11-16', { weight: 69 }), 0);
  });

  it('UC 2.50: updateMeasurement rejects a check violation with 409 BUSINESS_RULE_VIOLATION', async () => {
    reply(dbError(547));
    await rejectsWith(repo.updateMeasurement(null, 7, '2026-11-15', { weight: 999 }), 409, 'BUSINESS_RULE_VIOLATION');
  });

  it('UC 2.50: updateMeasurement rethrows a deadlock as 503 SERVICE_UNAVAILABLE', async () => {
    reply(dbError(1205));
    await rejectsWith(repo.updateMeasurement(null, 7, '2026-11-15', { weight: 69 }), 503, 'SERVICE_UNAVAILABLE');
  });
});
