// UC 2.37 Terminate employment (S4-06A, TC-UC2.37-01 to 07).
// Only new employees (cy.newStaff, cy.bookedPtSession) are terminated, so the spec can be run again.
// A new assignment starts today, so the termination date is tomorrow (it must come after the start).
describe('UC 2.37 Terminate employment', () => {
  const PASSWORD = 'Start2026a';

  function localDate(daysFromToday) {
    const date = new Date();
    date.setDate(date.getDate() + daysFromToday);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  const tomorrow = localDate(1);

  function terminate(role, id, body) {
    return cy.apiAs(role, { method: 'POST', url: `/employees/${id}/terminate`, body });
  }

  function employeeOf(id) {
    return cy.apiAs('admin', { url: `/employees/${id}` }).then((res) => {
      expect(res.status).to.eq(200);
      return res.body.data;
    });
  }

  function openStaff() {
    cy.loginAs('admin');
    cy.setLanguage('en');
    cy.intercept('GET', '**/api/v1/branches*').as('branches');
    cy.visit('/pages/management/staff.html');
    cy.wait('@branches');
    cy.waitForLoading();
  }

  function rowOf(name) {
    return cy.contains('#employees tbody tr', name);
  }

  it('ST-UC2.37-01 (TC-UC2.37-01) the Admin terminates a PT; schedules and booked sessions are cancelled', () => {
    cy.waitForLoginLimit(4);
    cy.bookedPtSession().then((booked) => {
      openStaff();
      cy.intercept('POST', '**/api/v1/employees/*/terminate').as('terminate');
      rowOf(booked.trainer.fullName).contains('button', 'Terminate').click();
      cy.get('dialog[open]').should('contain', 'FITLife Thảo Điền');
      cy.get('dialog[open] input[name="terminationDate"]').clear().type(tomorrow);
      cy.contains('dialog[open] button', 'Confirm termination').click();
      cy.wait('@terminate').then(({ request, response }) => {
        expect(request.body).to.deep.eq({ terminationDate: tomorrow });
        expect(response.statusCode).to.eq(200);
        expect(response.body.data).to.include({
          employeeId: booked.trainer.employeeId,
          status: 'LEFT',
          terminationDate: tomorrow,
          accountStatus: 'DISABLED',
          cancelledSchedules: 1,
          cancelledAppointments: 1,
          returnedSessions: 1,
        });
        expect(response.body.data.endedAssignment.endDate).to.eq(tomorrow);
      });
      cy.get('.toast').should('contain', 'terminated');
      rowOf(booked.trainer.fullName).should('contain', 'Left').and('contain', 'History only');

      employeeOf(booked.trainer.employeeId).should('include', { status: 'LEFT', accountStatus: 'DISABLED' });
      cy.apiAs('admin', { url: `/work-schedules?employeeId=${booked.trainer.employeeId}` }).then((res) => {
        expect(res.body.data).to.have.length(1);
        expect(res.body.data[0].status).to.eq('CANCELLED');
      });
      cy.apiWith(booked.memberToken, { url: `/pt-appointments/${booked.appointmentId}` }).then((res) => {
        expect(res.body.data.status).to.eq('CANCELLED');
        expect(res.body.data.cancelledBy).to.eq('SYSTEM');
        expect(res.body.data.remainingSessions, 'the session is returned').to.eq(10);
      });
    });
  });

  it('ST-UC2.37-02 (TC-UC2.37-02) a terminated employee is stopped everywhere; the history is kept', () => {
    cy.waitForLoginLimit(5);
    cy.newStaff().then((employee) => {
      cy.setPasswordByResetLink(employee.email, PASSWORD);
      cy.tokenOf(employee.email, PASSWORD).then((token) => {
        cy.apiWith(token, { url: '/employees/me' }).its('status').should('eq', 200);
        terminate('admin', employee.employeeId, { terminationDate: tomorrow }).its('status').should('eq', 200);

        cy.apiWith(token, { url: '/employees/me' }).then((res) => {
          expect(res.status).to.eq(401);
          expect(res.body.error.code).to.eq('SESSION_REVOKED');
        });
      });
      cy.request({ method: 'POST', url: '/api/v1/auth/login', body: { email: employee.email, password: PASSWORD }, failOnStatusCode: false }).then((res) => {
        expect(res.status).to.eq(403);
        expect(res.body.error.code).to.eq('ACCOUNT_DISABLED');
      });
      const body = { employeeId: employee.employeeId, workDate: localDate(2), shiftIds: [1] };
      cy.apiAs('branchManager', { method: 'POST', url: '/work-schedules', body }).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('EMPLOYEE_LEFT');
      });
      cy.apiAs('admin', { url: `/employees/${employee.employeeId}/branch-assignments` }).then((res) => {
        expect(res.body.data).to.have.length(1);
        expect(res.body.data[0]).to.include({ startDate: localDate(0), endDate: tomorrow });
      });
    });
  });

  it('ST-UC2.37-03 (TC-UC2.37-03) an Instructor with upcoming group sessions is terminated only after they are resolved', () => {
    cy.newStaff({ role: 'INSTRUCTOR' }).then((instructor) => {
      const session = { groupClassId: 1, sessionDate: localDate(2), timeSlotId: 4, instructorId: instructor.employeeId, capacity: 10 };
      cy.apiAs('admin', { method: 'POST', url: '/group-sessions', body: session }).then((created) => {
        expect(created.status, 'group session of the new Instructor').to.eq(201);
        const sessionId = created.body.data.groupSessionId;
        terminate('admin', instructor.employeeId, { terminationDate: tomorrow }).then((res) => {
          expect(res.status).to.eq(409);
          expect(res.body.error.code).to.eq('GROUP_SESSIONS_NOT_RESOLVED');
          expect(res.body.error.details).to.deep.eq([{ field: 'groupSessionId', code: 'NOT_RESOLVED', message: String(sessionId) }]);
        });
        employeeOf(instructor.employeeId).its('status').should('eq', 'WORKING');

        cy.apiAs('admin', { method: 'POST', url: `/group-sessions/${sessionId}/cancel` }).its('status').should('eq', 200);
        terminate('admin', instructor.employeeId, { terminationDate: tomorrow }).then((res) => {
          expect(res.status).to.eq(200);
          expect(res.body.data.status).to.eq('LEFT');
        });
      });
    });
  });

  it('ST-UC2.37-04 (TC-UC2.37-04) an employee who has left cannot be terminated again', () => {
    openStaff();
    rowOf('Phạm Thanh Tùng').should('contain', 'History only');
    rowOf('Phạm Thanh Tùng').find('button').should('not.exist');
    employeeOf(8).then((before) => {
      terminate('admin', 8, { terminationDate: tomorrow }).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('ALREADY_TERMINATED');
      });
      employeeOf(8).should('deep.eq', before);
    });
  });

  it('ST-UC2.37-05 (TC-UC2.37-05) cancelling the dialog sends no request', () => {
    openStaff();
    cy.intercept('POST', '**/api/v1/employees/*/terminate').as('terminate');
    rowOf('Đỗ Minh Khoa').contains('button', 'Terminate').click();
    cy.get('dialog[open]').should('contain', 'FITLife Thảo Điền');
    cy.get('dialog[open] input[name="terminationDate"]').should('have.value', localDate(0));
    cy.contains('dialog[open] button', 'Cancel').click();
    cy.get('dialog[open]').should('not.exist');
    cy.get('@terminate.all').should('have.length', 0);
    employeeOf(5).should('include', { status: 'WORKING', accountStatus: 'ACTIVE' });
  });

  it('ST-UC2.37-06 (TC-UC2.37-06) an empty or wrong termination date is refused', () => {
    // On the page the date is required: the dialog does not send the form.
    openStaff();
    cy.intercept('POST', '**/api/v1/employees/*/terminate').as('terminate');
    rowOf('Đỗ Minh Khoa').contains('button', 'Terminate').click();
    cy.get('dialog[open] input[name="terminationDate"]').clear();
    cy.contains('dialog[open] button', 'Confirm termination').click();
    cy.get('dialog[open] input[name="terminationDate"]').then((input) => {
      expect(input[0].validity.valueMissing).to.eq(true);
    });
    cy.contains('dialog[open] button', 'Cancel').click();
    cy.get('@terminate.all').should('have.length', 0);

    cy.newStaff().then((employee) => {
      for (const body of [{ terminationDate: '' }, { terminationDate: '2026-02-30' }, {}]) {
        terminate('admin', employee.employeeId, body).then((res) => {
          expect(res.status, JSON.stringify(body)).to.eq(422);
          expect(res.body.error.code).to.eq('VALIDATION_ERROR');
          expect(res.body.error.details[0].field).to.eq('terminationDate');
        });
      }
      employeeOf(employee.employeeId).its('status').should('eq', 'WORKING');
    });
  });

  it('ST-UC2.37-07 (TC-UC2.37-07) only the Admin terminates employees', () => {
    for (const role of ['branchManager', 'receptionist']) {
      terminate(role, 5, { terminationDate: tomorrow }).then((res) => {
        expect(res.status, role).to.eq(403);
        expect(res.body.error.code).to.eq('FORBIDDEN');
      });
    }
    cy.request({ method: 'POST', url: '/api/v1/employees/5/terminate', body: { terminationDate: tomorrow }, failOnStatusCode: false })
      .its('status')
      .should('eq', 401);
    employeeOf(5).should('include', { status: 'WORKING', accountStatus: 'ACTIVE' });
  });
});
