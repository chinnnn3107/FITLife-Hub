'use strict';
// Unit tests of modules/booking/booking.controller.js (S5-18, SCRUM-149): each handler reads the request,
// calls the service with the right arguments and sends the answer of the API Contract.
const { assert, useFakes, restoreFakes } = require('../../helpers');
const { describe, it, afterEach } = require('node:test');
const bookingService = require('../../../src/modules/booking/booking.service');
const controller = require('../../../src/modules/booking/booking.controller');

const USER = { role: 'MEMBER', personId: 1 };

function fakeRes() {
  const res = { statusCode: 200, headers: {}, body: undefined, file: undefined, contentType: undefined };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  res.setHeader = (name, value) => { res.headers[name] = value; };
  res.type = (type) => { res.contentType = type; return res; };
  res.sendFile = (file) => { res.file = file; };
  return res;
}

/** Replaces one service function and records its arguments. */
function stub(name, result) {
  const seen = [];
  useFakes(bookingService, { [name]: async (...args) => { seen.push(args); return result; } });
  return seen;
}

afterEach(() => restoreFakes());

describe('booking controller', () => {
  it('listTrainers and listTimeSlots answer 200 { data }', async () => {
    const seen = stub('listTrainers', [{ trainerId: 4 }]);
    const res = fakeRes();
    await controller.listTrainers({ validatedQuery: { branchId: 1 } }, res);
    assert.deepEqual(seen[0], [{ branchId: 1 }]);
    assert.deepEqual(res.body, { data: [{ trainerId: 4 }] });
    stub('listTimeSlots', [{ timeSlotId: 1 }]);
    const res2 = fakeRes();
    await controller.listTimeSlots({}, res2);
    assert.equal(res2.statusCode, 200);
    assert.deepEqual(res2.body, { data: [{ timeSlotId: 1 }] });
  });

  it('availableSlots passes the package id, the query and the user', async () => {
    const seen = stub('availableSlots', { slots: [] });
    const res = fakeRes();
    await controller.availableSlots({ params: { purchasedPackageId: 17 }, validatedQuery: { date: '2026-12-21' }, user: USER }, res);
    assert.deepEqual(seen[0], [17, { date: '2026-12-21' }, USER]);
    assert.deepEqual(res.body, { data: { slots: [] } });
  });

  it('UC 2.11: book answers 201 with the Location of the new appointment', async () => {
    const seen = stub('book', { appointmentId: 10 });
    const res = fakeRes();
    const body = { purchasedPackageId: 17, workScheduleId: 84, timeSlotId: 3 };
    await controller.book({ body, user: USER, baseUrl: '/api/v1/pt-appointments' }, res);
    assert.deepEqual(seen[0], [body, USER]);
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.Location, '/api/v1/pt-appointments/10');
    assert.deepEqual(res.body, { data: { appointmentId: 10 } });
  });

  it('list, listRatings and listRequests answer 200 { data, meta }', async () => {
    const page = { data: [{ id: 1 }], meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 } };
    for (const name of ['list', 'listRatings', 'listRequests']) {
      const seen = stub(name, page);
      const res = fakeRes();
      await controller[name]({ validatedQuery: { page: 1, pageSize: 20 }, user: USER }, res);
      assert.deepEqual(seen[0], [{ page: 1, pageSize: 20 }, USER], name);
      assert.deepEqual(res.body, { data: page.data, meta: page.meta }, name);
      restoreFakes();
    }
  });

  it('get, cancel and closeRequest pass the id and the user', async () => {
    for (const [name, param] of [['get', 'appointmentId'], ['cancel', 'appointmentId'], ['closeRequest', 'requestId']]) {
      const seen = stub(name, { ok: name });
      const res = fakeRes();
      await controller[name]({ params: { [param]: 10 }, user: USER }, res);
      assert.deepEqual(seen[0], [10, USER], name);
      assert.deepEqual(res.body, { data: { ok: name } });
      restoreFakes();
    }
  });

  it('UC 2.13: recordAbsence passes the absent party', async () => {
    const seen = stub('recordAbsence', {});
    await controller.recordAbsence({ params: { appointmentId: 10 }, body: { absentParty: 'PT' }, user: USER }, fakeRes());
    assert.deepEqual(seen[0], [10, 'PT', USER]);
  });

  it('UC 2.17: complete passes the note', async () => {
    const seen = stub('complete', {});
    await controller.complete({ params: { appointmentId: 10 }, body: { note: 'ok' }, user: USER }, fakeRes());
    assert.deepEqual(seen[0], [10, 'ok', USER]);
  });

  it('UC 2.18: rate answers 201', async () => {
    const seen = stub('rate', { appointmentId: 10, rating: 5 });
    const res = fakeRes();
    await controller.rate({ params: { appointmentId: 10 }, body: { rating: 5 }, user: USER }, res);
    assert.deepEqual(seen[0], [10, 5, USER]);
    assert.equal(res.statusCode, 201);
  });

  it('UC 2.47: createRequest answers 201 with the Location of the request', async () => {
    stub('createRequest', { requestId: 7 });
    const res = fakeRes();
    await controller.createRequest({ body: {}, user: USER, baseUrl: '/api/v1/pt-booking-requests' }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.Location, '/api/v1/pt-booking-requests/7');
  });

  it('UC 2.49: getTrainingPlan and uploadTrainingPlan answer 200; upload passes the file', async () => {
    stub('getTrainingPlan', { planUrl: null, sessionNotes: [] });
    const res = fakeRes();
    await controller.getTrainingPlan({ params: { purchasedPackageId: 17 }, user: USER }, res);
    assert.deepEqual(res.body, { data: { planUrl: null, sessionNotes: [] } });
    const file = { buffer: Buffer.from('%PDF-') };
    const seen = stub('uploadTrainingPlan', { planUrl: '/x' });
    await controller.uploadTrainingPlan({ params: { purchasedPackageId: 17 }, file, user: USER }, fakeRes());
    assert.deepEqual(seen[0], [17, file, USER]);
  });

  it('UC 2.49: downloadTrainingPlan sends the PDF privately, never cached', async () => {
    stub('getTrainingPlanFile', '/private/plans/a.pdf');
    const res = fakeRes();
    await controller.downloadTrainingPlan({ params: { purchasedPackageId: 17 }, user: USER }, res);
    assert.equal(res.contentType, 'application/pdf');
    assert.equal(res.headers['Cache-Control'], 'private, no-store');
    assert.equal(res.file, '/private/plans/a.pdf');
  });
});
