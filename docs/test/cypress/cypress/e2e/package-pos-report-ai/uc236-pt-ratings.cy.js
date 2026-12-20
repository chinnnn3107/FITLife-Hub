// UC 2.36 View PT rating analytics. Source test cases: docs/test/FITLife_S4-06C_Test_Cases.xlsx.
// Seed ratings: Hà 5, 4, 5 in 10 sessions at branch 1 (40 to 19 days ago, rated 40, 31 and 19 days ago); Tùng 4 in 2 sessions at branch 2
// (35 and 28 days ago); Huy 5 in the first of 10 sessions at branch 1 (195 days ago), no rating from 181 to 125 days ago.
import { day } from '../../support/values';

describe('UC 2.36 View PT rating analytics', () => {
  before(() => cy.resetData());

  beforeEach(() => cy.setLanguage('en'));

  function report(role, { branch, from, to }) {
    cy.loginAs(role);
    cy.visit('/pages/management/reports.html');
    cy.get('.report-kpis').should('exist');
    filter({ branch, from, to });
  }
  function filter({ branch, from, to }) {
    cy.intercept('GET', '**/reports/pt-ratings*').as('loaded');
    if (branch !== undefined) cy.get('.report-filters [name="branchId"]').select(branch);
    cy.get('[name="from"]').clear().type(from);
    cy.get('[name="to"]').clear().type(to);
    cy.contains('.report-filters button', 'Refresh').click();
    cy.wait('@loaded');
    cy.contains('.report-filters button', 'Refresh').should('be.enabled');
  }
  const ratings = () => cy.contains('#retail section', 'PT ratings').find('tbody tr');
  // [trainer, sessions, average (one decimal), number of 5★ 4★ 3★ 2★ 1★]
  const ratingsAre = (expected) => ratings().should((tr) => {
    const rows = [...tr].map((r) => {
      const [trainer, sessions, average, stars] = [...r.cells].map((c) => c.textContent);
      const count = (star) => Number(stars.match(new RegExp(`${star}★ (\\d+)`))[1]);
      return [trainer, sessions, Number(average) ? Number(average).toFixed(1) : average, [5, 4, 3, 2, 1].map(count)];
    });
    expect(rows).to.deep.eq(expected);
  });

  it('ST-UC2.36-01 (TC-UC2.36-01) sessions, average and stars of a trainer; sessions without a rating do not lower the average', () => {
    report('branchManager', { from: day(-40), to: day(-19) });
    ratingsAre([['Lê Thu Hà', '10', '4.7', [2, 1, 0, 0, 0]]]);
  });

  it('ST-UC2.36-02 (TC-UC2.36-02) the branch and date filters change the trainers', () => {
    report('admin', { branch: '', from: day(-40), to: day() });
    ratings().should('have.length', 2);
    filter({ branch: 'FITLife Phú Nhuận', from: day(-40), to: day() });
    ratingsAre([['Phạm Thanh Tùng', '2', '4.0', [0, 1, 0, 0, 0]]]);
    filter({ branch: 'FITLife Thảo Điền', from: day(-195), to: day(-125) });
    ratingsAre([['Phạm Đức Huy', '10', '5.0', [1, 0, 0, 0, 0]]]);
  });

  it('ST-UC2.36-03 (TC-UC2.36-03) a period without sessions asks for another period', () => {
    report('branchManager', { from: day(-100), to: day(-90) });
    ratings().should('have.length', 1).and('contain', 'No data available. Choose a different period.');
  });

  it('ST-UC2.36-04 (TC-UC2.36-04) a trainer without a rating stays in the list with "No reviews yet"', () => {
    report('branchManager', { from: day(-181), to: day(-125) });
    ratingsAre([['Phạm Đức Huy', '9', 'No reviews yet', [0, 0, 0, 0, 0]]]);
  });

  it('ST-UC2.36-05 (TC-UC2.36-02) boundary: the first and the last day of the period are included', () => {
    report('branchManager', { from: day(-40), to: day(-40) });
    ratingsAre([['Lê Thu Hà', '1', '5.0', [1, 0, 0, 0, 0]]]);
    filter({ from: day(-39), to: day(-20) }); // without the sessions of the first and the last day
    ratingsAre([['Lê Thu Hà', '8', '4.0', [0, 1, 0, 0, 0]]]);
  });

  it('ST-UC2.36-06 (TC-UC2.36-05) reversed dates and a date that does not exist are refused', () => {
    report('admin', { branch: '', from: day(-40), to: day() });
    cy.get('[name="to"]').clear().type(day(-41));
    cy.contains('.report-filters button', 'Refresh').click();
    cy.get('.toast--error').should('be.visible');
    cy.apiAs('admin', 'GET', '/reports/pt-ratings?from=2026-02-30').its('status').should('eq', 422);
  });

  it('ST-UC2.36-07 (TC-UC2.36-06) the manager reads the own branch only and the Receptionist nothing', () => {
    cy.apiAs('branchManager', 'GET', '/reports/pt-ratings?branchId=2').its('body.error.code').should('eq', 'BRANCH_SCOPE_VIOLATION');
    cy.apiAs('receptionist', 'GET', '/reports/pt-ratings?branchId=1').its('status').should('eq', 403);
    cy.loginAs('branchManager');
    cy.visit('/pages/management/pt.html');
    cy.get('#scope-branch').should('be.disabled').find('option:selected').should('have.text', 'FITLife Thảo Điền');
    cy.get('[data-period="year"]').click();
    cy.get('#analysis tbody').should('not.contain', 'Phạm Thanh Tùng');
    cy.loginAs('receptionist');
    cy.visit('/pages/management/pt.html');
    cy.location('pathname').should('eq', '/pages/staff/home.html');
  });

  it('ST-UC2.36-08 (TC-UC2.36-01, TC-UC2.36-03) the PT & ratings screen adds up the sessions of the year', () => {
    const inYear = (ago) => day(-ago).slice(0, 4) === day().slice(0, 4);
    const taught = [35, 28].filter(inYear).length; // Tùng, rated 4 at the first session
    cy.loginAs('admin');
    cy.visit('/pages/management/pt.html');
    cy.get('#scope-branch').select('FITLife Phú Nhuận');
    cy.get('[data-period="year"]').click();
    if (inYear(35)) {
      cy.contains('#analysis tbody tr', 'Phạm Thanh Tùng').should('contain', String(taught)).and('contain', '4.0 ★').and('contain', '0 · 1 · 0 · 0 · 0');
      cy.contains('#ratings tbody tr', 'Bùi Khánh Vy').find('.stars').should('have.attr', 'aria-label', '4 out of 5 stars');
    }
    cy.get('[data-period="day"]').click();
    cy.get('#analysis').should('contain', 'No ratings in this period. Choose a different period.');
  });
});
