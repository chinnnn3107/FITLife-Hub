// UC 2.3 Recover password. Source test cases: docs/test/FITLife_S4-06A_Test_Cases.xlsx.
// A demo account cannot get its password back (abc123 is shorter than the password rule), so every test
// changes the password of a new Receptionist made by cy.newEmployee, not of an account of fixtures/accounts.json.
// The reset link is read from the server log (README.md, section 3).
// Login, "Forgot password" and reset share 10 requests per minute: each test first waits for enough of them.
// Not automated: TC-UC2.3-06 (needs a second API with a wrong SMTP_HOST) and the 30-minute expiry of TC-UC2.3-04.
describe('UC 2.3 Recover password', () => {
  const OLD_PASSWORD = 'Start2026a';
  const NEW_PASSWORD = 'Fitlife2026';
  const OTHER_PASSWORD = 'Fitlife2027';
  const UNKNOWN_EMAIL = 'nobody.fitlife@gmail.com';
  let accounts;

  before(() => {
    cy.fixture('accounts').then((data) => (accounts = data));
  });

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('POST', '**/api/v1/auth/password/forgot').as('forgot');
    cy.intercept('POST', '**/api/v1/auth/password/reset').as('reset');
    cy.intercept('POST', '**/api/v1/auth/login').as('login');
  });

  // The link of the email points to CLIENT_URL; the test opens the same page on the Cypress server.
  // When the reset page is already open, a new #token only changes the hash: reload so the page reads it.
  function openResetPage(link) {
    cy.visit('/pages/public/reset-password.html' + link.slice(link.indexOf('#')));
    cy.reload();
  }

  function loginStatus(email, password) {
    return cy
      .request({ method: 'POST', url: '/api/v1/auth/login', body: { email, password }, failOnStatusCode: false })
      .its('status');
  }

  function askForLink(email) {
    cy.get('#forgot-link').click();
    cy.get('#recover-dialog').should('be.visible');
    cy.get('#recover-email').clear();
    cy.get('#recover-email').type(email);
    cy.get('#recover-form [type="submit"]').click();
  }

  function enterNewPassword(password, repeat) {
    cy.get('#newPassword').clear();
    if (password) cy.get('#newPassword').type(password);
    cy.get('#repeatPassword').clear();
    if (repeat) cy.get('#repeatPassword').type(repeat);
    cy.get('#reset-form [type="submit"]').click();
  }

  function fieldError(id) {
    return cy.get(`#${id}`).siblings('.field__error');
  }

  it('ST-UC2.3-01 (TC-UC2.3-01) the user sets a new password with the emailed link', () => {
    cy.waitForLoginLimit(7);
    cy.newEmployee(OLD_PASSWORD).then((employee) => {
      cy.visit('/index.html');
      cy.newResetLink(employee.email, () => {
        askForLink(employee.email);
        cy.wait('@forgot').its('response.statusCode').should('eq', 202);
      }).then((link) => {
        cy.get('#login-notice').should('contain', 'Check your email');
        cy.get('#recover-dialog').should('not.be.visible');

        openResetPage(link);
        enterNewPassword(NEW_PASSWORD, NEW_PASSWORD);

        cy.wait('@reset').its('response.statusCode').should('eq', 204);
        cy.get('#reset-notice').should('contain', 'Password reset').and('contain', 'Earlier sessions are signed out.');
        cy.get('#reset-form').should('not.be.visible');
        loginStatus(employee.email, OLD_PASSWORD).should('eq', 401);

        cy.contains('#reset-notice a', 'Back to log in').click();
        cy.get('#email').type(employee.email);
        cy.get('#password').type(NEW_PASSWORD, { log: false });
        cy.get('#login-form [type="submit"]').click();
        cy.wait('@login').its('response.statusCode').should('eq', 200);
        cy.location('pathname').should('eq', '/pages/staff/home.html');
      });
    });
  });

  it('ST-UC2.3-02 (TC-UC2.3-02) the sessions opened before the reset end', () => {
    cy.waitForLoginLimit(7);
    cy.newEmployee(OLD_PASSWORD).then((employee) => {
      cy.loginWith(employee.email, OLD_PASSWORD).then(({ accessToken }) => {
        cy.visit('/pages/staff/home.html');
        cy.get('.profile').should('contain', employee.fullName);

        // "Browser B": the password is reset with a new link while this session is open.
        cy.setPasswordByResetLink(employee.email, NEW_PASSWORD);
        cy.reload();

        cy.location('search').should('contain', 'reason=session-expired');
        cy.get('#login-notice').should('contain', 'Session expired');
        cy.request({ url: '/api/v1/auth/me', headers: { Authorization: `Bearer ${accessToken}` }, failOnStatusCode: false }).then((res) => {
          expect(res.status).to.eq(401);
          expect(res.body.error.code).to.eq('SESSION_REVOKED');
        });
        loginStatus(employee.email, OLD_PASSWORD).should('eq', 401);
        loginStatus(employee.email, NEW_PASSWORD).should('eq', 200);
      });
    });
  });

  it('ST-UC2.3-03 (TC-UC2.3-03) an unknown or inactive email gets the same answer and no link', () => {
    const emails = [UNKNOWN_EMAIL, accounts.leftEmployee.email];
    const linksBefore = {};
    cy.waitForLoginLimit(3);
    for (const email of emails) {
      cy.task('resetLinks', email).then((links) => (linksBefore[email] = links.length));
    }
    cy.visit('/index.html');

    // The answer for a registered, active email, to compare with.
    askForLink(accounts.member.email);
    cy.wait('@forgot').then(({ response }) => {
      expect(response.statusCode).to.eq(202);
      const message = response.body.data.message;

      for (const email of emails) {
        cy.reload();
        askForLink(email);
        cy.wait('@forgot').then((call) => {
          expect(call.response.statusCode).to.eq(202);
          expect(call.response.body.data.message).to.eq(message);
        });
        cy.get('#login-notice').should('contain', 'Check your email');
      }
    });

    // The link of an active account is written at once; give the log a moment, then nothing new may be there.
    cy.wait(1500);
    for (const email of emails) {
      cy.task('resetLinks', email).then((links) => expect(links.length, `reset links of ${email}`).to.eq(linksBefore[email]));
    }
  });

  it('ST-UC2.3-04 (TC-UC2.3-04) a used, changed or missing link is refused', () => {
    cy.waitForLoginLimit(9);
    cy.newEmployee(OLD_PASSWORD).then((employee) => {
      // The link is used once.
      cy.newResetLink(employee.email, () => {
        cy.request('POST', '/api/v1/auth/password/forgot', { email: employee.email });
      }).then((usedLink) => {
        const token = decodeURIComponent(usedLink.split('#token=')[1]);
        cy.request('POST', '/api/v1/auth/password/reset', { resetToken: token, newPassword: NEW_PASSWORD });

        openResetPage(usedLink);
        enterNewPassword(OTHER_PASSWORD, OTHER_PASSWORD);
        cy.wait('@reset').its('response.statusCode').should('eq', 401);
        cy.get('#reset-notice').should('contain', 'Link expired').and('contain', 'has expired or was already used');
        cy.get('#reset-form').should('not.be.visible');
      });

      // A new link with one character of the token changed.
      cy.newResetLink(employee.email, () => {
        cy.request('POST', '/api/v1/auth/password/forgot', { email: employee.email });
      }).then((link) => {
        // Not the last character: its last bits may not count in base64url.
        const i = link.length - 10;
        const changed = link.slice(0, i) + (link[i] === 'A' ? 'B' : 'A') + link.slice(i + 1);
        openResetPage(changed);
        enterNewPassword(OTHER_PASSWORD, OTHER_PASSWORD);
        cy.wait('@reset').then(({ response }) => {
          expect(response.statusCode).to.eq(401);
          expect(response.body.error.code).to.eq('TOKEN_EXPIRED');
        });
        cy.get('#reset-notice').should('contain', 'Link expired');
      });

      // Without a token the page says the same at once and offers a new link.
      cy.visit('/pages/public/reset-password.html');
      cy.get('#reset-notice').should('contain', 'Link expired');
      cy.get('#reset-form').should('not.be.visible');
      cy.contains('#reset-notice a', 'Send a new link').click();
      cy.get('#recover-dialog').should('be.visible');

      // The refused attempts did not change the password.
      loginStatus(employee.email, OTHER_PASSWORD).should('eq', 401);
      loginStatus(employee.email, NEW_PASSWORD).should('eq', 200);
    });
  });

  it('ST-UC2.3-05 (TC-UC2.3-05) a new password that breaks the rules is refused', () => {
    cy.waitForLoginLimit(7);
    cy.newEmployee(OLD_PASSWORD).then((employee) => {
      cy.newResetLink(employee.email, () => {
        cy.request('POST', '/api/v1/auth/password/forgot', { email: employee.email });
      }).then((link) => {
        openResetPage(link);

        // Checked on the page, no request.
        enterNewPassword('', '');
        fieldError('newPassword').should('contain', 'Enter your password.');
        enterNewPassword(NEW_PASSWORD, OTHER_PASSWORD);
        fieldError('repeatPassword').should('contain', 'The two passwords are not the same.');
        cy.get('@reset.all').should('have.length', 0);

        // Checked by the API: 422 and the broken rule under the field.
        const cases = [
          { password: 'abc12', rule: 'at least 8 characters' },
          { password: 'abcdefgh', rule: 'must contain a digit' },
          { password: '12345678', rule: 'must contain a letter' },
        ];
        for (const item of cases) {
          enterNewPassword(item.password, item.password);
          cy.wait('@reset').then(({ response }) => {
            expect(response.statusCode).to.eq(422);
            expect(response.body.error.code).to.eq('VALIDATION_ERROR');
          });
          fieldError('newPassword').should('contain', item.rule);
        }

        // The password was not changed, so the same link still works.
        enterNewPassword(NEW_PASSWORD, NEW_PASSWORD);
        cy.wait('@reset').its('response.statusCode').should('eq', 204);
        cy.get('#reset-notice').should('contain', 'Password reset');
      });
    });
  });

  // Uses the whole minute of the login limit: keep it the last test of the spec.
  it('ST-UC2.3-06 (TC-UC2.3-07) too many recovery requests in one minute are refused', () => {
    cy.waitForLoginLimit(11); // always waits for a new minute
    for (let i = 1; i <= 10; i += 1) {
      cy.request('POST', '/api/v1/auth/password/forgot', { email: UNKNOWN_EMAIL }).its('status').should('eq', 202);
    }
    cy.visit('/index.html');
    askForLink(UNKNOWN_EMAIL);

    cy.wait('@forgot').then(({ response }) => {
      expect(response.statusCode).to.eq(429);
      expect(response.body.error.code).to.eq('RATE_LIMITED');
    });
    cy.get('.toast').should('contain', 'Too many attempts, wait one minute.');
  });
});
