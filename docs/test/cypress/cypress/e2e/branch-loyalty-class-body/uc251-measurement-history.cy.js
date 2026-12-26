// UC 2.51 View body measurement history. Source test cases: docs/test/FITLife_S4-06D_Test_Cases.xlsx.
// Seed: Hưng 200 days ago 82,5 kg / 175 cm / 92 / 24,5 / 35,2 and 125 days ago 78 / 175 / 87,5 / 20,1 / 36,4; Vy one; the others none.
import { day, dmy } from '../../support/values';

describe('UC 2.51 View body measurement history', () => {
  before(() => {
    cy.resetData();
    cy.apiAs('member', 'GET', '/branches');
  });

  beforeEach(() => cy.setLanguage('en'));

  const FIRST = [dmy(day(-200)), '82,5', '175', '92', '24,5', '35,2', '26,9'];
  const LAST = [dmy(day(-125)), '78', '175', '87,5', '20,1', '36,4', '25,5'];
  const historyIs = (expected) => cy.get('#history tbody tr').should((tr) => {
    expect([...tr].map((r) => [...r.cells].slice(0, 7).map((c) => c.textContent))).to.deep.eq(expected);
  });
  function open(role = 'member') {
    cy.loginAs(role);
    cy.visit('/pages/member/progress.html');
  }
  function period(from, to) {
    cy.get('#from').clear().type(from);
    cy.get('#to').clear().type(to);
    cy.get('#period [type="submit"]').click();
  }

  it('ST-UC2.51-01 (TC-UC2.51-01) the member sees the measurements with the BMI, the newest first', () => {
    open();
    historyIs([LAST, FIRST]);
    cy.get('#latest-title').should('contain', dmy(day(-125)));
    cy.get('#stats').should('contain', '78 kg').and('contain', '25,5');
  });

  it('ST-UC2.51-02 (TC-UC2.51-02) each value has a trend and the change since the first measurement', () => {
    open();
    cy.get('#trend .dist-row').should('have.length', 2);
    for (const [metric, change] of [['Weight (kg)', '-4,5 kg'], ['Waist (cm)', '-4,5 cm'], ['Body fat (%)', '-4,4 %'], ['Muscle mass (kg)', '+1,2 kg'], ['BMI', '-1,4']]) {
      cy.contains('#trend-tabs button', metric).click();
      cy.contains('#trend-tabs button', metric).should('have.attr', 'aria-pressed', 'true');
      cy.get('#trend-change').should('have.text', `Change since the first measurement: ${change}`);
    }
    cy.contains('#history tbody tr', LAST[0]).should('contain', '-4,5 / -1,4');
  });

  it('ST-UC2.51-03 (TC-UC2.51-03) boundary: both ends of the period count', () => {
    open();
    historyIs([LAST, FIRST]);
    period(day(-200), day(-125));
    historyIs([LAST, FIRST]);
    period(day(-199), day(-125));
    historyIs([LAST]);
    period(day(-200), day(-126));
    historyIs([FIRST]);
    cy.get('#stats').should('contain', '78 kg'); // the tiles keep the latest measurement
    cy.get('#reset').click();
    historyIs([LAST, FIRST]);
  });

  it('ST-UC2.51-04 (TC-UC2.51-03) a period without data is empty and a reversed period is refused', () => {
    open();
    historyIs([LAST, FIRST]);
    period(day(-30), day());
    cy.get('#history').should('contain', 'No measurements in this period.');
    cy.get('.toast--error').should('not.exist');
    period(day(), day(-30));
    cy.get('.toast--error').should('be.visible');
    cy.apiAs('member', 'GET', `/members/me/body-measurements?from=${day()}&to=${day(-1)}`).its('status').should('eq', 422);
  });

  it('ST-UC2.51-05 (TC-UC2.51-04) the Receptionist sees the same history at the counter', () => {
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/body-measurements.html');
    cy.get('#query').type('Hoàng Gia Hưng{enter}');
    cy.contains('#results tbody tr', 'Hoàng Gia Hưng').contains('button', 'Select').click();
    historyIs([LAST, FIRST]);
  });

  it('ST-UC2.51-06 (TC-UC2.51-05) without measurements the member is told where they are taken', () => {
    open('memberHuong');
    cy.get('#no-measure').should('be.visible').and('contain', 'No measurement yet').and('contain', 'reception counter');
    cy.get('#history-card, #trend-card').should('not.be.visible');
    cy.get('.toast--error').should('not.exist');
  });

  it('ST-UC2.51-07 (TC-UC2.51-06, TC-UC2.51-07) a member sees the own data only; a manager, the Admin and a visitor none', () => {
    cy.apiAs('member', 'GET', '/members/4/body-measurements').then(({ status, body }) => {
      expect(status).to.eq(403);
      expect(body).not.to.have.property('data');
    });
    cy.apiAs('member', 'GET', '/members/me/body-measurements').its('body.data').should('have.length', 2);
    for (const role of ['branchManager', 'admin']) cy.apiAs(role, 'GET', '/members/1/body-measurements').its('status').should('eq', 403);
    cy.request({ url: '/api/v1/members/1/body-measurements', failOnStatusCode: false }).its('status').should('eq', 401);
    cy.clearAllSessionStorage();
    cy.clearAllLocalStorage();
    cy.clearAllCookies();
    cy.visit('/pages/member/progress.html');
    cy.location('search').should('contain', 'reason=login-required');
  });
});
