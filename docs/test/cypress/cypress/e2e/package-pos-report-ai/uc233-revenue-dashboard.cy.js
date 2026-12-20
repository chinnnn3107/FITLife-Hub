// UC 2.33 View revenue & financial dashboard. Source test cases: docs/test/FITLife_S4-06C_Test_Cases.xlsx.
// The expected totals are added up here from the invoices of the demo seed, not read from the API.
import { money, day } from '../../support/values';

// [days before the seed, branch, total] of src/database/seed/06-demo-seed.sql
const INVOICES = [
  [200, 1, 8190000], [150, 2, 2150000], [120, 1, 5500000], [60, 1, 4050000], [45, 1, 285000], [45, 1, 4000000],
  [40, 2, 12290000], [24, 2, 150000], [3, 1, 150000], [1, 2, 2790000], [0, 1, 300000],
].map(([ago, branch, total]) => ({ date: day(-ago), branch, total }));

const quarter = (date) => `${date.slice(0, 4)}-Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`;
const PERIODS = { DAY: (d) => d, MONTH: (d) => d.slice(0, 7), QUARTER: quarter, YEAR: (d) => d.slice(0, 4) };

/** Rows of the revenue table: [period, invoices, revenue]. */
function grouped(branch, from, to, period) {
  const groups = new Map();
  for (const i of INVOICES.filter((x) => x.branch === branch && x.date >= from && x.date <= to)) {
    const key = PERIODS[period](i.date);
    const [count, total] = groups.get(key) || [0, 0];
    groups.set(key, [count + 1, total + i.total]);
  }
  return [...groups].sort().map(([key, [count, total]]) => [key, String(count), money(total)]);
}

describe('UC 2.33 View revenue & financial dashboard', () => {
  before(() => cy.resetData());

  beforeEach(() => cy.setLanguage('en'));

  function report(role, { branch, from, to, period }) {
    cy.loginAs(role);
    cy.visit('/pages/management/reports.html');
    cy.get('.report-kpis').should('exist');
    filter({ branch, from, to, period });
  }
  function filter({ branch, from, to, period }) {
    if (branch !== undefined) cy.get('.report-filters [name="branchId"]').select(branch);
    if (from) cy.get('[name="from"]').clear().type(from);
    if (to) cy.get('[name="to"]').clear().type(to);
    if (period) cy.get('[name="granularity"]').select(period);
    cy.intercept('GET', '**/reports/best-sellers*').as('loaded');
    cy.contains('.report-filters button', 'Refresh').click();
    cy.wait('@loaded');
    cy.contains('.report-filters button', 'Refresh').should('be.enabled');
  }
  const table = (title) => cy.contains('#retail section', title);
  const rowsAre = (title, expected) =>
    table(title).find('tbody tr').should((tr) => {
      expect([...tr].map((r) => [...r.cells].map((c) => c.textContent))).to.deep.eq(expected);
    });

  it('ST-UC2.33-01 (TC-UC2.33-01) the revenue of a branch is grouped by day, month, quarter and year', () => {
    const range = { from: day(-60), to: day() };
    report('branchManager', { ...range, period: 'DAY' });
    for (const period of ['DAY', 'MONTH', 'QUARTER', 'YEAR']) {
      if (period !== 'DAY') filter({ period });
      rowsAre(/^Revenue/, grouped(1, range.from, range.to, period));
    }
  });

  it('ST-UC2.33-02 (TC-UC2.33-02) the Admin compares the branches; the manager sees the own branch only', () => {
    report('admin', { branch: '', from: day(-60), to: day(), period: 'YEAR' });
    rowsAre('Branch comparison', [['FITLife Phú Nhuận', '3', money(15230000), '63.4%'], ['FITLife Thảo Điền', '5', money(8785000), '36.6%']]);
    filter({ branch: 'FITLife Phú Nhuận' });
    rowsAre('Best sellers', [['Gym 12 tháng', '1', money(5500000)], ['Whey Protein Dymatize ISO 100', '2', money(5580000)], ['PT 1 kèm 1 (10 buổi)', '1', money(4000000)], ['Bình nước FITLife', '1', money(150000)]]
      .sort((a, b) => Number(b[2].replace(/\D/g, '')) - Number(a[2].replace(/\D/g, ''))));

    cy.apiAs('branchManager', 'GET', '/reports/revenue?branchId=2').its('body.error.code').should('eq', 'BRANCH_SCOPE_VIOLATION');
    cy.loginAs('branchManager');
    cy.visit('/pages/management/reports.html');
    cy.get('.report-filters [name="branchId"]').should('be.disabled').find('option').should('have.length', 1).and('have.text', 'FITLife Thảo Điền');
    cy.contains('#retail section', 'Best sellers').should('exist');
    cy.contains('#retail section', /Branch comparison|Top packages/).should('not.exist');
  });

  it('ST-UC2.33-03 (TC-UC2.33-03) boundary: the top packages count the last six months only', () => {
    report('admin', { branch: '' });
    // The PT package sold 200 days ago is outside the window, the sales of 150 days ago are inside.
    rowsAre('Top packages across all branches', [
      ['Gym 12 tháng', '2', money(11000000)], ['PT 1 kèm 1 (10 buổi)', '2', money(8000000)], ['Lớp nhóm 6 tháng', '1', money(3600000)],
      ['Gym 3 tháng', '1', money(1800000)], ['Vé Spa 1 lần', '1', money(350000)],
    ]);
  });

  it('ST-UC2.33-04 (TC-UC2.33-05) the best sellers share out the discounts and add up to the revenue', () => {
    report('branchManager', { from: day(-60), to: day(), period: 'YEAR' });
    rowsAre('Best sellers', [
      ['PT 1 kèm 1 (10 buổi)', '1', money(4000000)], ['Lớp nhóm 6 tháng', '1', money(3600000)],
      ['Bình nước FITLife', '5', money(735000)], // 750.000 at the listed price, less the 5% Gold discount of 15.000
      ['Thảm Yoga FITLife', '1', money(450000)],
    ]);
  });

  it('ST-UC2.33-05 (TC-UC2.33-01, TC-UC2.33-06) the dashboard follows the branch and the period, and clears old figures', () => {
    const shows = (branch, from) => {
      const own = INVOICES.filter((i) => (!branch || i.branch === branch) && i.date >= from && i.date <= day());
      cy.get('#kpis .stat__value').should((value) => {
        expect(value.eq(0).text()).to.eq(money(own.reduce((sum, i) => sum + i.total, 0)));
        expect(value.eq(1).text()).to.eq(String(own.length));
      });
    };
    cy.loginAs('admin');
    cy.visit('/pages/management/dashboard.html');
    shows(0, `${day().slice(0, 7)}-01`);
    cy.get('[data-period="year"]').click();
    shows(0, `${day().slice(0, 4)}-01-01`);
    cy.get('#scope-branch').select('FITLife Thảo Điền');
    shows(1, `${day().slice(0, 4)}-01-01`);
    cy.get('[data-period="day"]').click();
    shows(1, day());
    cy.get('#best-table tbody tr').should('have.length', 1).and('contain', 'Bình nước FITLife').and('contain', money(300000));
    cy.get('#scope-branch').select('FITLife Phú Nhuận'); // no invoice today
    shows(2, day());
    cy.get('#best-table').should('contain', 'No invoices in this period.').and('not.contain', 'Bình nước FITLife');
  });

  it('ST-UC2.33-06 (TC-UC2.33-06) a period without invoices shows no rows', () => {
    report('admin', { branch: 'FITLife Thảo Điền', from: day(-44), to: day(-4) });
    rowsAre(/^Revenue/, [['No data']]);
    rowsAre('Best sellers', [['No data']]);
  });

  it('ST-UC2.33-07 (TC-UC2.33-07) reversed dates show an error', () => {
    report('admin', {});
    cy.get('[name="from"]').clear().type(day());
    cy.get('[name="to"]').clear().type(day(-1));
    cy.contains('.report-filters button', 'Refresh').click();
    cy.get('.toast--error').should('be.visible');
    cy.apiAs('admin', 'GET', '/reports/revenue?granularity=INVALID').its('status').should('eq', 422);
  });

  it('ST-UC2.33-08 (TC-UC2.33-04, TC-UC2.33-08, TC-UC2.33-09) the revenue is closed to the Receptionist and the Member', () => {
    cy.apiAs('branchManager', 'GET', '/reports/top-packages').its('status').should('eq', 403);
    for (const [role, home] of [['receptionist', '/pages/staff/home.html'], ['member', '/pages/member/home.html']]) {
      cy.apiAs(role, 'GET', '/reports/revenue').its('status').should('eq', 403);
      cy.loginAs(role);
      cy.visit('/pages/management/dashboard.html');
      cy.location('pathname').should('eq', home);
      cy.get('a[href*="pages/management/"]').should('not.exist');
    }
  });
});
