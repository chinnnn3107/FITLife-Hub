// UC 2.24 Manage time slots and work shifts (S4-06A, TC-UC2.24-01 to 09).
// The test slots (22:00, 05:00, 04:00) and shifts (start 22:00) are deleted before and after the spec,
// so the seed slots and shifts stay as they are and the spec can be run again.
describe('UC 2.24 Manage time slots and work shifts', () => {
  const TEST_SLOT_STARTS = ['22:00', '05:00', '04:00'];

  function localDate(daysFromToday) {
    const date = new Date();
    date.setDate(date.getDate() + daysFromToday);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  function listSlots() {
    return cy.apiAs('admin', { url: '/time-slots' }).then((res) => {
      expect(res.status).to.eq(200);
      return res.body.data;
    });
  }

  function listShifts() {
    return cy.apiAs('admin', { url: '/work-shifts' }).then((res) => {
      expect(res.status).to.eq(200);
      return res.body.data;
    });
  }

  function findByStart(list, startTime) {
    for (const item of list) {
      if (item.startTime === startTime) {
        return item;
      }
    }
    return null;
  }

  function cleanUp() {
    listShifts().then((shifts) => {
      for (const shift of shifts) {
        if (shift.startTime === '22:00') {
          cy.apiAs('admin', { method: 'DELETE', url: `/work-shifts/${shift.shiftId}` });
        }
      }
    });
    listSlots().then((slots) => {
      for (const slot of slots) {
        if (TEST_SLOT_STARTS.includes(slot.startTime)) {
          cy.apiAs('admin', { method: 'DELETE', url: `/time-slots/${slot.timeSlotId}` });
        }
      }
    });
  }

  // The shift "Night" needs 22:00 and 23:00 to be slot boundaries: the slot 22:00-23:00 must exist.
  function makeSlot2200() {
    listSlots().then((slots) => {
      if (!findByStart(slots, '22:00')) {
        cy.apiAs('admin', { method: 'POST', url: '/time-slots', body: { startTime: '22:00', endTime: '23:00' } })
          .its('status')
          .should('eq', 201);
      }
    });
  }

  function makeNightShift() {
    makeSlot2200();
    return listShifts().then((shifts) => {
      let night = findByStart(shifts, '22:00');
      if (night) {
        return night;
      }
      const body = { shiftName: 'Night', startTime: '22:00', endTime: '23:00' };
      return cy.apiAs('admin', { method: 'POST', url: '/work-shifts', body }).then((res) => {
        expect(res.status).to.eq(201);
        night = res.body.data;
        return night;
      });
    });
  }

  // The message of the error and of each field error.
  function messagesOf(error) {
    const messages = [error.message];
    for (const detail of error.details || []) {
      messages.push(detail.message);
    }
    return messages;
  }

  function postSlot(startTime, endTime) {
    return cy.apiAs('admin', { method: 'POST', url: '/time-slots', body: { startTime, endTime } });
  }

  function postShift(shiftName, startTime, endTime) {
    return cy.apiAs('admin', { method: 'POST', url: '/work-shifts', body: { shiftName, startTime, endTime } });
  }

  before(() => {
    cleanUp();
  });

  after(() => {
    cleanUp();
  });

  it('ST-UC2.24-01 (TC-UC2.24-01) the Admin sees the slots and shifts and adds the slot 22:00-23:00', () => {
    cleanUp();
    cy.loginAs('admin');
    cy.setLanguage('en');
    cy.intercept('POST', '**/api/v1/time-slots').as('createSlot');
    cy.visit('/pages/management/time-slots.html');
    cy.get('#slots tbody tr').should('have.length', 16);
    cy.contains('#slots tbody tr', '06:00 – 07:00').should('exist');
    cy.contains('#slots tbody tr', '21:00 – 22:00').should('exist');
    cy.contains('#slots tbody tr', '17:00 – 18:00').should('contain', 'In use').and('contain', 'Locked');

    listShifts().then((shifts) => {
      expect(findByStart(shifts, '06:00')).to.include({ shiftName: 'Ca sáng', endTime: '12:00' });
      expect(findByStart(shifts, '12:00')).to.include({ shiftName: 'Ca chiều', endTime: '17:00' });
      expect(findByStart(shifts, '17:00')).to.include({ shiftName: 'Ca tối', endTime: '22:00' });
    });

    cy.get('#new-slot').click();
    cy.get('dialog[open] input[name="startTime"]').type('22:00');
    cy.contains('dialog[open] button', 'Save').click();
    cy.wait('@createSlot').then(({ request, response }) => {
      expect(request.body).to.deep.eq({ startTime: '22:00', endTime: '23:00' });
      expect(response.statusCode).to.eq(201);
      expect(response.body.data).to.include({ startTime: '22:00', endTime: '23:00', isUsed: false });
    });
    cy.get('.toast').should('contain', 'Time slot saved.');
    cy.contains('#slots tbody tr', '22:00 – 23:00').should('contain', 'Not used');
    cy.get('#slots tbody tr').should('have.length', 17);
  });

  it('ST-UC2.24-02 (TC-UC2.24-02) a duplicate, overlapping or wrong slot is refused', () => {
    cy.loginAs('admin');
    cy.setLanguage('en');
    cy.intercept('POST', '**/api/v1/time-slots').as('createSlot');
    listSlots().then((before) => {
      cy.visit('/pages/management/time-slots.html');
      cy.get('#new-slot').click();
      cy.get('dialog[open] input[name="startTime"]').type('09:00');
      cy.contains('dialog[open] button', 'Save').click();
      cy.wait('@createSlot').its('response.statusCode').should('eq', 409);
      cy.get('.toast').should('contain', 'Another time slot starts at this time.');

      postSlot('09:00', '10:00').then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('DUPLICATE_VALUE');
        expect(messagesOf(res.body.error)).to.include('Another time slot starts at this time.');
      });
      postSlot('09:30', '10:30').then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('TIME_SLOT_OVERLAP');
      });
      postSlot('10:00', '09:00').then((res) => {
        expect(res.status).to.eq(422);
        expect(messagesOf(res.body.error)).to.include('The start time must be before the end time.');
      });
      postSlot('22:00', '22:30').then((res) => {
        expect(res.status).to.eq(422);
        expect(messagesOf(res.body.error)).to.include('A time slot lasts exactly one hour (OCC-01).');
      });
      postSlot('', '').then((res) => {
        expect(res.status).to.eq(422);
        expect(res.body.error.code).to.eq('VALIDATION_ERROR');
      });
      listSlots().its('length').should('eq', before.length);
    });
  });

  it('ST-UC2.24-03 (TC-UC2.24-03) a used slot cannot be changed or deleted', () => {
    cy.apiAs('admin', { method: 'PATCH', url: '/time-slots/12', body: { startTime: '17:00', endTime: '18:30' } }).then((res) => {
      expect(res.status).to.eq(409);
      expect(res.body.error.code).to.eq('IN_USE');
    });
    cy.apiAs('admin', { method: 'DELETE', url: '/time-slots/12' }).then((res) => {
      expect(res.status).to.eq(409);
      expect(res.body.error.code).to.eq('IN_USE');
    });
    listSlots().then((slots) => {
      expect(findByStart(slots, '17:00')).to.include({ timeSlotId: 12, startTime: '17:00', endTime: '18:00', isUsed: true });
    });
  });

  it('ST-UC2.24-04 (TC-UC2.24-04) an unused slot is changed and deleted', () => {
    cleanUp();
    listSlots().then((before) => {
      postSlot('05:00', '06:00').then((created) => {
        expect(created.status).to.eq(201);
        const id = created.body.data.timeSlotId;
        cy.apiAs('admin', { method: 'PATCH', url: `/time-slots/${id}`, body: { startTime: '04:00', endTime: '05:00' } }).then((res) => {
          expect(res.status).to.eq(200);
          expect(res.body.data).to.include({ timeSlotId: id, startTime: '04:00', endTime: '05:00' });
        });
        cy.apiAs('admin', { method: 'DELETE', url: `/time-slots/${id}` }).its('status').should('eq', 204);
        listSlots().then((after) => {
          expect(after).to.deep.eq(before);
        });
      });
    });
  });

  it('ST-UC2.24-05 (TC-UC2.24-05) the Admin creates the shift Night 22:00-23:00', () => {
    cleanUp();
    makeSlot2200();
    cy.loginAs('admin');
    cy.setLanguage('en');
    cy.intercept('POST', '**/api/v1/work-shifts').as('createShift');
    cy.visit('/pages/management/schedule.html');
    cy.get('#new-shift').click();
    cy.get('dialog[open] input[name="shiftName"]').type('Night');
    cy.get('dialog[open] input[name="startTime"]').clear().type('22:00');
    cy.get('dialog[open] input[name="endTime"]').clear().type('23:00');
    cy.contains('dialog[open] button', 'Create shift').click();
    cy.wait('@createShift').then(({ response }) => {
      expect(response.statusCode).to.eq(201);
      expect(response.body.data).to.include({ shiftName: 'Night', startTime: '22:00', endTime: '23:00', isUsed: false });
    });
    cy.get('.toast').should('contain', 'Shift created.');
    cy.contains('#shifts tbody tr', 'Night').should('contain', '22:00').and('contain', 'Unused');
  });

  it('ST-UC2.24-06 (TC-UC2.24-06) a duplicate, overlapping or wrong shift is refused', () => {
    listShifts().then((before) => {
      postShift('Lunch', '11:00', '13:00').then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('SHIFT_OVERLAP');
      });
      postShift('Early', '05:30', '06:00').then((res) => {
        expect(res.status).to.eq(422);
        expect(res.body.error.code).to.eq('SHIFT_NOT_ON_SLOT_BOUNDARY');
      });
      postShift('Late', '23:00', '22:00').then((res) => {
        expect(res.status).to.eq(422);
        expect(res.body.error.code).to.eq('VALIDATION_ERROR');
      });
      listShifts().then((after) => {
        expect(after).to.deep.eq(before);
      });
      // Last, so the cases above are checked even when this one fails (05:00 is also not a slot boundary).
      postShift('Ca sáng', '05:00', '06:00').then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('DUPLICATE_VALUE');
      });
    });
  });

  it('ST-UC2.24-07 (TC-UC2.24-07) a used shift cannot be changed or deleted', () => {
    listShifts().then((before) => {
      cy.apiAs('admin', { method: 'PATCH', url: '/work-shifts/1', body: { startTime: '06:00', endTime: '11:00' } }).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('IN_USE');
      });
      cy.apiAs('admin', { method: 'DELETE', url: '/work-shifts/3' }).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('IN_USE');
      });
      listShifts().then((after) => {
        expect(after).to.deep.eq(before);
      });
    });
  });

  it('ST-UC2.24-08 (TC-UC2.24-08) a shift outside the opening hours cannot be scheduled', () => {
    const tomorrow = localDate(1);
    makeNightShift().then((night) => {
      const body = { employeeId: 2, workDate: tomorrow, shiftIds: [night.shiftId] };
      cy.apiAs('branchManager', { method: 'POST', url: '/work-schedules', body }).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('SHIFT_OUTSIDE_HOURS');
      });
      cy.apiAs('admin', { url: `/work-schedules?employeeId=2&from=${tomorrow}&to=${tomorrow}` }).then((res) => {
        for (const item of res.body.data) {
          expect(item.shift.shiftId, 'no Night schedule').not.to.eq(night.shiftId);
        }
      });
    });
  });

  it('ST-UC2.24-09 (TC-UC2.24-09) only the Admin manages slots and shifts', () => {
    cy.loginAs('branchManager');
    cy.visit('/pages/management/time-slots.html');
    cy.get('#slots tbody tr').should('have.length.at.least', 16);
    cy.get('#new-slot').should('not.be.visible');
    cy.get('#slots button').should('not.exist');
    cy.visit('/pages/management/schedule.html');
    cy.get('#shifts-card').should('not.be.visible');

    listSlots().then((before) => {
      for (const role of ['branchManager', 'receptionist']) {
        cy.apiAs(role, { url: '/time-slots' }).its('status').should('eq', 200);
        cy.apiAs(role, { url: '/work-shifts' }).its('status').should('eq', 200);
        cy.apiAs(role, { method: 'POST', url: '/time-slots', body: { startTime: '05:00', endTime: '06:00' } }).then((res) => {
          expect(res.status, `${role} POST /time-slots`).to.eq(403);
        });
        const shift = { shiftName: 'Early', startTime: '06:00', endTime: '07:00' };
        cy.apiAs(role, { method: 'POST', url: '/work-shifts', body: shift }).then((res) => {
          expect(res.status, `${role} POST /work-shifts`).to.eq(403);
        });
      }
      listSlots().its('length').should('eq', before.length);
    });
  });
});
