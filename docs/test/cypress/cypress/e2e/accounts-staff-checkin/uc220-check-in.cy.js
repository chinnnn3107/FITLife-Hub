// UC 2.20 Process member check-in/check-out, at the desk of the Receptionist of branch 1 (FITLife Thảo Điền).
// Source test cases: docs/test/FITLife_S4-06A_Test_Cases.xlsx. Members of the demo seed (src/database/README.md, section 7).
// Each test first puts its member inside or outside the gym through the API, so the order of the tests does not matter.
// The branches open 06:00-22:00: outside these hours every check-in is refused, so run this spec in the daytime.
describe('UC 2.20 Process member check-in/check-out', () => {
  // ---- Test data (demo seed) ----
  const hung = { memberId: 1, code: 'FL-00001', phone: '0901234567', fullName: 'Hoàng Gia Hưng' }; // Gym 12 months valid
  const huy = { memberId: 3, phone: '0987654321', fullName: 'Lý Gia Huy' }; // only expired packages
  const vy = { memberId: 4, phone: '0933456789', fullName: 'Bùi Khánh Vy' }; // Gym 12 months valid
  let accounts;

  before(() => {
    const hour = new Date().getHours();
    expect(hour >= 6 && hour < 22, 'the branches are open (06:00-22:00)').to.eq(true);
    cy.fixture('accounts').then((data) => (accounts = data));
  });

  // ST-UC2.20-05 locks memberToLock: unlock it even when the test failed.
  after(() => {
    cy.apiAs('admin', { method: 'PATCH', url: `/accounts/${accounts.memberToLock.accountId}/status`, body: { status: 'ACTIVE' } });
  });

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('GET', '**/api/v1/check-ins/eligibility*').as('eligibility');
    cy.intercept('POST', '**/api/v1/check-ins').as('checkIn');
    cy.intercept('POST', '**/api/v1/check-ins/check-out').as('checkOut');
  });

  function openDesk() {
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/checkin.html');
    cy.get('#occupancy').should('not.have.text', '—');
  }

  // Answers 409 when the member is not inside: that is fine, they are outside afterwards.
  function checkOutByApi(memberId) {
    cy.apiAs('receptionist', { method: 'POST', url: '/check-ins/check-out', body: { memberId } });
  }

  function checkInByApi(role, memberId) {
    cy.apiAs(role, { method: 'POST', url: '/check-ins', body: { memberId } }).its('status').should('eq', 201);
  }

  function scan(text) {
    cy.get('#scan-input').clear().type(`${text}{enter}`);
  }

  it('ST-UC2.20-01 (TC-UC2.20-01) check in by QR code', () => {
    checkOutByApi(hung.memberId);
    openDesk();
    cy.get('#occupancy')
      .invoke('text')
      .then((text) => {
        const countBefore = parseInt(text, 10);

        scan(hung.code);
        cy.wait('@eligibility').its('response.statusCode').should('eq', 200);
        cy.get('#result').should('be.visible').and('contain', hung.fullName).and('contain', 'Ready to check in');
        cy.get('#result .checkin-checks__item.is-ok').should('have.length', 4);
        cy.contains('#result button', 'Record check-in').click();

        cy.wait('@checkIn').its('response.statusCode').should('eq', 201);
        cy.contains('.toast', `${hung.fullName} checked in.`).should('be.visible');
        cy.get('#result').should('not.be.visible');
        cy.contains('#feed li', hung.fullName).should('contain', 'IN');
        cy.get('#occupancy').should('contain', `${countBefore + 1} /`);
      });
  });

  it('ST-UC2.20-02 (TC-UC2.20-02) check in by phone number', () => {
    checkOutByApi(vy.memberId);
    openDesk();

    scan(vy.phone);
    cy.get('#result').should('contain', vy.fullName).and('contain', 'Ready to check in');
    cy.contains('#result button', 'Record check-in').click();

    cy.wait('@checkIn').its('response.statusCode').should('eq', 201);
    cy.contains('.toast', `${vy.fullName} checked in.`).should('be.visible');
    cy.contains('#feed li', vy.fullName).should('contain', 'IN');
  });

  it('ST-UC2.20-03 (TC-UC2.20-03) an unknown member or a wrong input format is refused', () => {
    openDesk();

    scan('hello');
    cy.contains('.toast', 'Scan the QR code (FL-xxxxx) or type a 10-digit phone number.').should('be.visible');
    cy.get('@eligibility.all').should('have.length', 0);

    scan('FL-99999');
    cy.wait('@eligibility').its('response.statusCode').should('eq', 404);
    cy.contains('.toast', 'No member matches this QR code or phone number.').should('be.visible');
    cy.get('#result').should('not.be.visible');
  });

  it('ST-UC2.20-04 (TC-UC2.20-04) a member without a valid package cannot check in', () => {
    openDesk();

    scan(huy.phone);

    cy.get('#result').should('contain', huy.fullName).and('contain', 'Package expired').and('contain', 'Check-in refused');
    cy.get('#result').should('contain', 'The member has no purchased package valid today. Entry refused.');
    cy.contains('#result button', 'Check in (not eligible)').should('be.disabled');
    cy.contains('#result a', 'Renew at the counter').should('have.attr', 'href').and('contain', 'pages/staff/checkout.html');
    cy.get('@checkIn.all').should('have.length', 0);
  });

  it('ST-UC2.20-05 (TC-UC2.20-05) a member whose account is disabled cannot check in', () => {
    cy.apiAs('admin', { method: 'PATCH', url: `/accounts/${accounts.memberToLock.accountId}/status`, body: { status: 'DISABLED' } })
      .its('status')
      .should('eq', 200);
    openDesk();

    scan(`FL-${accounts.memberToLock.memberId}`);

    cy.get('#result').should('contain', accounts.memberToLock.fullName).and('contain', 'Account disabled');
    cy.get('#result').should('contain', "The member's account is disabled. Entry refused.");
    cy.contains('#result button', 'Check in (not eligible)').should('be.disabled');
    cy.contains('#result a', 'Renew at the counter').should('not.exist');
    cy.get('@checkIn.all').should('have.length', 0);
  });

  it('ST-UC2.20-06 (TC-UC2.20-06) a member already inside another branch cannot check in again', () => {
    checkOutByApi(vy.memberId);
    checkInByApi('receptionist2', vy.memberId);
    openDesk();

    scan(vy.phone);

    cy.get('#result').should('contain', vy.fullName).and('contain', 'Already inside').and('contain', 'Check out first');
    cy.get('#result').should('contain', 'Entered FITLife Phú Nhuận at');
    cy.contains('#result button', 'Check out now').should('be.visible');
    cy.contains('#result button', 'Record check-in').should('not.exist');
  });

  it('ST-UC2.20-07 (TC-UC2.20-07) the Receptionist records the exit of a member inside', () => {
    checkOutByApi(hung.memberId);
    checkInByApi('receptionist', hung.memberId);
    openDesk();

    scan(hung.code);
    cy.contains('#result button', 'Check out now').click();

    cy.wait('@checkOut').its('response.statusCode').should('eq', 200);
    cy.contains('.toast', `Exit of ${hung.fullName} recorded.`).should('be.visible');
    cy.contains('#feed li', hung.fullName).should('contain', 'OUT');
  });

  it('ST-UC2.20-08 (TC-UC2.20-08) recording the exit of a member without an open check-in is refused', () => {
    openDesk();

    cy.get('#scan-input').type(huy.phone);
    cy.get('#exit-btn').click();

    cy.wait('@checkOut').its('response.statusCode').should('eq', 409);
    cy.contains('.toast', 'The member has no open check-in.').should('be.visible');
  });

  it('ST-UC2.20-09 (TC-UC2.20-14) a PT cannot open the check-in desk', () => {
    cy.loginAs('pt');

    cy.visit('/pages/staff/checkin.html');

    cy.location('pathname').should('eq', '/pages/staff/home.html');
    cy.get('a[href$="pages/staff/checkin.html"]').should('not.exist');
  });
});
