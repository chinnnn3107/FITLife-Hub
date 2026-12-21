// UC 2.26 Schedule employees (S4-06A, TC-UC2.26-01 to 08).
// Each test schedules its own new employee (cy.newStaff) two or more days from today, so it can be run again.
// TC-UC2.26-04 adds the slot 22:00-23:00 and the shift "Night" and deletes them again.
describe('UC 2.26 Schedule employees', () => {
  function localDate(daysFromToday) {
    const date = new Date();
    date.setDate(date.getDate() + daysFromToday);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  const workDate = localDate(2);

  function schedule(role, body) {
    return cy.apiAs(role, { method: 'POST', url: '/work-schedules', body });
  }

  function schedulesOf(employeeId) {
    return cy.apiAs('admin', { url: `/work-schedules?employeeId=${employeeId}&from=${workDate}&to=${workDate}` }).then((res) => {
      expect(res.status).to.eq(200);
      return res.body.data;
    });
  }

  function fieldsOf(error) {
    const fields = [];
    for (const detail of error.details || []) {
      fields.push(detail.field);
    }
    return fields;
  }

  function deleteNightShift() {
    cy.apiAs('admin', { url: '/work-shifts' }).then((res) => {
      for (const shift of res.body.data) {
        if (shift.startTime === '22:00') {
          cy.apiAs('admin', { method: 'DELETE', url: `/work-shifts/${shift.shiftId}` });
        }
      }
    });
    cy.apiAs('admin', { url: '/time-slots' }).then((res) => {
      for (const slot of res.body.data) {
        if (slot.startTime === '22:00') {
          cy.apiAs('admin', { method: 'DELETE', url: `/time-slots/${slot.timeSlotId}` });
        }
      }
    });
  }

  after(() => {
    deleteNightShift();
  });

  it('ST-UC2.26-01 (TC-UC2.26-01) the Branch Manager gives an employee two shifts', () => {
    cy.newStaff().then((employee) => {
      cy.loginAs('branchManager');
      cy.setLanguage('en');
      cy.intercept('POST', '**/api/v1/work-schedules').as('createSchedules');
      cy.visit('/pages/management/schedule.html');
      cy.waitForLoading();
      // Only the Receptionists and PTs of branch 1.
      cy.get('#schedules').should('contain', 'Võ Ngọc Lan').and('contain', 'Lê Thu Hà').and('contain', 'Đỗ Minh Khoa');
      cy.get('#schedules').should('contain', employee.fullName);
      cy.get('#schedules').should('not.contain', 'Trần Quốc Bảo').and('not.contain', 'Huỳnh Mai Chi').and('not.contain', 'Nguyễn Hoàng Nam');
      cy.get('#schedules').should('not.contain', 'Phạm Đức Huy');

      cy.get('#new-schedule').click();
      cy.get('#ws-employee').select(String(employee.employeeId));
      cy.get('#ws-date').clear().type(workDate);
      cy.get('dialog[open] input[type="checkbox"][value="2"]').check();
      cy.get('dialog[open] input[type="checkbox"][value="3"]').check();
      cy.contains('dialog[open] button', 'Confirm schedule').click();
      cy.wait('@createSchedules').then(({ request, response }) => {
        expect(request.body).to.deep.eq({ employeeId: employee.employeeId, workDate, shiftIds: [2, 3] });
        expect(response.statusCode).to.eq(201);
        expect(response.body.data).to.have.length(2);
        for (const item of response.body.data) {
          expect(item.status).to.eq('SCHEDULED');
          expect(item.workDate).to.eq(workDate);
          expect(item.branch.branchId).to.eq(1);
        }
      });
      cy.get('.toast').should('contain', '2 work schedules created.');
      schedulesOf(employee.employeeId).should('have.length', 2);
    });
  });

  it('ST-UC2.26-02 (TC-UC2.26-02) the same shift twice on one day is refused', () => {
    cy.newStaff().then((employee) => {
      const body = { employeeId: employee.employeeId, workDate, shiftIds: [1] };
      schedule('branchManager', body).its('status').should('eq', 201);
      schedule('branchManager', body).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('SCHEDULE_CONFLICT');
      });
      schedulesOf(employee.employeeId).should('have.length', 1);
    });
  });

  it('ST-UC2.26-03 (TC-UC2.26-03) an employee of another branch, an Instructor or a left employee cannot be scheduled', () => {
    const cases = [
      { employeeId: 3, status: 403, code: 'BRANCH_SCOPE_VIOLATION' }, // Phạm Đức Huy, PT of branch 2
      { employeeId: 11, status: 422, code: 'EMPLOYEE_NOT_SCHEDULABLE' }, // Huỳnh Mai Chi, Instructor
      { employeeId: 8, status: 409, code: 'EMPLOYEE_LEFT' }, // Phạm Thanh Tùng, left
    ];
    for (const item of cases) {
      schedulesOf(item.employeeId).then((before) => {
        schedule('branchManager', { employeeId: item.employeeId, workDate, shiftIds: [1] }).then((res) => {
          expect(res.status, `employee ${item.employeeId}`).to.eq(item.status);
          expect(res.body.error.code).to.eq(item.code);
        });
        schedulesOf(item.employeeId).should('have.length', before.length);
      });
    }
  });

  it('ST-UC2.26-04 (TC-UC2.26-04) a shift outside the opening hours, no shift or no date is refused', () => {
    deleteNightShift();
    cy.apiAs('admin', { method: 'POST', url: '/time-slots', body: { startTime: '22:00', endTime: '23:00' } }).its('status').should('eq', 201);
    cy.apiAs('admin', { method: 'POST', url: '/work-shifts', body: { shiftName: 'Night', startTime: '22:00', endTime: '23:00' } }).then((night) => {
      expect(night.status).to.eq(201);
      cy.newStaff().then((employee) => {
        schedule('branchManager', { employeeId: employee.employeeId, workDate, shiftIds: [night.body.data.shiftId] }).then((res) => {
          expect(res.status).to.eq(409);
          expect(res.body.error.code).to.eq('SHIFT_OUTSIDE_HOURS');
        });
        schedule('branchManager', { employeeId: employee.employeeId, workDate, shiftIds: [] }).then((res) => {
          expect(res.status).to.eq(422);
          expect(fieldsOf(res.body.error)).to.include('shiftIds');
        });
        schedule('branchManager', { employeeId: employee.employeeId, shiftIds: [1] }).then((res) => {
          expect(res.status).to.eq(422);
          expect(fieldsOf(res.body.error)).to.include('workDate');
        });
        schedulesOf(employee.employeeId).should('have.length', 0);
      });
    });
    deleteNightShift();
  });

  it('ST-UC2.26-05 (TC-UC2.26-05) cancelling a schedule cancels its booked PT session and returns it', () => {
    cy.waitForLoginLimit(4);
    cy.bookedPtSession().then((booked) => {
      cy.apiAs('branchManager', { method: 'POST', url: `/work-schedules/${booked.workScheduleId}/cancel` }).then((res) => {
        expect(res.status).to.eq(200);
        expect(res.body.data).to.include({
          workScheduleId: booked.workScheduleId,
          status: 'CANCELLED',
          cancelledAppointments: 1,
          returnedSessions: 1,
        });
      });
      cy.apiWith(booked.memberToken, { url: `/pt-appointments/${booked.appointmentId}` }).then((res) => {
        expect(res.status).to.eq(200);
        expect(res.body.data.status).to.eq('CANCELLED');
        expect(res.body.data.cancelledBy).to.eq('SYSTEM');
        expect(res.body.data.remainingSessions, 'the session is returned').to.eq(10);
      });
    });
  });

  it('ST-UC2.26-06 (TC-UC2.26-06) a cancelled schedule cannot be cancelled again', () => {
    cy.newStaff().then((employee) => {
      schedule('branchManager', { employeeId: employee.employeeId, workDate, shiftIds: [1] }).then((created) => {
        const id = created.body.data[0].workScheduleId;
        cy.apiAs('branchManager', { method: 'POST', url: `/work-schedules/${id}/cancel` }).its('status').should('eq', 200);
        cy.apiAs('branchManager', { method: 'POST', url: `/work-schedules/${id}/cancel` }).then((res) => {
          expect(res.status).to.eq(409);
          expect(res.body.error.code).to.eq('SCHEDULE_STATE_INVALID');
        });
        schedulesOf(employee.employeeId).then((list) => {
          expect(list).to.have.length(1);
          expect(list[0].status).to.eq('CANCELLED');
        });
      });
    });
  });

  it('ST-UC2.26-07 (TC-UC2.26-07) a Branch Manager cannot change the schedules of another branch', () => {
    cy.newStaff().then((employee) => {
      schedule('branchManager2', { employeeId: employee.employeeId, workDate, shiftIds: [2] }).then((res) => {
        expect(res.status).to.eq(403);
        expect(res.body.error.code).to.eq('BRANCH_SCOPE_VIOLATION');
      });
      schedule('branchManager', { employeeId: employee.employeeId, workDate, shiftIds: [1] }).then((created) => {
        const id = created.body.data[0].workScheduleId;
        cy.apiAs('branchManager2', { method: 'POST', url: `/work-schedules/${id}/cancel` }).then((res) => {
          expect(res.status).to.eq(403);
        });
      });
      schedulesOf(employee.employeeId).then((list) => {
        expect(list).to.have.length(1);
        expect(list[0].status).to.eq('SCHEDULED');
      });
    });
  });

  it('ST-UC2.26-08 (TC-UC2.26-08) Receptionists, PTs, Members and guests cannot schedule employees', () => {
    const body = { employeeId: 2, workDate, shiftIds: [1] };
    schedulesOf(2).then((before) => {
      for (const role of ['receptionist', 'pt', 'member']) {
        schedule(role, body).then((res) => {
          expect(res.status, role).to.eq(403);
          expect(res.body.error.code).to.eq('FORBIDDEN');
        });
      }
      cy.request({ method: 'POST', url: '/api/v1/work-schedules', body, failOnStatusCode: false }).its('status').should('eq', 401);
      schedulesOf(2).should('have.length', before.length);
    });
  });
});
