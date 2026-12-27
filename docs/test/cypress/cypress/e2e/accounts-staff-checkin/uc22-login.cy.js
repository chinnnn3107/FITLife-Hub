// UC 2.2 Log in & access role portal. Model spec: copy its shape for the other use cases.
// Source test cases: docs/test/FITLife_S4-06A_Test_Cases.xlsx (the accounts follow the current demo seed).
// The API allows 10 logins per minute: this spec logs in through the screen 8 times, the rest goes through the API.
describe('UC 2.2 Log in & access role portal', () => {
  let accounts;
  let password;

  before(() => {
    cy.fixture('accounts').then((data) => (accounts = data));
    cy.env(['FITLIFE_PASSWORD']).then((env) => (password = env.FITLIFE_PASSWORD));
    // 8 screen logins and 1 API login: start with a full minute, whatever the spec before used.
    cy.waitForLoginLimit(9);
  });

  // ST-UC2.2-08 and -10 lock memberToLock: unlock it even when a test failed.
  after(() => {
    setAccountStatus(accounts.memberToLock.accountId, 'ACTIVE');
  });

  function setAccountStatus(accountId, status) {
    cy.apiAs('admin', { method: 'PATCH', url: `/accounts/${accountId}/status`, body: { status } })
      .its('status')
      .should('eq', 200);
  }

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('POST', '**/api/v1/auth/login').as('login');
    cy.visit('/index.html');
  });

  function submit(email, pass) {
    cy.get('#email').clear();
    if (email) cy.get('#email').type(email);
    cy.get('#password').clear();
    if (pass) cy.get('#password').type(pass, { log: false, parseSpecialCharSequences: false });
    cy.get('#login-form [type="submit"]').click();
  }

  it('ST-UC2.2-01 (TC-UC2.2-01) a member logs in and opens the member portal', () => {
    submit(accounts.member.email, password);
    cy.wait('@login').its('response.statusCode').should('eq', 200);
    cy.location('pathname').should('eq', '/pages/member/home.html');
    cy.get('.profile').should('contain', accounts.member.fullName);
    cy.get('a[href*="pages/management/"], a[href*="pages/staff/"]').should('not.exist');
  });

  it('ST-UC2.2-02 (TC-UC2.2-02, TC-UC2.2-09) staff open their own portal and no screen of another role', () => {
    submit(accounts.receptionist.email, password);
    cy.location('pathname').should('eq', '/pages/staff/home.html');
    cy.get('a[href$="pages/staff/checkin.html"]').should('exist');
    cy.visit('/pages/management/payroll.html');
    cy.location('pathname').should('eq', '/pages/staff/home.html');
    cy.logout();

    submit(accounts.admin.email, password);
    cy.location('pathname').should('eq', '/pages/management/dashboard.html');
    cy.get('a[href$="pages/management/staff.html"]').should('exist');
    cy.get('a[href$="pages/staff/checkin.html"]').should('not.exist');
  });

  it('ST-UC2.2-03 (TC-UC2.2-03) a wrong password shows the generic message', () => {
    submit(accounts.member.email, 'wrong123');
    cy.wait('@login').its('response.statusCode').should('eq', 401);
    cy.get('#login-notice').should('contain', 'Wrong credentials').and('contain', 'The email or password is incorrect.');
    cy.get('#login-form').should('be.visible');
    cy.window().its('sessionStorage').invoke('getItem', 'fitlife.session').should('be.null');
  });

  it('ST-UC2.2-04 (TC-UC2.2-05) empty or invalid fields send no request', () => {
    submit('', '');
    cy.contains('.field__error', 'Enter your email.').should('be.visible');
    cy.contains('.field__error', 'Enter your password.').should('be.visible');
    submit('hung.hoang', 'x');
    cy.contains('.field__error', 'Enter a valid email').should('be.visible');
    submit(accounts.member.email, '');
    cy.contains('.field__error', 'Enter your password.').should('be.visible');
    cy.get('@login.all').should('have.length', 0);
  });

  it('ST-UC2.2-05 (TC-UC2.2-08) an employee who has left cannot log in', () => {
    submit(accounts.leftEmployee.email, password);
    cy.wait('@login').its('response.statusCode').should('eq', 403);
    cy.get('#login-notice').should('contain', 'Account locked');
    cy.location('pathname').should('match', /^\/(index\.html)?$/);
  });

  it('ST-UC2.2-06 (TC-UC2.2-04) an email that is not registered gets the same generic message', () => {
    submit('nobody.fitlife@gmail.com', 'abc12345');

    cy.wait('@login').its('response.statusCode').should('eq', 401);
    cy.get('#login-notice').should('contain', 'Wrong credentials').and('contain', 'The email or password is incorrect.');
    cy.get('#login-notice').should('not.contain', 'not registered');
    cy.get('#forgot-link').click();
    cy.get('#recover-dialog').should('be.visible');
  });

  it('ST-UC2.2-07 (TC-UC2.2-06) SQL injection in the fields logs nobody in', () => {
    submit("' OR '1'='1", "' OR '1'='1");
    cy.contains('.field__error', 'Enter a valid email').should('be.visible');
    cy.get('@login.all').should('have.length', 0);

    submit(accounts.member.email, "' OR '1'='1");

    cy.wait('@login').its('response.statusCode').should('eq', 401);
    cy.get('#login-notice').should('contain', 'The email or password is incorrect.');
    cy.window().its('sessionStorage').invoke('getItem', 'fitlife.session').should('be.null');
  });

  it('ST-UC2.2-08 (TC-UC2.2-07) a disabled member account cannot log in', () => {
    setAccountStatus(accounts.memberToLock.accountId, 'DISABLED');

    submit(accounts.memberToLock.email, password);

    cy.wait('@login').its('response.statusCode').should('eq', 403);
    cy.get('#login-notice').should('contain', 'Account locked');
    cy.window().its('sessionStorage').invoke('getItem', 'fitlife.session').should('be.null');
  });

  // On localhost (DEV_MODE, js/config.js) the shell opens a mock preview user when nobody is logged in, so Back and
  // the typed URL show a portal page here and not the login page. What is checked is that the member's own token is gone.
  it('ST-UC2.2-09 (TC-UC2.2-10) logout ends the session', () => {
    let memberToken;
    cy.intercept('POST', '**/api/v1/auth/logout').as('logout');
    cy.loginAs('member');
    cy.visit('/pages/member/home.html');
    cy.get('.profile').should('contain', accounts.member.fullName);
    cy.window()
      .its('sessionStorage')
      .invoke('getItem', 'fitlife.session')
      .then((text) => (memberToken = JSON.parse(text).token));

    cy.logout();

    cy.wait('@logout').its('response.statusCode').should('eq', 204);
    cy.window().its('sessionStorage').invoke('getItem', 'fitlife.session').should('be.null');
    cy.go('back');
    cy.window().its('sessionStorage').invoke('getItem', 'fitlife.session').should('not.contain', memberToken);
    cy.visit('/pages/member/home.html');
    cy.window().its('sessionStorage').invoke('getItem', 'fitlife.session').should('not.contain', memberToken);
  });

  it('ST-UC2.2-10 (TC-UC2.2-11) the open session ends when the Admin locks the account', () => {
    setAccountStatus(accounts.memberToLock.accountId, 'ACTIVE');
    cy.loginAs('memberToLock');
    cy.visit('/pages/member/home.html');
    cy.get('.profile').should('contain', accounts.memberToLock.fullName);

    setAccountStatus(accounts.memberToLock.accountId, 'DISABLED');
    cy.reload();

    cy.location('search').should('contain', 'reason=session-expired');
    cy.get('#login-notice').should('contain', 'Session expired');
    cy.get('#login-form').should('be.visible');
  });
});
