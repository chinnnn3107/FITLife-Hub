// UC 2.1 Create account. Source test cases: docs/test/FITLife_S4-06A_Test_Cases.xlsx.
// A Member account is made at the counter together with the first package (POS, POST /invoices with newMember);
// an employee account is made by the Admin on the Staff page (POST /employees).
// Every new customer and employee gets a new email, phone and national ID (cy.newMemberData), so the spec can run again.
// The data of the test cases maps to the seed like this:
//   Adam = Hoàng Gia Hưng (hung.hoang@gmail.com, 0901234567, 079201001234)
//   Emily Carter = Võ Ngọc Lan (lan.vo@gmail.com, 0908111002); Michael Turner = Trần Quốc Bảo, manager of branch 1
//   "Gym 3 Months" = package 1 "Gym 3 tháng"
describe('UC 2.1 Create account', () => {
  const PASSWORD = 'Start2026a';

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('POST', '**/api/v1/invoices/preview').as('preview');
    cy.intercept('POST', '**/api/v1/invoices').as('checkout');
    cy.intercept('POST', '**/api/v1/employees').as('createEmployee');
  });

  // yyyy-MM-dd in the local time of this computer, as the pages fill the hire date.
  function localDate(date) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  function today() {
    return localDate(new Date());
  }

  // ---- Counter checkout (POS) ----

  // Opens the POS as the Receptionist, chooses "New customer" and types the values that are not empty.
  function startNewCustomer(member) {
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/checkout.html');
    cy.get('select[name="mode"]').select('newMember');
    for (const name of ['fullName', 'phoneNumber', 'nationalId', 'email', 'dateOfBirth']) {
      if (member[name]) cy.get(`input[name="${name}"]`).type(member[name]);
    }
    cy.get('select[name="gender"]').select(member.gender);
  }

  // Adding the package makes the page calculate the draft (POST /invoices/preview).
  function addGymPackage() {
    cy.contains('.pos-card', 'Gym 3 tháng').find('button').click();
  }

  function issueButton() {
    return cy.contains('button', 'Confirm & issue invoice');
  }

  function membersNamed(fullName) {
    return cy.apiAs('receptionist', { url: `/members?q=${encodeURIComponent(fullName)}` }).its('body.data');
  }

  // The same checkout sent to the API directly (the Receptionist's token).
  function checkoutRequest(member) {
    return cy.apiAs('receptionist', {
      method: 'POST',
      url: '/invoices',
      body: {
        newMember: member,
        lines: [{ type: 'PACKAGE', packageId: 1 }],
        paymentMethod: 'CASH',
        expectedTotalAmount: 1800000,
      },
      headers: { 'Idempotency-Key': `cypress-${Date.now()}` },
    });
  }

  // ---- Staff page (Admin) ----

  function openAddEmployee() {
    cy.intercept('GET', '**/api/v1/branches*').as('branches');
    cy.loginAs('admin');
    cy.visit('/pages/management/staff.html');
    // The dialog fills its branch list from GET /branches, so it is opened after that answer.
    cy.wait('@branches');
    cy.get('#add-btn').click();
    cy.get('dialog[open]').should('contain', 'Add employee');
  }

  function fillEmployee(values) {
    for (const [name, value] of Object.entries(values)) {
      const control = `dialog[open] [name="${name}"]`;
      if (name === 'role' || name === 'branchId') cy.get(control).select(String(value));
      else cy.get(control).clear().type(String(value));
    }
    cy.contains('dialog[open] button', 'Create employee').click();
  }

  function employeesNamed(fullName) {
    return cy.apiAs('admin', { url: `/employees?q=${encodeURIComponent(fullName)}` }).its('body.data');
  }

  // Two bodies may be made in the same millisecond, so a counter is added to the time.
  let employeeCount = 0;
  function newEmployeeBody(extra) {
    employeeCount += 1;
    const stamp = `${Date.now()}${employeeCount}`;
    return {
      fullName: `Cypress Staff ${stamp}`,
      phoneNumber: '09' + stamp.slice(-8),
      email: `cy.staff.${stamp}@fitlife.test`,
      role: 'RECEPTIONIST',
      hireDate: today(),
      branchId: 1,
      baseSalary: 7000000,
      ...extra,
    };
  }

  it('ST-UC2.1-01 (TC-UC2.1-01) the Receptionist creates a Member at the counter with the first package', () => {
    cy.waitForLoginLimit(6);
    cy.newMemberData().then((member) => {
      startNewCustomer(member);
      addGymPackage();
      cy.wait('@preview').its('response.statusCode').should('eq', 200);
      cy.get('input[name="paid"]').check();
      cy.get('select[name="paymentMethod"]').select('CASH');
      issueButton().click();

      cy.wait('@checkout').then(({ response }) => {
        expect(response.statusCode).to.eq(201);
        const invoice = response.body.data;
        expect(invoice.newMember.memberId).to.be.a('number');
        expect(invoice.newMember.accountId).to.be.a('number');
        expect(invoice.invoice.memberId).to.eq(invoice.newMember.memberId);
        expect(invoice.purchasedPackages).to.have.length(1);
        expect(invoice.purchasedPackages[0].packageId).to.eq(1);
        cy.wrap(invoice.purchasedPackages[0].startDate).as('startDate');

        const memberId = invoice.newMember.memberId;
        cy.apiAs('receptionist', { url: `/members/${memberId}` }).then((res) => {
          const profile = res.body.data;
          expect(profile.fullName).to.eq(member.fullName);
          expect(profile.email).to.eq(member.email);
          expect(profile.tier.tierName).to.eq('Silver');
          expect(profile.registeredDate).to.eq(today());
          expect(profile.accountStatus).to.eq('ACTIVE');
        });
        cy.apiAs('receptionist', { url: `/members/${memberId}/loyalty` }).then((res) => {
          expect(res.body.data.pointsYear).to.eq(new Date().getFullYear());
          expect(res.body.data.loyaltyPoints).to.eq(invoice.pointsEarned);
        });
      });

      // The email is the login name of a Member account (the first password is random: set one first).
      cy.setPasswordByResetLink(member.email, PASSWORD);
      cy.request('POST', '/api/v1/auth/login', { email: member.email, password: PASSWORD })
        .its('body.data.user.role')
        .should('eq', 'MEMBER');

      // Checked last, so the steps above still run when it fails.
      // API Contract v1.2, Table 4: a date is yyyy-MM-dd (the example of POST /invoices has "startDate": "2026-11-10").
      cy.get('@startDate').should('eq', today());
    });
  });

  it('ST-UC2.1-02 (TC-UC2.1-02) the Admin creates a PT employee account', () => {
    const body = newEmployeeBody({ role: 'PT', baseSalary: 9000000, sessionCommission: 150000 });
    openAddEmployee();
    fillEmployee({
      fullName: body.fullName,
      email: body.email,
      phoneNumber: body.phoneNumber,
      role: 'PT',
      branchId: 1,
      baseSalary: 9000000,
      sessionCommission: 150000,
    });

    cy.wait('@createEmployee').then(({ request, response }) => {
      expect(request.body.hireDate).to.eq(today());
      expect(response.statusCode).to.eq(201);
      const employee = response.body.data;
      expect(employee.employeeId).to.be.a('number');
      expect(employee.accountId).to.be.a('number');
      expect(employee.status).to.eq('WORKING');
      expect(employee.accountStatus).to.eq('ACTIVE');
      expect(employee.role).to.eq('PT');
      expect(employee.branch.branchId).to.eq(1);
      expect(employee.branchAssignment.startDate).to.eq(today());
      expect(employee.branchAssignment.endDate).to.eq(null);

      // The salary values the Employee Salary card shows (UC 2.27).
      cy.apiAs('admin', { url: `/employees/${employee.employeeId}` }).then((res) => {
        expect(res.body.data.baseSalary).to.eq(9000000);
        expect(res.body.data.sessionCommission).to.eq(150000);
      });
    });
    cy.get('.toast').should('contain', 'Employee account created.');
    cy.get('#search-input').type(body.email);
    cy.get('#employees').should('contain', body.fullName);
  });

  it('ST-UC2.1-03 (TC-UC2.1-03) a used email, phone number or national ID of a new Member is refused', () => {
    const used = [
      ['email', 'hung.hoang@gmail.com'],
      ['phoneNumber', '0901234567'],
      ['nationalId', '079201001234'],
    ];
    for (const [field, value] of used) {
      cy.newMemberData().then((fresh) => {
        const member = { ...fresh, [field]: value };
        startNewCustomer(member);
        addGymPackage();

        cy.wait('@preview').then(({ response }) => {
          expect(response.statusCode).to.eq(409);
          expect(response.body.error.code).to.eq('DUPLICATE_VALUE');
          expect(response.body.error.details.map((d) => d.field)).to.deep.eq([`newMember.${field}`]);
        });
        cy.get(`input[name="${field}"]`).should('have.attr', 'aria-invalid', 'true');
        cy.get('input[aria-invalid="true"]').should('have.length', 1);
        issueButton().should('be.disabled');

        // The checkout itself is refused too, and nothing is created (one transaction).
        checkoutRequest(member).then((res) => {
          expect(res.status).to.eq(409);
          expect(res.body.error.code).to.eq('DUPLICATE_VALUE');
        });
        membersNamed(member.fullName).should('have.length', 0);

        // The Receptionist corrects the value: the mark is gone and the draft is calculated.
        cy.get(`input[name="${field}"]`).clear().type(fresh[field]);
        cy.get(`input[name="${field}"]`).should('not.have.attr', 'aria-invalid');
        cy.wait('@preview').its('response.statusCode').should('eq', 200);
      });
    }
  });

  it('ST-UC2.1-04 (TC-UC2.1-04) a used email or phone number of a new employee is refused', () => {
    const cases = [
      ['email', { email: 'lan.vo@gmail.com' }],
      ['phoneNumber', { phoneNumber: '0908111002' }],
    ];
    for (const [field, change] of cases) {
      const body = newEmployeeBody(change);
      cy.apiAs('admin', { method: 'POST', url: '/employees', body }).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('DUPLICATE_VALUE');
        expect(res.body.error.details.map((d) => d.field)).to.deep.eq([field]);
      });
      employeesNamed(body.fullName).should('have.length', 0);
    }
  });

  it('ST-UC2.1-05 (TC-UC2.1-05) missing or invalid fields are refused', () => {
    const tomorrow = localDate(new Date(Date.now() + 24 * 60 * 60 * 1000));
    const invalid = [
      ['fullName', ''],
      ['phoneNumber', '09770'],
      ['email', 'test.member'],
      ['dateOfBirth', tomorrow],
      ['nationalId', '079300000'],
    ];
    for (const [field, value] of invalid) {
      cy.newMemberData().then((fresh) => {
        const member = { ...fresh, [field]: value };
        startNewCustomer(member);
        addGymPackage();
        cy.wait('@preview').then(({ response }) => {
          expect(response.statusCode).to.eq(422);
          expect(response.body.error.code).to.eq('VALIDATION_ERROR');
          expect(response.body.error.details.map((d) => d.field)).to.include(`newMember.${field}`);
        });
        cy.get(`input[name="${field}"]`).should('have.attr', 'aria-invalid', 'true');
        issueButton().should('be.disabled');
        membersNamed(fresh.fullName).should('have.length', 0);
      });
    }

    // An employee without role, hire date or branch.
    const body = newEmployeeBody({});
    delete body.role;
    delete body.hireDate;
    delete body.branchId;
    cy.apiAs('admin', { method: 'POST', url: '/employees', body }).then((res) => {
      expect(res.status).to.eq(422);
      expect(res.body.error.code).to.eq('VALIDATION_ERROR');
      expect(res.body.error.details.map((d) => d.field)).to.include.members(['role', 'hireDate', 'branchId']);
    });
    employeesNamed(body.fullName).should('have.length', 0);
  });

  it('ST-UC2.1-06 (TC-UC2.1-06) a branch that already has a Branch Manager is refused', () => {
    const body = newEmployeeBody({});
    openAddEmployee();
    fillEmployee({
      fullName: body.fullName,
      email: body.email,
      phoneNumber: body.phoneNumber,
      role: 'BRANCH_MANAGER',
      branchId: 1,
      baseSalary: 15000000,
    });
    cy.wait('@createEmployee').then(({ response }) => {
      expect(response.statusCode).to.eq(409);
      expect(response.body.error.code).to.eq('BRANCH_ALREADY_HAS_MANAGER');
      expect(response.body.error.message).to.contain('Trần Quốc Bảo');
    });
    cy.get('.toast').should('contain', 'Trần Quốc Bảo');
    employeesNamed(body.fullName).should('have.length', 0);
  });

  it('ST-UC2.1-07 (TC-UC2.1-07) roles that may not create the account are refused', () => {
    const employee = newEmployeeBody({});
    cy.apiAs('receptionist', { method: 'POST', url: '/employees', body: employee }).then((res) => {
      expect(res.status).to.eq(403);
      expect(res.body.error.code).to.eq('FORBIDDEN');
    });
    cy.request({ method: 'POST', url: '/api/v1/employees', body: employee, failOnStatusCode: false }).then((res) => {
      expect(res.status).to.eq(401);
      expect(res.body.error.code).to.eq('UNAUTHENTICATED');
    });
    employeesNamed(employee.fullName).should('have.length', 0);

    cy.newMemberData().then((member) => {
      for (const role of ['member', 'pt']) {
        cy.apiAs(role, {
          method: 'POST',
          url: '/invoices',
          body: { newMember: member, lines: [{ type: 'PACKAGE', packageId: 1 }], paymentMethod: 'CASH', expectedTotalAmount: 1800000 },
          headers: { 'Idempotency-Key': `cypress-${role}-${Date.now()}` },
        }).then((res) => {
          expect(res.status, role).to.eq(403);
          expect(res.body.error.code).to.eq('FORBIDDEN');
        });
      }
      membersNamed(member.fullName).should('have.length', 0);
    });

    // The Receptionist has no Staff page: the menu has no link and the address opens their own portal.
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/home.html');
    cy.get('a[href$="pages/management/staff.html"]').should('not.exist');
    cy.visit('/pages/management/staff.html');
    cy.location('pathname').should('not.eq', '/pages/management/staff.html');
  });

  it('ST-UC2.1-08 (TC-UC2.1-08) without the payment confirmation the Member is not created', () => {
    cy.newMemberData().then((member) => {
      startNewCustomer(member);
      addGymPackage();
      cy.wait('@preview').its('response.statusCode').should('eq', 200);
      cy.get('input[name="paid"]').should('not.be.checked');
      issueButton().should('be.disabled');
      cy.get('@checkout.all').should('have.length', 0);

      // The counter search by phone finds nobody.
      cy.get('select[name="mode"]').select('member');
      cy.get('input[name="lookup"]').type(`${member.phoneNumber}{enter}`);
      cy.get('.pos-receipt').should('contain', 'No data');
      membersNamed(member.fullName).should('have.length', 0);
      cy.get('@checkout.all').should('have.length', 0);
    });
  });

  it('ST-UC2.1-09 (TC-UC2.1-09) an employee without base salary, and a commission for a non-PT', () => {
    const instructor = newEmployeeBody({ role: 'INSTRUCTOR' });
    delete instructor.baseSalary;
    cy.apiAs('admin', { method: 'POST', url: '/employees', body: instructor }).then((res) => {
      expect(res.status).to.eq(201);
      expect(res.body.data.status).to.eq('WORKING');
      expect(res.body.data.baseSalary).to.eq(null);
      const employeeId = res.body.data.employeeId;
      cy.apiAs('admin', { url: '/employees?isSalaryMissing=true&pageSize=100' }).then((list) => {
        expect(list.body.data.map((e) => e.employeeId)).to.include(employeeId);
      });
    });

    const receptionist = newEmployeeBody({ sessionCommission: 100000 });
    cy.apiAs('admin', { method: 'POST', url: '/employees', body: receptionist }).then((res) => {
      expect(res.status).to.eq(422);
      expect(res.body.error.code).to.eq('VALIDATION_ERROR');
      expect(res.body.error.details.map((d) => d.field)).to.include('sessionCommission');
    });
    employeesNamed(receptionist.fullName).should('have.length', 0);
  });
});
