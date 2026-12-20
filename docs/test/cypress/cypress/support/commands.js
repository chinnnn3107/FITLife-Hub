// Shared commands of all system tests. Read README.md before adding one.
//   cy.loginAs(role)     role = a key of fixtures/accounts.json; signs in through the API (no screen)
//   cy.apiAs(role, method, path, body) calls the API with the session of that role: test data and permission checks
//   cy.logout()          clicks the log-out button of the portal
//   cy.setLanguage(lang) 'vi' (default) or 'en', for the next pages of this test
//   cy.waitForLoading()  waits until spinners and table skeletons are gone
//   cy.resetData()       rebuilds the database (DELETES all data); use in before(), not beforeEach()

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

// The first call of a role signs in and leaves the current page: make it before cy.visit. Later calls keep the page.
// Returns the response, also a 4xx.
let tokens = {};
Cypress.Commands.add('apiAs', (role, method, path, body) => {
  if (!tokens[role]) {
    cy.loginAs(role);
    cy.getAllSessionStorage().then((all) => {
      tokens[role] = JSON.parse(all[Cypress.config('baseUrl')]['fitlife.session']).token;
    });
  }
  return cy.then(() => cy.request({
    method,
    url: `/api/v1${path}`,
    body,
    failOnStatusCode: false,
    headers: { Authorization: `Bearer ${tokens[role]}`, 'Accept-Language': 'en', 'Idempotency-Key': crypto.randomUUID() },
  }));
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
  cy.then(() => (tokens = {}));
  // The first query of a new database is slow: wait for it here, not in the first test.
  cy.request({ url: '/api/v1/products?branchId=1', timeout: 60000, retryOnStatusCodeFailure: true });
});
