// UC 2.5 Manage member profile. Source test cases: docs/test/FITLife_S4-06A_Test_Cases.xlsx.
// The tests that change a profile or lock an account use a new member made at the counter (cy.newMember),
// so the demo members stay as they are and the spec can run again. The test cases name these demo members:
//   Adam = Hoàng Gia Hưng (member 1, fixture "member"), Betty = Ngô Thanh Hương (member 2, account 12),
//   Mia's email = huong.ngo@gmail.com (another member's account).
// Login, "Forgot password" and reset share 10 requests per minute: the tests that log a new member in wait first.
describe('UC 2.5 Manage member profile', () => {
  const PASSWORD = 'Start2026a';

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('PATCH', '**/api/v1/members/*').as('patchMember');
    cy.intercept('PATCH', '**/api/v1/accounts/*/status').as('accountStatus');
    cy.intercept('POST', '**/api/v1/auth/login').as('login');
  });

  function loginStatus(email, password) {
    return cy
      .request({ method: 'POST', url: '/api/v1/auth/login', body: { email, password }, failOnStatusCode: false })
      .its('status');
  }

  function profileOf(memberId) {
    return cy.apiAs('receptionist', { url: `/members/${memberId}` }).its('body.data');
  }

  function memberCode(memberId) {
    return 'FL-' + String(memberId).padStart(5, '0');
  }

  function tomorrow() {
    const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  // ---- Members page of the desk (Receptionist) ----

  function lookUp(text) {
    cy.get('input[name="memberQuery"]').clear().type(text);
    cy.contains('button', 'Look up member').click();
  }

  function openEditDialog() {
    cy.contains('button', 'Update member profile').click();
    cy.get('#profile-dialog').should('be.visible');
  }

  // Changes one field of the open dialog and saves.
  function saveField(field, value) {
    if (field === 'gender') cy.get('#gender').select(value);
    else if (value === '') cy.get(`#${field}`).clear();
    else cy.get(`#${field}`).clear().type(value);
    cy.get('#profile-save').click();
  }

  function fieldError(field) {
    return cy.get(`#${field}`).siblings('.field__error');
  }

  it('ST-UC2.5-01 (TC-UC2.5-01) the Member views and updates their contact details', () => {
    cy.waitForLoginLimit(7);
    cy.newMember().then((member) => {
      cy.setPasswordByResetLink(member.email, PASSWORD);
      cy.loginWith(member.email, PASSWORD);
      cy.visit('/pages/member/profile.html');

      cy.get('#facts')
        .should('contain', member.fullName)
        .and('contain', member.nationalId)
        .and('contain', 'Female')
        .and('contain', '15/01/2000')
        .and('contain', 'Silver');
      cy.get('#phoneNumber').should('have.value', member.phoneNumber);
      cy.get('#email').should('have.value', member.email);

      cy.newMemberData().then((other) => {
        cy.get('#phoneNumber').clear().type(other.phoneNumber);
        cy.get('#email').clear().type(other.email);
        cy.get('#save').click();

        cy.wait('@patchMember').then(({ request, response }) => {
          expect(request.url).to.match(/\/members\/me$/);
          expect(response.statusCode).to.eq(200);
          expect(response.body.data.phoneNumber).to.eq(other.phoneNumber);
          expect(response.body.data.email).to.eq(other.email);
        });
        cy.get('.toast').should('contain', 'Profile updated.');
        cy.get('#phoneNumber').should('have.value', other.phoneNumber);
        cy.get('#email').should('have.value', other.email);

        // The new email is the login name now; the old one is refused.
        cy.logout();
        loginStatus(member.email, PASSWORD).should('eq', 401);
        cy.get('#email').type(other.email);
        cy.get('#password').type(PASSWORD, { log: false });
        cy.get('#login-form [type="submit"]').click();
        cy.wait('@login').its('response.statusCode').should('eq', 200);
        cy.location('pathname').should('eq', '/pages/member/home.html');
      });
    });
  });

  it('ST-UC2.5-02 (TC-UC2.5-02) the Member cannot change the fields of the front desk', () => {
    cy.loginAs('member');
    cy.visit('/pages/member/profile.html');
    cy.get('#facts').should('contain', 'Hoàng Gia Hưng');
    // Name, national ID, gender and date of birth are text only; the form has the phone number and the email.
    cy.get('#facts').find('input, select, textarea').should('not.exist');
    cy.get('#contact').find('input, select, textarea').then((controls) => {
      expect(controls.toArray().map((c) => c.name)).to.deep.eq(['phoneNumber', 'email']);
    });

    cy.apiAs('member', { url: '/members/me' }).then((res) => {
      const me = res.body.data;
      const changes = [{ fullName: 'Betty X' }, { nationalId: '079300000099' }, { gender: 'FEMALE' }, { dateOfBirth: '1990-01-01' }];
      for (const body of changes) {
        cy.apiAs('member', { method: 'PATCH', url: `/members/${me.memberId}`, body }).then((answer) => {
          expect(answer.status, JSON.stringify(body)).to.eq(403);
          expect(answer.body.error.code).to.eq('FORBIDDEN');
          expect(answer.body.error.message).to.eq('A member can change only the phone number and the email.');
        });
      }
      profileOf(me.memberId).then((after) => {
        expect(after.fullName).to.eq(me.fullName);
        expect(after.nationalId).to.eq(me.nationalId);
        expect(after.gender).to.eq(me.gender);
        expect(after.dateOfBirth).to.eq(me.dateOfBirth);
      });
    });
  });

  it('ST-UC2.5-03 (TC-UC2.5-03) the Receptionist finds and corrects a member profile', () => {
    cy.newMember().then((member) => {
      cy.loginAs('receptionist');
      cy.visit('/pages/staff/members.html');

      // By phone, by QR code and by member ID.
      for (const text of [member.phoneNumber, memberCode(member.memberId), String(member.memberId)]) {
        lookUp(text);
        cy.get('.desk-profile h2').should('have.text', member.fullName);
      }

      const corrected = `${member.fullName} J.`;
      openEditDialog();
      cy.get('#fullName').clear().type(corrected);
      cy.get('#gender').select('MALE');
      cy.get('#dateOfBirth').clear().type('1999-03-20');
      cy.get('#profile-save').click();

      cy.wait('@patchMember').then(({ request, response }) => {
        expect(request.body).to.deep.eq({ fullName: corrected, gender: 'MALE', dateOfBirth: '1999-03-20' });
        expect(response.statusCode).to.eq(200);
      });
      cy.get('.toast').should('contain', 'Profile updated.');
      cy.get('#profile-dialog').should('not.be.visible');

      lookUp(member.phoneNumber);
      cy.get('.desk-profile h2').should('have.text', corrected);
      profileOf(member.memberId).then((after) => {
        expect(after.fullName).to.eq(corrected);
        expect(after.gender).to.eq('MALE');
        expect(after.dateOfBirth).to.eq('1999-03-20');
      });
    });
  });

  it('ST-UC2.5-04 (TC-UC2.5-04) a phone number, national ID or email of another profile is refused', () => {
    cy.newMember().then((member) => {
      cy.loginAs('receptionist');
      cy.visit('/pages/staff/members.html');
      lookUp(member.phoneNumber);

      const used = [
        ['phoneNumber', '0901234567'],
        ['nationalId', '079201001234'],
        ['email', 'huong.ngo@gmail.com'],
      ];
      for (const [field, value] of used) {
        openEditDialog();
        saveField(field, value);
        cy.wait('@patchMember').then(({ response }) => {
          expect(response.statusCode).to.eq(409);
          expect(response.body.error.code).to.eq('DUPLICATE_VALUE');
          expect(response.body.error.details.map((d) => d.field)).to.deep.eq([field]);
        });
        fieldError(field).should('contain', 'This value is already in use.');
        cy.get('.toast').should('contain', 'already belongs to another profile or account');
        cy.get('#profile-dialog').should('be.visible');
        cy.get('#profile-cancel').click();
      }

      profileOf(member.memberId).then((after) => {
        expect(after.phoneNumber).to.eq(member.phoneNumber);
        expect(after.nationalId).to.eq(member.nationalId);
        expect(after.email).to.eq(member.email);
      });
    });
  });

  it('ST-UC2.5-05 (TC-UC2.5-05) missing or invalid fields are refused', () => {
    cy.newMember().then((member) => {
      cy.loginAs('receptionist');
      cy.visit('/pages/staff/members.html');
      lookUp(member.phoneNumber);

      const invalid = [
        ['fullName', ''],
        ['phoneNumber', '09abc12345'],
        ['email', 'peter@'],
        ['dateOfBirth', tomorrow()],
        ['nationalId', '12345'],
      ];
      for (const [field, value] of invalid) {
        openEditDialog();
        saveField(field, value);
        cy.wait('@patchMember').then(({ response }) => {
          expect(response.statusCode).to.eq(422);
          expect(response.body.error.code).to.eq('VALIDATION_ERROR');
          expect(response.body.error.details.map((d) => d.field)).to.deep.eq([field]);
        });
        cy.get(`#${field}`).should('have.attr', 'aria-invalid', 'true');
        fieldError(field).invoke('text').should('not.be.empty');
        cy.get('#profile-cancel').click();
      }

      profileOf(member.memberId).then((after) => {
        expect(after.fullName).to.eq(member.fullName);
        expect(after.phoneNumber).to.eq(member.phoneNumber);
        expect(after.email).to.eq(member.email);
        expect(after.nationalId).to.eq(member.nationalId);
        expect(after.dateOfBirth).to.eq(member.dateOfBirth);
      });
    });
  });

  it('ST-UC2.5-06 (TC-UC2.5-06) no member is found and the page offers a new account with a package', () => {
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/members.html');
    for (const text of ['0999999999', '99999']) {
      lookUp(text);
      cy.contains(`No member found for “${text}”.`).should('be.visible');
      cy.contains('a', 'Create the account when the customer buys a package')
        .should('have.attr', 'href')
        .and('match', /pages\/staff\/checkout\.html\?customer=new$/);
    }

    cy.contains('a', 'Create the account when the customer buys a package').click();
    cy.location('pathname').should('eq', '/pages/staff/checkout.html');
    cy.get('select[name="mode"]').should('have.value', 'newMember');
    cy.get('input[name="fullName"]').should('be.visible');
  });

  it('ST-UC2.5-07 (TC-UC2.5-07) the Admin locks and unlocks a member account', () => {
    cy.waitForLoginLimit(7);
    cy.newMember().then((member) => {
      cy.setPasswordByResetLink(member.email, PASSWORD);
      cy.request('POST', '/api/v1/auth/login', { email: member.email, password: PASSWORD }).then((session) => {
        const memberToken = session.body.data.accessToken;
        cy.apiAs('receptionist', { url: `/members/${member.memberId}/purchased-packages` }).then((before) => {
          cy.loginAs('admin');
          cy.visit('/pages/management/members.html');
          cy.get('#search').type(member.fullName);
          cy.contains('#members tr', member.fullName).contains('button', 'Lock').click();
          cy.contains('dialog[open] button', 'Confirm').click();

          cy.wait('@accountStatus').then(({ request, response }) => {
            expect(request.url).to.contain(`/accounts/${member.accountId}/status`);
            expect(response.statusCode).to.eq(200);
            expect(response.body.data.status).to.eq('DISABLED');
          });
          cy.get('.toast').should('contain', 'Account status updated.');

          // The open session ends; the member cannot log in or check in.
          cy.request({ url: '/api/v1/auth/me', headers: { Authorization: `Bearer ${memberToken}` }, failOnStatusCode: false }).then((res) => {
            expect(res.status).to.eq(401);
            expect(res.body.error.code).to.eq('SESSION_REVOKED');
          });
          cy.request({
            method: 'POST',
            url: '/api/v1/auth/login',
            body: { email: member.email, password: PASSWORD },
            failOnStatusCode: false,
          }).then((res) => {
            expect(res.status).to.eq(403);
            expect(res.body.error.code).to.eq('ACCOUNT_DISABLED');
          });
          cy.apiAs('receptionist', { url: `/check-ins/eligibility?memberId=${member.memberId}` }).then((res) => {
            expect(res.body.data.accountStatus).to.eq('DISABLED');
            expect(res.body.data.checks).to.deep.include({ code: 'ACCOUNT_DISABLED', passed: false });
          });
          // The purchased packages are not changed.
          cy.apiAs('receptionist', { url: `/members/${member.memberId}/purchased-packages` })
            .its('body.data')
            .should('deep.eq', before.body.data);

          // Unlock: the member can log in and pass the account check again.
          cy.contains('#members tr', member.fullName).contains('button', 'Unlock').click();
          cy.contains('dialog[open] button', 'Confirm').click();
          cy.wait('@accountStatus').its('response.body.data.status').should('eq', 'ACTIVE');
          loginStatus(member.email, PASSWORD).should('eq', 200);
          cy.apiAs('receptionist', { url: `/check-ins/eligibility?memberId=${member.memberId}` }).then((res) => {
            expect(res.body.data.accountStatus).to.eq('ACTIVE');
            expect(res.body.data.checks).to.deep.include({ code: 'ACCOUNT_DISABLED', passed: true });
          });
        });
      });
    });
  });

  it('ST-UC2.5-08 (TC-UC2.5-08) the profile of another member is not reachable', () => {
    cy.apiAs('member', { url: '/members/2' }).then((res) => {
      expect(res.status).to.eq(403);
      expect(res.body.error.code).to.eq('FORBIDDEN');
    });
    cy.apiAs('member', { method: 'PATCH', url: '/members/2', body: { phoneNumber: '0977000201' } }).then((res) => {
      expect(res.status).to.eq(403);
      expect(res.body.error.code).to.eq('FORBIDDEN');
    });
    cy.apiAs('pt', { url: '/members/2' }).then((res) => {
      expect(res.status).to.eq(403);
      expect(res.body.error.code).to.eq('FORBIDDEN');
    });
    cy.apiAs('receptionist', { method: 'PATCH', url: '/accounts/12/status', body: { status: 'DISABLED' } }).then((res) => {
      expect(res.status).to.eq(403);
      expect(res.body.error.code).to.eq('FORBIDDEN');
    });

    // Nothing changed for Ngô Thanh Hương.
    profileOf(2).then((after) => {
      expect(after.phoneNumber).to.eq('0912345678');
      expect(after.accountStatus).to.eq('ACTIVE');
    });
  });
});
