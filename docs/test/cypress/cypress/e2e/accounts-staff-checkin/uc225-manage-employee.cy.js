// UC 2.25 Manage employee profile and branch assignment (S4-06A, TC-UC2.25-01 to 09).
// Changes are made on new employees (cy.newStaff), so the seed stays as it is and the spec can be run again.
// The refused changes (409, 403) use seed employees: nothing is saved for them.
describe('UC 2.25 Manage employee profile and branch assignment', () => {
  const PASSWORD = 'Start2026a';

  function localDate(daysFromToday) {
    const date = new Date();
    date.setDate(date.getDate() + daysFromToday);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  function employeeOf(id) {
    return cy.apiAs('admin', { url: `/employees/${id}` }).then((res) => {
      expect(res.status).to.eq(200);
      return res.body.data;
    });
  }

  function historyOf(id) {
    return cy.apiAs('admin', { url: `/employees/${id}/branch-assignments` }).then((res) => {
      expect(res.status).to.eq(200);
      return res.body.data;
    });
  }

  function transfer(id, branchId, startDate) {
    return cy.apiAs('admin', { method: 'POST', url: `/employees/${id}/branch-assignments`, body: { branchId, startDate } });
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

  it('ST-UC2.25-01 (TC-UC2.25-01) the roster shows the current branch and the history keeps every assignment', () => {
    openStaff();
    rowOf('Phạm Đức Huy').should('contain', 'Personal Trainer').and('contain', 'FITLife Phú Nhuận');
    rowOf('Võ Ngọc Lan').should('contain', 'Receptionist').and('contain', 'FITLife Thảo Điền');
    historyOf(3).then((history) => {
      expect(history).to.have.length(2);
      // Newest first. The end date of the old assignment is the start of the new one (the end is exclusive).
      expect(history[0].branch.branchId).to.eq(2);
      expect(history[0].endDate).to.eq(null);
      expect(history[1].branch.branchId).to.eq(1);
      expect(history[1].startDate).to.eq('2024-08-15');
      expect(history[1].endDate).to.eq(history[0].startDate);
    });
  });

  it('ST-UC2.25-02 (TC-UC2.25-02) the Admin changes the phone and the role of an employee', () => {
    cy.waitForLoginLimit(4);
    const newPhone = '07' + String(Date.now()).slice(-8);
    cy.newStaff().then((employee) => {
      openStaff();
      cy.intercept('PATCH', '**/api/v1/employees/*').as('patchEmployee');
      rowOf(employee.fullName).contains('button', 'Edit').click();
      cy.get('dialog[open] input[name="phoneNumber"]').clear().type(newPhone);
      cy.get('dialog[open] select[name="role"]').select('PT');
      cy.get('dialog[open] input[name="sessionCommission"]').clear().type('150000');
      cy.contains('dialog[open] button', 'Save profile').click();
      cy.wait('@patchEmployee').then(({ request, response }) => {
        expect(request.body).to.deep.eq({ fullName: employee.fullName, phoneNumber: newPhone, role: 'PT', sessionCommission: 150000 });
        expect(response.statusCode).to.eq(200);
        expect(response.body.data).to.include({ phoneNumber: newPhone, role: 'PT', sessionCommission: 150000 });
      });
      cy.get('.toast').should('contain', 'Employee profile updated.');

      // The account has the new role too: the employee signs in as a PT.
      cy.setPasswordByResetLink(employee.email, PASSWORD);
      cy.loginWith(employee.email, PASSWORD).then((data) => {
        expect(data.user.role).to.eq('PT');
      });
      cy.visit('/pages/staff/home.html');
      cy.get('a[href*="pages/staff/earnings.html"]').should('exist');
      cy.get('a[href*="pages/staff/checkin.html"]').should('not.exist');
    });
  });

  it('ST-UC2.25-03 (TC-UC2.25-03) a used phone number or a second Branch Manager is refused', () => {
    cy.newStaff().then((employee) => {
      cy.apiAs('admin', { method: 'PATCH', url: `/employees/${employee.employeeId}`, body: { phoneNumber: '0908111002' } }).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('DUPLICATE_VALUE');
        expect(res.body.error.details[0].field).to.eq('phoneNumber');
      });
      cy.apiAs('admin', { method: 'PATCH', url: `/employees/${employee.employeeId}`, body: { role: 'BRANCH_MANAGER' } }).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('BRANCH_ALREADY_HAS_MANAGER');
        expect(res.body.error.message).to.contain('Trần Quốc Bảo');
      });
      employeeOf(employee.employeeId).then((after) => {
        expect(after.phoneNumber).to.eq(employee.phoneNumber);
        expect(after.role).to.eq('RECEPTIONIST');
      });
    });
  });

  it('ST-UC2.25-04 (TC-UC2.25-04) the Admin transfers an employee; the schedules at the old branch from that day are cancelled', () => {
    const dayBefore = localDate(2);
    const startDate = localDate(3);
    cy.newStaff().then((employee) => {
      for (const workDate of [dayBefore, startDate]) {
        const body = { employeeId: employee.employeeId, workDate, shiftIds: [1] };
        cy.apiAs('branchManager', { method: 'POST', url: '/work-schedules', body }).its('status').should('eq', 201);
      }
      openStaff();
      cy.intercept('POST', '**/api/v1/employees/*/branch-assignments').as('transfer');
      rowOf(employee.fullName).contains('button', 'Transfer').click();
      cy.get('dialog[open] select[name="branchId"]').select('2');
      cy.get('dialog[open] input[name="startDate"]').clear().type(startDate);
      cy.contains('dialog[open] button', 'Save assignment').click();
      cy.wait('@transfer').then(({ request, response }) => {
        expect(request.body).to.deep.eq({ branchId: 2, startDate });
        expect(response.statusCode).to.eq(201);
        expect(response.body.data.branchAssignment).to.include({ startDate, endDate: null });
        expect(response.body.data.branchAssignment.branch.branchId).to.eq(2);
        expect(response.body.data.cancelledSchedules).to.eq(1);
      });
      cy.get('.toast').should('contain', 'New assignment saved.');

      historyOf(employee.employeeId).then((history) => {
        expect(history).to.have.length(2);
        expect(history[0]).to.include({ startDate, endDate: null });
        expect(history[1]).to.include({ startDate: localDate(0), endDate: startDate });
      });
      const url = `/work-schedules?employeeId=${employee.employeeId}&from=${dayBefore}&to=${startDate}`;
      cy.apiAs('admin', { url }).then((res) => {
        expect(res.body.data).to.have.length(2);
        for (const item of res.body.data) {
          if (item.workDate === dayBefore) {
            expect(item.status, 'the day before the transfer is kept').to.eq('SCHEDULED');
          } else {
            expect(item.status, 'the first day at the new branch').to.eq('CANCELLED');
          }
        }
      });
    });
  });

  it('ST-UC2.25-05 (TC-UC2.25-05) an overlapping assignment or the same branch is refused', () => {
    cy.newStaff().then((employee) => {
      // The current assignment starts today: a new one must start later.
      transfer(employee.employeeId, 2, localDate(0)).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('ASSIGNMENT_OVERLAP');
      });
      transfer(employee.employeeId, 1, localDate(1)).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('ASSIGNMENT_OVERLAP');
      });
      historyOf(employee.employeeId).then((history) => {
        expect(history).to.have.length(1);
        expect(history[0]).to.include({ startDate: localDate(0), endDate: null });
      });
    });
  });

  it('ST-UC2.25-06 (TC-UC2.25-06) a Branch Manager cannot move to a branch that has a manager', () => {
    historyOf(1).then((before) => {
      transfer(1, 2, localDate(1)).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('BRANCH_ALREADY_HAS_MANAGER');
        expect(res.body.error.message).to.contain('Nguyễn Minh Anh');
      });
      historyOf(1).should('deep.eq', before);
    });
  });

  it('ST-UC2.25-07 (TC-UC2.25-07) an Instructor with upcoming group sessions is transferred only after they are resolved', () => {
    cy.newStaff({ role: 'INSTRUCTOR' }).then((instructor) => {
      const session = { groupClassId: 1, sessionDate: localDate(2), timeSlotId: 4, instructorId: instructor.employeeId, capacity: 10 };
      cy.apiAs('admin', { method: 'POST', url: '/group-sessions', body: session }).then((created) => {
        expect(created.status, 'group session of the new Instructor').to.eq(201);
        const sessionId = created.body.data.groupSessionId;
        transfer(instructor.employeeId, 2, localDate(1)).then((res) => {
          expect(res.status).to.eq(409);
          expect(res.body.error.code).to.eq('GROUP_SESSIONS_NOT_RESOLVED');
          expect(res.body.error.details).to.deep.eq([{ field: 'groupSessionId', code: 'NOT_RESOLVED', message: String(sessionId) }]);
        });
        historyOf(instructor.employeeId).should('have.length', 1);

        cy.apiAs('admin', { method: 'POST', url: `/group-sessions/${sessionId}/cancel` }).its('status').should('eq', 200);
        transfer(instructor.employeeId, 2, localDate(1)).then((res) => {
          expect(res.status).to.eq(201);
          expect(res.body.data.branchAssignment.branch.branchId).to.eq(2);
        });
      });
    });
  });

  it('ST-UC2.25-08 (TC-UC2.25-08) the edit form has no status; the Admin locks and unlocks an account', () => {
    cy.waitForLoginLimit(4);
    cy.newStaff().then((employee) => {
      cy.setPasswordByResetLink(employee.email, PASSWORD);
      openStaff();
      rowOf(employee.fullName).contains('button', 'Edit').click();
      cy.get('dialog[open] [name]').then((fields) => {
        const names = [];
        for (const field of fields) {
          names.push(field.getAttribute('name'));
        }
        expect(names).to.deep.eq(['fullName', 'phoneNumber', 'role', 'sessionCommission']);
      });
      cy.contains('dialog[open] button', 'Cancel').click();
      cy.apiAs('admin', { method: 'PATCH', url: `/employees/${employee.employeeId}`, body: { status: 'LEFT' } }).its('status').should('eq', 422);

      cy.intercept('PATCH', '**/api/v1/accounts/*/status').as('accountStatus');
      rowOf(employee.fullName).contains('button', 'Lock').click();
      cy.contains('dialog[open] button', 'Confirm').click();
      cy.wait('@accountStatus').its('response.body.data').should('deep.eq', { accountId: employee.accountId, status: 'DISABLED' });
      cy.request({ method: 'POST', url: '/api/v1/auth/login', body: { email: employee.email, password: PASSWORD }, failOnStatusCode: false }).then((res) => {
        expect(res.status).to.eq(403);
        expect(res.body.error.code).to.eq('ACCOUNT_DISABLED');
      });
      rowOf(employee.fullName).contains('button', 'Unlock').click();
      cy.contains('dialog[open] button', 'Confirm').click();
      cy.wait('@accountStatus').its('response.body.data').should('deep.eq', { accountId: employee.accountId, status: 'ACTIVE' });
      cy.request({ method: 'POST', url: '/api/v1/auth/login', body: { email: employee.email, password: PASSWORD } }).its('status').should('eq', 200);
    });

    // Phạm Thanh Tùng (employee 8, account 8) has left: the account stays locked.
    cy.apiAs('admin', { method: 'PATCH', url: '/accounts/8/status', body: { status: 'ACTIVE' } }).then((res) => {
      expect(res.status).to.eq(409);
      expect(res.body.error.code).to.eq('ACCOUNT_PERMANENTLY_DISABLED');
    });
    employeeOf(8).its('accountStatus').should('eq', 'DISABLED');
  });

  it('ST-UC2.25-09 (TC-UC2.25-09) only the Admin manages employee profiles', () => {
    employeeOf(5).then((before) => {
      cy.apiAs('branchManager', { method: 'PATCH', url: '/employees/5', body: { phoneNumber: '0977000301' } }).its('status').should('eq', 403);
      cy.apiAs('branchManager', { method: 'POST', url: '/employees/5/branch-assignments', body: { branchId: 2, startDate: localDate(1) } })
        .its('status')
        .should('eq', 403);
      employeeOf(5).should('deep.eq', before);
    });
    cy.loginAs('receptionist');
    cy.visit('/pages/management/staff.html');
    cy.location('pathname').should('not.eq', '/pages/management/staff.html');
  });
});
