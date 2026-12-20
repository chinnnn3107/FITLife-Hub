// UC 2.41 Close the loyalty year & reset points. Source test cases: docs/test/FITLife_S4-06D_Test_Cases.xlsx.
// The job runs at 00:05 on 1 January and at the start of the API. Here the points are moved to last year, then the same job runs once.
const THIS_YEAR = new Date().getFullYear();
const TIERS = { Silver: 1, Gold: 2, Platinum: 3 };

describe('UC 2.41 Close the loyalty year & reset points', () => {
  before(() => {
    cy.resetData();
    cy.apiAs('receptionist', 'GET', '/branches');
  });

  beforeEach(() => cy.setLanguage('en'));
  after(() => cy.task('sql', 'DROP TRIGGER IF EXISTS dbo.TR_Cypress_Fail'));

  /** state = { memberId: [tier, points] } of the year "year". */
  const setLoyalty = (state, year) =>
    cy.task('sql', Object.entries(state)
      .map(([id, [tier, points]]) => `UPDATE dbo.MEMBER SET TierID = ${TIERS[tier]}, LoyaltyPoints = ${points}, PointsYear = ${year} WHERE MemberID = ${id};`)
      .join('\n'));
  const loyaltyIs = (state) =>
    cy.task('sql', 'SELECT m.MemberID, t.TierName, m.LoyaltyPoints, m.PointsYear FROM dbo.MEMBER m JOIN dbo.MEMBER_TIER t ON t.TierID = m.TierID').then((rows) => {
      for (const [id, [tier, points]] of Object.entries(state)) {
        const row = rows.find((r) => r.MemberID === Number(id));
        expect([row.TierName, row.LoyaltyPoints, row.PointsYear], `member ${id}`).to.deep.eq([tier, points, THIS_YEAR]);
      }
    });
  function deskShows(memberId, text) {
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/members.html');
    cy.get('[name="memberQuery"]').type(`FL-0000${memberId}{enter}`);
    cy.get('.desk-profile').should('contain', text);
  }

  it('ST-UC2.41-01 (TC-UC2.41-03, TC-UC2.41-05) a tier is kept, raised or lowered by the points of last year and the points go to 0', () => {
    setLoyalty({ 1: ['Gold', 138], 2: ['Silver', 150], 3: ['Silver', 21], 4: ['Gold', 40], 5: ['Silver', 420] }, THIS_YEAR - 1);
    cy.task('closeLoyaltyYear').should('eq', 5);
    loyaltyIs({ 1: ['Gold', 0], 2: ['Gold', 0], 3: ['Silver', 0], 4: ['Silver', 0], 5: ['Platinum', 0] });
    deskShows(2, 'Gold tier · 0 points'); // raised
    deskShows(4, 'Silver tier · 0 points'); // lowered
    cy.loginAs('member');
    cy.visit('/pages/member/membership.html');
    cy.get('#tier').should('have.text', 'Gold'); // kept
    cy.get('#tier-sub').should('have.text', '0 points · 5% off');
  });

  it('ST-UC2.41-02 (TC-UC2.41-04) boundary: 99 points give Silver, 100 and 299 Gold, 300 Platinum', () => {
    setLoyalty({ 1: ['Gold', 99], 2: ['Silver', 100], 3: ['Silver', 299], 4: ['Gold', 300] }, THIS_YEAR - 1);
    cy.task('closeLoyaltyYear').should('eq', 4);
    loyaltyIs({ 1: ['Silver', 0], 2: ['Gold', 0], 3: ['Gold', 0], 4: ['Platinum', 0] });
    deskShows(1, 'Silver tier · 0 points');
    deskShows(4, 'Platinum tier · 0 points');
  });

  it('ST-UC2.41-03 (TC-UC2.41-06) no points last year, or points of two years ago, give the lowest tier', () => {
    setLoyalty({ 2: ['Gold', 0] }, THIS_YEAR - 1);
    setLoyalty({ 3: ['Gold', 250] }, THIS_YEAR - 2);
    cy.task('closeLoyaltyYear').should('eq', 2);
    loyaltyIs({ 2: ['Silver', 0], 3: ['Silver', 0] });
    deskShows(3, 'Silver tier · 0 points');
  });

  it('ST-UC2.41-04 (TC-UC2.41-07) a second run leaves the members alone and keeps the points of the new year', () => {
    setLoyalty({ 1: ['Gold', 138] }, THIS_YEAR - 1);
    cy.task('closeLoyaltyYear').should('eq', 1);
    cy.apiAs('receptionist', 'POST', '/invoices', {
      memberId: 1, discountAmount: 0, paymentMethod: 'CASH', expectedTotalAmount: 285000, lines: [{ type: 'PRODUCT', variantId: 5, quantity: 2 }],
    }).its('status').should('eq', 201);
    cy.task('closeLoyaltyYear').should('eq', 0);
    loyaltyIs({ 1: ['Gold', 2] });
    deskShows(1, 'Gold tier · 2 points');
  });

  it('ST-UC2.41-05 (TC-UC2.41-02) an invoice before the job closes the year of that member first', () => {
    setLoyalty({ 2: ['Silver', 140] }, THIS_YEAR - 1);
    const sale = { memberId: 2, discountAmount: 0, lines: [{ type: 'PRODUCT', variantId: 5, quantity: 2 }] };
    cy.apiAs('receptionist', 'POST', '/invoices/preview', sale).its('body.data.totalAmount').should('eq', 285000); // the 5% of Gold
    cy.apiAs('receptionist', 'POST', '/invoices', { ...sale, paymentMethod: 'CASH', expectedTotalAmount: 285000 }).its('status').should('eq', 201);
    loyaltyIs({ 2: ['Gold', 2] }); // not 142
    cy.task('closeLoyaltyYear').should('eq', 0);
    deskShows(2, 'Gold tier · 2 points');
  });

  it('ST-UC2.41-06 (TC-UC2.41-01) before 1 January nothing changes, and nobody can start the job', () => {
    setLoyalty({ 1: ['Gold', 138], 5: ['Silver', 40] }, THIS_YEAR);
    cy.task('closeLoyaltyYear').should('eq', 0);
    loyaltyIs({ 1: ['Gold', 138], 5: ['Silver', 40] });
    for (const path of ['/jobs/loyalty-cycle', '/member-tiers/close-year']) cy.apiAs('admin', 'POST', path).its('status').should('eq', 404);
    deskShows(1, 'Gold tier · 138 points');
  });

  it('ST-UC2.41-07 (TC-UC2.41-08) a job that fails changes nobody, and the next run closes the year for everybody', () => {
    const before = { 1: ['Gold', 150], 2: ['Silver', 320], 3: ['Gold', 80] };
    setLoyalty(before, THIS_YEAR - 1);
    cy.task('sql', `CREATE TRIGGER dbo.TR_Cypress_Fail ON dbo.MEMBER AFTER UPDATE AS
      IF EXISTS (SELECT 1 FROM inserted WHERE MemberID = 3) THROW 50000, 'Cypress: the update of one member fails.', 1;`);
    cy.task('closeLoyaltyYear').should('eq', 'failed');
    cy.task('sql', 'SELECT LoyaltyPoints, PointsYear FROM dbo.MEMBER WHERE MemberID <= 3 ORDER BY MemberID')
      .should('deep.eq', [150, 320, 80].map((points) => ({ LoyaltyPoints: points, PointsYear: THIS_YEAR - 1 })));
    cy.task('sql', 'DROP TRIGGER dbo.TR_Cypress_Fail');
    cy.task('closeLoyaltyYear').should('eq', 3);
    loyaltyIs({ 1: ['Gold', 0], 2: ['Platinum', 0], 3: ['Silver', 0] });
    deskShows(2, 'Platinum tier · 0 points');
  });
});
