// UC 2.27 Set base salary and session commission (S4-06A, TC-UC2.27-01 to 07).
// TC-01 changes Lê Thu Hà (employee 4, PT: 9,000,000 / 150,000) on the page and gives her the seed values back.
// The other changes are made on new employees (cy.newStaff), so the spec can be run again.
describe('UC 2.27 Set base salary and session commission', () => {
  const SEED_PT = { employeeId: 4, baseSalary: 9000000, sessionCommission: 150000 }; // Lê Thu Hà

  function setSalary(id, body) {
    return cy.apiAs('admin', { method: 'PATCH', url: `/employees/${id}/salary`, body });
  }

  function employeeOf(id) {
    return cy.apiAs('admin', { url: `/employees/${id}` }).then((res) => {
      expect(res.status).to.eq(200);
      return res.body.data;
    });
  }

  function missingSalaryIds() {
    return cy.apiAs('admin', { url: '/employees?isSalaryMissing=true&pageSize=100' }).then((res) => {
      expect(res.status).to.eq(200);
      const ids = [];
      for (const employee of res.body.data) {
        ids.push(employee.employeeId);
      }
      return ids;
    });
  }

  function openPayroll() {
    cy.loginAs('admin');
    cy.setLanguage('en');
    cy.intercept('GET', '**/api/v1/salary-report*').as('report');
    cy.visit('/pages/management/payroll.html');
    cy.wait('@report');
    cy.waitForLoading();
  }

  function restoreSeedPt() {
    setSalary(SEED_PT.employeeId, { baseSalary: SEED_PT.baseSalary, sessionCommission: SEED_PT.sessionCommission })
      .its('status')
      .should('eq', 200);
  }

  after(() => {
    restoreSeedPt();
  });

  it('ST-UC2.27-01 (TC-UC2.27-01) the Admin updates the base salary and the commission of a PT', () => {
    restoreSeedPt();
    openPayroll();
    cy.intercept('PATCH', '**/api/v1/employees/*/salary').as('salary');
    cy.contains('#salaries tbody tr', 'Lê Thu Hà').contains('button', 'Update').click();
    cy.get('dialog[open] input[name="baseSalary"]').should('have.value', '9000000').clear().type('9500000');
    cy.get('dialog[open] input[name="sessionCommission"]').should('have.value', '150000').clear().type('170000');
    cy.contains('dialog[open] button', 'Save').click();
    cy.wait('@salary').then(({ request, response }) => {
      expect(request.url).to.include('/employees/4/salary');
      expect(request.body).to.deep.eq({ baseSalary: 9500000, sessionCommission: 170000 });
      expect(response.statusCode).to.eq(200);
      expect(response.body.data).to.deep.eq({ employeeId: 4, baseSalary: 9500000, sessionCommission: 170000 });
    });
    cy.get('.toast').should('contain', 'Salary updated.');
    employeeOf(4).should('include', { baseSalary: 9500000, sessionCommission: 170000 });
    restoreSeedPt();
  });

  it('ST-UC2.27-02 (TC-UC2.27-02) the Admin sets the base salary of a Receptionist and a missing salary', () => {
    openPayroll();
    // A Receptionist has no commission field.
    cy.contains('#salaries tbody tr', 'Võ Ngọc Lan').contains('button', 'Update').click();
    cy.get('dialog[open] input[name="baseSalary"]').should('exist');
    cy.get('dialog[open] input[name="sessionCommission"]').should('not.exist');
    cy.contains('dialog[open] button', 'Cancel').click();

    cy.newStaff().then((receptionist) => {
      setSalary(receptionist.employeeId, { baseSalary: 8200000 }).then((res) => {
        expect(res.status).to.eq(200);
        expect(res.body.data).to.deep.eq({ employeeId: receptionist.employeeId, baseSalary: 8200000, sessionCommission: null });
      });
    });
    cy.newStaff({ role: 'INSTRUCTOR', baseSalary: undefined }).then((instructor) => {
      missingSalaryIds().should('include', instructor.employeeId);
      setSalary(instructor.employeeId, { baseSalary: 8000000 }).its('status').should('eq', 200);
      missingSalaryIds().should('not.include', instructor.employeeId);
    });
  });

  it('ST-UC2.27-03 (TC-UC2.27-03) a salary of 0 or less, text, a negative commission or no value is refused', () => {
    cy.newStaff({ role: 'PT', baseSalary: 9000000, sessionCommission: 150000 }).then((trainer) => {
      const bodies = [{ baseSalary: 0 }, { baseSalary: -1 }, { baseSalary: 'abc' }, { sessionCommission: -1 }, { baseSalary: '' }, {}];
      for (const body of bodies) {
        setSalary(trainer.employeeId, body).then((res) => {
          expect(res.status, JSON.stringify(body)).to.eq(422);
          expect(res.body.error.code).to.eq('VALIDATION_ERROR');
        });
      }
      employeeOf(trainer.employeeId).should('include', { baseSalary: 9000000, sessionCommission: 150000 });
    });
  });

  it('ST-UC2.27-04 (TC-UC2.27-04) a commission of 0 is allowed', () => {
    cy.newStaff({ role: 'PT', baseSalary: 9000000, sessionCommission: 150000 }).then((trainer) => {
      setSalary(trainer.employeeId, { sessionCommission: 0 }).then((res) => {
        expect(res.status).to.eq(200);
        expect(res.body.data.sessionCommission).to.eq(0);
      });
      employeeOf(trainer.employeeId).its('sessionCommission').should('eq', 0);
    });
  });

  it('ST-UC2.27-05 (TC-UC2.27-05) only a PT has a session commission', () => {
    cy.newStaff().then((receptionist) => {
      setSalary(receptionist.employeeId, { baseSalary: 8000000, sessionCommission: 100000 }).then((res) => {
        expect(res.status).to.eq(422);
        expect(res.body.error.code).to.eq('VALIDATION_ERROR');
        expect(res.body.error.details[0].field).to.eq('sessionCommission');
      });
      employeeOf(receptionist.employeeId).should('include', { baseSalary: 7000000, sessionCommission: null });
    });
  });

  it('ST-UC2.27-06 (TC-UC2.27-06) the salary of an employee who has left cannot be changed', () => {
    employeeOf(8).then((before) => {
      setSalary(8, { baseSalary: 9000000 }).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('EMPLOYEE_LEFT');
        expect(res.body.error.message).to.eq('The employee has left.');
      });
      employeeOf(8).should('include', { baseSalary: before.baseSalary, sessionCommission: before.sessionCommission });
    });
  });

  it('ST-UC2.27-07 (TC-UC2.27-07) only the Admin sets and sees salaries', () => {
    cy.apiAs('branchManager', { method: 'PATCH', url: '/employees/4/salary', body: { baseSalary: 1 } }).its('status').should('eq', 403);
    employeeOf(4).its('baseSalary').should('eq', SEED_PT.baseSalary);
    cy.apiAs('branchManager', { url: '/employees' }).then((res) => {
      expect(res.status).to.eq(200);
      expect(res.body.data.length).to.be.greaterThan(0);
      for (const employee of res.body.data) {
        expect(employee, employee.fullName).not.to.have.property('baseSalary');
        expect(employee, employee.fullName).not.to.have.property('sessionCommission');
      }
    });
  });
});
