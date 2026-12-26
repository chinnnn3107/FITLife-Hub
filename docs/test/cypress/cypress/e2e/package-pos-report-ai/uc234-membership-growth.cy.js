// UC 2.34 View membership growth & retention. Source test cases: docs/test/FITLife_S4-06C_Test_Cases.xlsx.
// Seed, days before today: Hưng registered 200 and renewed 120 (branch 1); Hương 60, Hân 45 (branch 1); Huy 150, Vy 40 (branch 2).
// Hương's package ends in 119 days. Last visits: Hân 19 days ago, Hương 5 days ago. Hân's PT package is used up, so it is not valid.
import { day, dmy } from '../../support/values';

describe('UC 2.34 View membership growth & retention', () => {
  before(() => cy.resetData());

  beforeEach(() => cy.setLanguage('en'));

  function open(role) {
    cy.loginAs(role);
    cy.visit('/pages/management/reports.html');
    cy.get('.report-kpis').should('exist');
  }
  function filter(values, loads = true) {
    cy.intercept('GET', '**/reports/retention*kind=INACTIVE*').as('loaded');
    for (const [name, value] of Object.entries(values)) {
      if (name === 'branchId') cy.get('.report-filters [name="branchId"]').select(value);
      else cy.get(`.report-filters [name="${name}"]`).clear().type(value);
    }
    cy.contains('.report-filters button', 'Refresh').click();
    if (loads) {
      cy.wait('@loaded');
      cy.contains('.report-filters button', 'Refresh').should('be.enabled');
    }
  }
  const growth = () => cy.contains('#retail section', 'Membership growth');
  const rowsAre = (rows, expected) => rows.should((tr) => {
    expect([...tr].map((r) => [...r.cells].map((c) => c.textContent))).to.deep.eq(expected);
  });
  const growthIs = (expected) => rowsAre(growth().find('> .table-wrap tbody tr'), expected);
  const panel = (title) => cy.contains('.report-subsection', title).find('tbody tr');

  it('ST-UC2.34-01 (TC-UC2.34-01) valid packages, new members and renewals are shown for each branch', () => {
    open('admin');
    filter({ branchId: '', from: day(-200), to: day() });
    growthIs([['FITLife Phú Nhuận', '2', '2', '0'], ['FITLife Thảo Điền', '2', '3', '1']]);
    cy.contains('.report-kpis .stat', 'Valid packages').find('strong').should('have.text', '4');
    cy.contains('.report-kpis .stat', 'New members').find('strong').should('have.text', '5');
    filter({ from: day(-60), branchId: 'FITLife Thảo Điền' });
    growthIs([['FITLife Thảo Điền', '2', '2', '0']]);
  });

  it('ST-UC2.34-02 (TC-UC2.34-02) boundary: a package that ends on the last day of the window is listed, one day less is not', () => {
    open('branchManager');
    filter({ endsWithinDays: 119 });
    rowsAre(panel('packages ending in 119 days'), [['Ngô Thanh Hương', dmy(day(119))]]);
    filter({ endsWithinDays: 118 });
    rowsAre(panel('packages ending in 118 days'), [['No data']]);
  });

  it('ST-UC2.34-03 (TC-UC2.34-03) members with a package who stayed away are listed with their last visit', () => {
    open('branchManager');
    filter({ inactiveDays: 19 });
    rowsAre(panel('no check-in for 19 days'), [['Phan Ngọc Hân', dmy(day(-19))]]);
    filter({ inactiveDays: 5 });
    panel('no check-in for 5 days').should('have.length', 2).and('contain', 'Ngô Thanh Hương').and('contain', dmy(day(-5)));
    filter({ inactiveDays: 20 });
    rowsAre(panel('no check-in for 20 days'), [['No data']]);
  });

  it('ST-UC2.34-04 (TC-UC2.34-04) only the Admin sees the tier distribution', () => {
    open('admin');
    rowsAre(panel('Member tier distribution'), [['Silver', '3', '60.0%'], ['Gold', '2', '40.0%'], ['Platinum', '0', '0.0%']]);
    cy.apiAs('branchManager', 'GET', '/reports/tier-distribution').its('status').should('eq', 403);
    open('branchManager');
    cy.contains('Member tier distribution').should('not.exist');
  });

  it('ST-UC2.34-05 (TC-UC2.34-05) a period without new members or renewals asks for another period', () => {
    open('branchManager');
    filter({ from: day(-30), to: day() });
    growthIs([['No data available. Choose a different period.']]);
  });

  it('ST-UC2.34-06 (TC-UC2.34-06) reversed dates and wrong limits are refused', () => {
    open('branchManager');
    filter({ from: day(), to: day(-1) }, false);
    cy.get('.toast--error').should('be.visible');
    cy.get('[name="inactiveDays"]').clear().type('0');
    cy.contains('.report-filters button', 'Refresh').click();
    cy.get('[name="inactiveDays"]').should('match', ':invalid');
    for (const query of ['kind=INVALID', 'kind=EXPIRING&endsWithinDays=-1', 'kind=INACTIVE&inactiveDays=0']) {
      cy.apiAs('branchManager', 'GET', `/reports/retention?${query}`).its('status').should('eq', 422);
    }
  });

  it('ST-UC2.34-07 (TC-UC2.34-07, TC-UC2.34-08) the Branch Manager gets the members of the own branch only', () => {
    for (const path of ['membership-growth?branchId=2', 'retention?branchId=2&kind=EXPIRING', 'retention?branchId=2&kind=INACTIVE']) {
      cy.apiAs('branchManager', 'GET', `/reports/${path}`).its('body.error.code').should('eq', 'BRANCH_SCOPE_VIOLATION');
    }
    open('branchManager');
    cy.get('.report-filters [name="branchId"]').should('be.disabled').find('option').should('have.length', 1);
    filter({ from: day(-200), endsWithinDays: 3650 });
    growthIs([['FITLife Thảo Điền', '2', '3', '1']]);
    panel('packages ending in 3650 days').should('have.length', 3).and('not.contain', 'Bùi Khánh Vy'); // her packages were sold at branch 2
  });

  it('ST-UC2.34-08 (TC-UC2.34-09, TC-UC2.34-10) the Receptionist and the Member cannot open the report', () => {
    for (const [role, home] of [['receptionist', '/pages/staff/home.html'], ['member', '/pages/member/home.html']]) {
      cy.apiAs(role, 'GET', '/reports/membership-growth').its('status').should('eq', 403);
      cy.loginAs(role);
      cy.visit('/pages/management/reports.html');
      cy.location('pathname').should('eq', home);
      cy.get('a[href$="management/reports.html"]').should('not.exist');
    }
  });
});
