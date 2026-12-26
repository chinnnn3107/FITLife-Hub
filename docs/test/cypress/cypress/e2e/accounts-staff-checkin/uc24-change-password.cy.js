// UC 2.4 Change password. Source test cases: docs/test/FITLife_S4-06A_Test_Cases.xlsx.
// A demo account cannot get its password back (abc123 is shorter than the password rule), so every test
// uses a new Receptionist made by cy.newEmployee. The "Security · Change password" card is the same for every role.
// Login, "Forgot password" and reset share 10 requests per minute: each test first waits for enough of them.
describe('UC 2.4 Change password', () => {
  const OLD_PASSWORD = 'Start2026a';
  const NEW_PASSWORD = 'Fitlife2026';
  const RULE = 'The new password needs 8–72 characters with a letter and a digit.';

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('POST', '**/api/v1/auth/password/change').as('change');
    cy.intercept('POST', '**/api/v1/auth/login').as('login');
  });

  function loginStatus(email, password) {
    return cy
      .request({ method: 'POST', url: '/api/v1/auth/login', body: { email, password }, failOnStatusCode: false })
      .its('status');
  }

  function me(token) {
    return cy.request({ url: '/api/v1/auth/me', headers: { Authorization: `Bearer ${token}` }, failOnStatusCode: false });
  }

  function changePassword(token, currentPassword, newPassword) {
    return cy.request({
      method: 'POST',
      url: '/api/v1/auth/password/change',
      headers: { Authorization: `Bearer ${token}`, 'Accept-Language': 'en' },
      body: { currentPassword, newPassword },
      failOnStatusCode: false,
    });
  }

  function openSettings() {
    cy.visit('/pages/account/settings.html');
    cy.get('#pw-title').should('contain', 'Security · Change password');
  }

  function fillCard(current, next, repeat) {
    for (const [id, value] of [['pw-current', current], ['pw-new', next], ['pw-repeat', repeat]]) {
      cy.get(`#${id}`).clear();
      if (value) cy.get(`#${id}`).type(value, { log: false });
    }
    cy.contains('section[aria-labelledby="pw-title"] button', 'Change password').click();
  }

  function cardError() {
    return cy.get('section[aria-labelledby="pw-title"] .field__error');
  }

  it('ST-UC2.4-01 (TC-UC2.4-01) the password is changed and the other sessions end', () => {
    cy.waitForLoginLimit(7);
    cy.newEmployee(OLD_PASSWORD).then((employee) => {
      // "Browser B" logs in first through the API.
      cy.request('POST', '/api/v1/auth/login', { email: employee.email, password: OLD_PASSWORD }).then((res) => {
        const otherToken = res.body.data.accessToken;

        cy.loginWith(employee.email, OLD_PASSWORD);
        openSettings();
        fillCard(OLD_PASSWORD, NEW_PASSWORD, NEW_PASSWORD);

        cy.wait('@change').then(({ response }) => {
          expect(response.statusCode).to.eq(200);
          const newToken = response.body.data.accessToken;
          expect(newToken).to.be.a('string');
          cy.window().its('sessionStorage').invoke('getItem', 'fitlife.session').should('contain', newToken);
          me(newToken).its('status').should('eq', 200);
        });
        cy.get('.toast').should('contain', 'Password changed.');

        // This tab stays logged in; the other session has ended.
        cy.reload();
        cy.location('pathname').should('eq', '/pages/account/settings.html');
        cy.get('.profile').should('contain', employee.fullName);
        me(otherToken).then((answer) => {
          expect(answer.status).to.eq(401);
          expect(answer.body.error.code).to.eq('SESSION_REVOKED');
        });
        loginStatus(employee.email, OLD_PASSWORD).should('eq', 401);
        loginStatus(employee.email, NEW_PASSWORD).should('eq', 200);
      });
    });
  });

  it('ST-UC2.4-02 (TC-UC2.4-02) a staff user logs in with the new password after the change', () => {
    cy.waitForLoginLimit(5);
    cy.newEmployee(OLD_PASSWORD).then((employee) => {
      cy.loginWith(employee.email, OLD_PASSWORD);
      openSettings();
      fillCard(OLD_PASSWORD, NEW_PASSWORD, NEW_PASSWORD);
      cy.wait('@change').its('response.statusCode').should('eq', 200);
      cy.get('.toast').should('contain', 'Password changed.');
      cy.logout();

      cy.get('#email').type(employee.email);
      cy.get('#password').type(OLD_PASSWORD, { log: false });
      cy.get('#login-form [type="submit"]').click();
      cy.wait('@login').its('response.statusCode').should('eq', 401);

      cy.get('#password').clear();
      cy.get('#password').type(NEW_PASSWORD, { log: false });
      cy.get('#login-form [type="submit"]').click();
      cy.wait('@login').its('response.statusCode').should('eq', 200);
      cy.location('pathname').should('eq', '/pages/staff/home.html');
    });
  });

  it('ST-UC2.4-03 (TC-UC2.4-03) a wrong current password is refused', () => {
    cy.waitForLoginLimit(3);
    cy.newEmployee(OLD_PASSWORD).then((employee) => {
      cy.loginWith(employee.email, OLD_PASSWORD).then(({ accessToken }) => {
        openSettings();
        fillCard('wrong123', NEW_PASSWORD, NEW_PASSWORD);

        cy.wait('@change').then(({ response }) => {
          expect(response.statusCode).to.eq(401);
          expect(response.body.error.code).to.eq('INVALID_CREDENTIALS');
        });
        cardError().should('contain', 'The current password is wrong.');
        // Still logged in, and the password is the same: the token signed with it still works.
        cy.location('pathname').should('eq', '/pages/account/settings.html');
        me(accessToken).its('status').should('eq', 200);
      });
    });
  });

  it('ST-UC2.4-04 (TC-UC2.4-04) an invalid or not matching new password is refused', () => {
    cy.waitForLoginLimit(3);
    cy.newEmployee(OLD_PASSWORD).then((employee) => {
      cy.loginWith(employee.email, OLD_PASSWORD).then(({ accessToken }) => {
        openSettings();
        for (const password of ['abc12', 'abcdefgh', '12345678']) {
          fillCard(OLD_PASSWORD, password, password);
          cardError().should('contain', RULE);
        }
        fillCard(OLD_PASSWORD, NEW_PASSWORD, 'Fitlife2027');
        cardError().should('contain', 'The two new passwords do not match.');
        cy.get('@change.all').should('have.length', 0);

        // The API applies the same rule when the request is sent anyway.
        changePassword(accessToken, OLD_PASSWORD, 'abcdefgh').then((res) => {
          expect(res.status).to.eq(422);
          expect(res.body.error.code).to.eq('VALIDATION_ERROR');
        });
        me(accessToken).its('status').should('eq', 200);
      });
    });
  });

  it('ST-UC2.4-05 (TC-UC2.4-05) empty fields send no request', () => {
    cy.waitForLoginLimit(3);
    cy.newEmployee(OLD_PASSWORD).then((employee) => {
      cy.loginWith(employee.email, OLD_PASSWORD).then(({ accessToken }) => {
        openSettings();
        fillCard('', '', '');
        cardError().should('contain', 'Enter your current password.');
        fillCard(OLD_PASSWORD, '', '');
        cardError().should('contain', RULE);
        cy.get('@change.all').should('have.length', 0);
        me(accessToken).its('status').should('eq', 200);
      });
    });
  });

  it('ST-UC2.4-06 (TC-UC2.4-06) the password cannot be changed without a valid session', () => {
    cy.waitForLoginLimit(5);
    cy.request({
      method: 'POST',
      url: '/api/v1/auth/password/change',
      body: { currentPassword: OLD_PASSWORD, newPassword: NEW_PASSWORD },
      failOnStatusCode: false,
    }).then((res) => {
      expect(res.status).to.eq(401);
      expect(res.body.error.code).to.eq('UNAUTHENTICATED');
    });

    cy.newEmployee(OLD_PASSWORD).then((employee) => {
      cy.request('POST', '/api/v1/auth/login', { email: employee.email, password: OLD_PASSWORD }).then((first) => {
        cy.request('POST', '/api/v1/auth/login', { email: employee.email, password: OLD_PASSWORD }).then((second) => {
          // The second session changes the password, so the first one is revoked.
          changePassword(second.body.data.accessToken, OLD_PASSWORD, NEW_PASSWORD).its('status').should('eq', 200);
          changePassword(first.body.data.accessToken, OLD_PASSWORD, 'Other2026b').then((res) => {
            expect(res.status).to.eq(401);
            expect(res.body.error.code).to.eq('SESSION_REVOKED');
          });
          loginStatus(employee.email, NEW_PASSWORD).should('eq', 200);
        });
      });
    });
  });
});
