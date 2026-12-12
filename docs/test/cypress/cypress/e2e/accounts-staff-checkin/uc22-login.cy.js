// UC 2.2 Log in & access role portal. Model spec: copy its shape for the other use cases.
// Source test cases: docs/test/FITLife_Test_Cases_v1.0.xlsx (the accounts follow the current demo seed).
describe('UC 2.2 Log in & access role portal', () => {
  let accounts;
  let password;

  before(() => {
    cy.fixture('accounts').then((data) => (accounts = data));
    cy.env(['FITLIFE_PASSWORD']).then((env) => (password = env.FITLIFE_PASSWORD));
  });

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
});
