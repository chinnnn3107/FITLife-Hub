// UC 2.6 Browse gym branches & facilities. Source test cases: docs/test/FITLife_S4-06D_Test_Cases.xlsx.
// Seed: two branches; "Sàn Boxing" belongs to no branch. The tests set the number of people themselves (run them between 06:05 and 22:00).
const PHU_NHUAN = 'FITLife Phú Nhuận';
const THAO_DIEN = 'FITLife Thảo Điền';

describe('UC 2.6 Browse gym branches & facilities', () => {
  before(() => {
    cy.resetData();
    cy.apiAs('admin', 'GET', '/branches');
  });

  beforeEach(() => cy.setLanguage('en'));

  const open = (hash = '') => {
    cy.visit(`/pages/public/home.html${hash}`);
    cy.get('#branch-list > *').should('exist');
  };
  const card = (name) => cy.contains('#branch-list > details', name);
  const amenitiesAre = (id, names) => {
    cy.get(`#branch-${id} .landing-amenities > *`).should((tags) => {
      expect([...tags].map((x) => x.textContent).sort()).to.deep.eq([...names].sort());
    });
  };

  it('ST-UC2.6-01 (TC-UC2.6-01) a visitor sees the name, address, phone number and opening hours of each branch', () => {
    open();
    cy.get('#branch-list > details').should('have.length', 2);
    card(THAO_DIEN).should('have.attr', 'open');
    card(THAO_DIEN).should('contain', '12 Quốc Hương').and('contain', '028 3822 1001').and('contain', '06:00 – 22:00');
    card(PHU_NHUAN).should('contain', '45 Phan Xích Long').and('contain', '028 3896 2002');
    cy.get('#login-form').should('not.exist');
  });

  it('ST-UC2.6-02 (TC-UC2.6-02) each branch shows its own amenities only', () => {
    open();
    amenitiesAre(1, ['Phòng gym', 'Phòng Yoga', 'Phòng xông hơi']);
    cy.contains('#branch-links a', PHU_NHUAN).click();
    card(PHU_NHUAN).should('have.attr', 'open');
    cy.get('#branch-2').contains('summary', 'See amenities & services').click();
    cy.get('#branch-2 .landing-amenities').should('be.visible');
    amenitiesAre(2, ['Phòng gym', 'Phòng xông hơi', 'Hồ bơi']);
    cy.get('#branch-list').should('not.contain', 'Sàn Boxing');
  });

  it('ST-UC2.6-03 (TC-UC2.6-02) boundary: half of the capacity is Moderate, one place more is Quiet', () => {
    cy.task('sql', `UPDATE dbo.CHECK_IN SET CheckOutTime = GETDATE() WHERE CheckOutTime IS NULL;
      INSERT INTO dbo.CHECK_IN (MemberID, BranchID, CheckInTime) VALUES (4, 2, DATEADD(MINUTE, -1, GETDATE()))`);
    for (const [maxCapacity, level, rate] of [[2, 'Moderate', 50], [3, 'Quiet', 33]]) {
      cy.apiAs('admin', 'PATCH', '/branches/2', { maxCapacity }).its('status').should('eq', 200);
      open();
      card(PHU_NHUAN).find('summary').first().should('contain', level);
      cy.get('#branch-2 .landing-meter').should('have.attr', 'aria-label', `Live occupancy ${rate}%`);
    }
    cy.apiAs('admin', 'PATCH', '/branches/2', { maxCapacity: 250 });
  });

  it('ST-UC2.6-04 (TC-UC2.6-03) a signed-in member gets the same branches', () => {
    cy.loginAs('member');
    open();
    cy.get('#branch-list > details').should('have.length', 2);
    card(PHU_NHUAN).should('contain', '45 Phan Xích Long').and('contain', '06:00 – 22:00');
    amenitiesAre(1, ['Phòng gym', 'Phòng Yoga', 'Phòng xông hơi']);
  });

  it('ST-UC2.6-05 (TC-UC2.6-04) a new phone number is shown at once and the other branch keeps its own', () => {
    cy.apiAs('admin', 'PATCH', '/branches/1', { phoneNumber: '028 3822 9999' }).its('status').should('eq', 200);
    open();
    card(THAO_DIEN).should('contain', '028 3822 9999').and('not.contain', '028 3822 1001');
    card(PHU_NHUAN).should('contain', '028 3896 2002');
    cy.apiAs('admin', 'PATCH', '/branches/1', { phoneNumber: '028 3822 1001' });
  });

  it('ST-UC2.6-06 (TC-UC2.6-05) without any branch the page says that locations are coming soon', () => {
    // Branches are never deleted (BRA-01), so the empty list is stubbed; the screen is real.
    cy.intercept('GET', '**/api/v1/branches', { data: [] });
    open();
    cy.get('#branch-list').should('contain', 'Locations Coming Soon').find('details').should('not.exist');
    cy.get('#branch-links').should('not.be.visible');
  });

  it('ST-UC2.6-07 (TC-UC2.6-06) a link to an unknown branch says so and still shows the list', () => {
    open('#branch-9999');
    cy.get('#branch-list').should('contain', 'Branch not found');
    cy.get('#branch-list > details').should('have.length', 2);
    cy.request({ url: '/api/v1/branches/9999', failOnStatusCode: false }).then(({ status, body }) => {
      expect([status, body.error.code]).to.deep.eq([404, 'NOT_FOUND']);
      expect(body).not.to.have.property('data');
    });
    cy.request({ url: '/api/v1/branches/abc', failOnStatusCode: false }).its('status').should('eq', 422);
  });

  it('ST-UC2.6-08 (TC-UC2.6-07) the page is read-only, and a visitor, a Member or a Receptionist cannot change a branch', () => {
    open();
    cy.contains('#branches button', /Add|Edit|Delete/).should('not.exist');
    cy.request({ method: 'PATCH', url: '/api/v1/branches/1', body: { maxCapacity: 1 }, failOnStatusCode: false }).its('status').should('eq', 401);
    for (const role of ['member', 'receptionist']) cy.apiAs(role, 'PATCH', '/branches/1', { maxCapacity: 1 }).its('status').should('eq', 403);
    cy.request('/api/v1/branches/1').its('body.data.maxCapacity').should('eq', 300);
  });
});
