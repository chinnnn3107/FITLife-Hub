// Shared commands of all system tests. Read README.md before adding one.
//   cy.loginAs(role)     role = a key of fixtures/accounts.json; signs in through the API (no screen)
//   cy.logout()          clicks the log-out button of the portal
//   cy.setLanguage(lang) 'vi' (default) or 'en', for the next pages of this test
//   cy.waitForLoading()  waits until spinners and table skeletons are gone
//   cy.resetData()       rebuilds the database (DELETES all data); use in before(), not beforeEach()
//   cy.apiAs(role, { method, url, body })   calls the API as that role, to prepare data (url without /api/v1)
//   cy.newResetLink(email, action)          runs action(), then yields the new reset link of email from the server log
//   cy.setPasswordByResetLink(email, pass)  sets the password of an account through "Forgot password" (UC 2.3)

let language = 'vi';
beforeEach(() => {
  language = 'vi';
});

// Every page opens with the chosen language and calls the real API (public pages use mock data on localhost otherwise).
function prepare(win) {
  win.localStorage.setItem('fitlife.lang', language);
  win.localStorage.setItem('fitlife.apiBaseUrl', '/api/v1');
}

Cypress.Commands.overwrite('visit', (visit, url, options = {}) =>
  visit(url, {
    ...options,
    onBeforeLoad(win) {
      prepare(win);
      options.onBeforeLoad?.(win);
    },
  }),
);

Cypress.Commands.add('setLanguage', (lang) => {
  language = lang;
});

// The API allows 10 logins per minute and IP, so the token is cached and a 429 waits for the next minute.
function login(email, password, retry = true) {
  return cy.request({ method: 'POST', url: '/api/v1/auth/login', body: { email, password }, failOnStatusCode: false }).then((res) => {
    if (res.status === 429 && retry) return cy.wait(61000).then(() => login(email, password, false));
    expect(res.status, `login of ${email}`).to.eq(200);
    return cy.wrap(res.body.data, { log: false });
  });
}

Cypress.Commands.add('loginAs', (role) => {
  cy.session(
    ['loginAs', role],
    () => {
      cy.fixture('accounts').then((accounts) => {
        expect(accounts, `fixtures/accounts.json has "${role}"`).to.have.property(role);
        cy.env(['FITLIFE_PASSWORD']).then(({ FITLIFE_PASSWORD }) => {
          login(accounts[role].email, FITLIFE_PASSWORD).then(({ accessToken, user }) => {
            cy.visit('/index.html');
            cy.window().then((win) => {
              win.sessionStorage.setItem('fitlife.session', JSON.stringify({ token: accessToken, user }));
            });
          });
        });
      });
    },
    { cacheAcrossSpecs: true },
  );
});

Cypress.Commands.add('logout', () => {
  cy.get('.profile + button.iconbtn').filter(':visible').click();
  cy.get('#login-form').should('be.visible');
});

Cypress.Commands.add('waitForLoading', () => {
  cy.get('.is-loading, [aria-busy="true"], .table__skeleton').should('not.exist');
});

Cypress.Commands.add('resetData', () => {
  cy.task('resetData', null, { timeout: 300000 });
  Cypress.session.clearAllSavedSessions();
});

// ---- Preparing data through the API ----

// Tokens of cy.apiAs, one login per role and spec.
const apiTokens = {};

function apiToken(role) {
  if (apiTokens[role]) return cy.wrap(apiTokens[role], { log: false });
  return cy.fixture('accounts').then((accounts) => {
    expect(accounts, `fixtures/accounts.json has "${role}"`).to.have.property(role);
    return cy.env(['FITLIFE_PASSWORD']).then(({ FITLIFE_PASSWORD }) => {
      return login(accounts[role].email, FITLIFE_PASSWORD).then(({ accessToken }) => {
        apiTokens[role] = accessToken;
        return accessToken;
      });
    });
  });
}

// Does not fail on an error status: the test checks res.status itself when it matters.
Cypress.Commands.add('apiAs', (role, options) => {
  apiToken(role).then((token) => {
    cy.request({
      method: options.method || 'GET',
      url: '/api/v1' + options.url,
      body: options.body,
      headers: { Authorization: `Bearer ${token}`, 'Accept-Language': 'en' },
      failOnStatusCode: false,
    });
  });
});

// ---- Password reset link (UC 2.3) ----
// With SMTP_HOST empty the API writes the link to its log. See README.md, section 3, for the log file.

function waitForNewLink(email, countBefore, triesLeft) {
  return cy.task('resetLinks', email, { log: false }).then((links) => {
    if (links.length > countBefore) return links[links.length - 1];
    expect(triesLeft, `a new reset link of ${email} in the server log`).to.be.greaterThan(0);
    return cy.wait(500, { log: false }).then(() => waitForNewLink(email, countBefore, triesLeft - 1));
  });
}

Cypress.Commands.add('newResetLink', (email, action) => {
  cy.task('resetLinks', email).then((before) => {
    action();
    waitForNewLink(email, before.length, 20);
  });
});

Cypress.Commands.add('setPasswordByResetLink', (email, newPassword) => {
  cy.newResetLink(email, () => {
    cy.request('POST', '/api/v1/auth/password/forgot', { email });
  }).then((link) => {
    const token = decodeURIComponent(link.split('#token=')[1]);
    cy.request('POST', '/api/v1/auth/password/reset', { resetToken: token, newPassword })
      .its('status')
      .should('eq', 204);
  });
});
