// UC 2.35 View peak-hour & utilisation reports. Source test cases: docs/test/FITLife_S4-06C_Test_Cases.xlsx.
// Seed: branch 1 holds 300 people, branch 2 holds 250. Vy entered branch 2 exactly at 18:00, 25 days ago.
// Hà taught 10 PT sessions at branch 1 (40 to 19 days ago); Tùng taught 2 at branch 2 and one was cancelled; Huy has one booked in 3 days.
import { day, dmy } from '../../support/values';

describe('UC 2.35 View peak-hour & utilisation reports', () => {
  before(() => cy.resetData());

  beforeEach(() => cy.setLanguage('en'));

  function report(role, { branch, from, to }) {
    cy.loginAs(role);
    cy.visit('/pages/management/reports.html');
    cy.get('.report-kpis').should('exist');
    filter({ branch, from, to });
  }
  function filter({ branch, from, to }) {
    cy.intercept('GET', '**/reports/group-fill-rate*').as('loaded');
    if (branch !== undefined) cy.get('.report-filters [name="branchId"]').select(branch);
    cy.get('[name="from"]').clear().type(from);
    cy.get('[name="to"]').clear().type(to);
    cy.contains('.report-filters button', 'Refresh').click();
    cy.wait('@loaded');
    cy.contains('.report-filters button', 'Refresh').should('be.enabled');
  }
  const section = (title) => cy.contains('#retail section', title);
  const rowsAre = (title, expected) =>
    section(title).find('tbody tr').should((tr) => {
      expect([...tr].map((r) => [...r.cells].map((c) => c.textContent))).to.deep.eq(expected);
    });
  const slot = (from, to, rate) => section('Occupancy by day').find(`.occupancy-chart__slot[title="${from}–${to} · ${rate}"]`).should('exist');

  it('ST-UC2.35-01 (TC-UC2.35-01) the occupancy of a day shows the rate of each slot and the busiest one', () => {
    report('branchManager', { from: day(-6), to: day(-5) }); // Hưng at 17:45, Hương at 17:40
    section('Occupancy by day').find('.occupancy-chart__slot').should('have.length', 16);
    section('Occupancy by day').find('[name="date"], select').select(dmy(day(-6)));
    slot('17:00', '18:00', '0.3%'); // 1 of 300
    slot('18:00', '19:00', '0.0%');
    section('Occupancy by day').should('contain', 'Busiest slots: 17:00–18:00 (0.3%)');
  });

  it('ST-UC2.35-02 (TC-UC2.35-01) boundary: an entry at 18:00 belongs to the slot that starts at 18:00', () => {
    report('admin', { branch: 'FITLife Phú Nhuận', from: day(-25), to: day(-25) });
    slot('18:00', '19:00', '0.4%'); // 1 of 250
    slot('17:00', '18:00', '0.0%');
  });

  it('ST-UC2.35-03 (TC-UC2.35-02) booked and completed PT sessions are counted for each trainer, cancelled ones are not', () => {
    report('admin', { branch: 'FITLife Phú Nhuận', from: day(-40), to: day(3) });
    rowsAre('PT utilisation', [['Phạm Đức Huy', '1', '0', '1'], ['Phạm Thanh Tùng', '0', '2', '2']]);
    filter({ branch: 'FITLife Thảo Điền', from: day(-40), to: day(-19) });
    rowsAre('PT utilisation', [['Lê Thu Hà', '0', '10', '10']]);
  });

  it('ST-UC2.35-04 (TC-UC2.35-03) the PT requests without a free trainer are shown by branch, date and slot', () => {
    report('admin', { branch: '', from: day(16), to: day(16) });
    rowsAre('PT booking demand', [['FITLife Phú Nhuận', dmy(day(16)), '17:00–18:00', '1']]);
    filter({ branch: 'FITLife Thảo Điền', from: day(16), to: day(16) });
    rowsAre('PT booking demand', [['No data']]);
  });

  it('ST-UC2.35-05 (TC-UC2.35-04) the fill rate of a class uses the registered places and the capacity', () => {
    report('branchManager', { from: day(-5), to: day(9) });
    rowsAre('Group class fill rate', [
      ['Hatha Yoga buổi sáng', 'Huỳnh Mai Chi', '1', '0', '15', '0.0%'],
      ['Vinyasa Flow buổi tối', 'Huỳnh Mai Chi', '2', '2', '40', '5.0%'],
      ['Zumba sôi động', 'Huỳnh Mai Chi', '2', '0', '50', '0.0%'], // the registration was cancelled
    ]);
  });

  it('ST-UC2.35-06 (TC-UC2.35-05) a period without activity clears the chart and the tables', () => {
    report('branchManager', { from: day(-6), to: day(-5) });
    section('Occupancy by day').find('.occupancy-chart').should('exist');
    filter({ from: day(-75), to: day(-65) });
    section('Occupancy by day').should('contain', 'No data').find('.occupancy-chart').should('not.exist');
    for (const title of ['PT utilisation', 'PT booking demand', 'Group class fill rate']) rowsAre(title, [['No data']]);
  });

  it('ST-UC2.35-07 (TC-UC2.35-06) reversed dates and a wrong branch are refused', () => {
    report('admin', { branch: '', from: day(-6), to: day(-5) });
    cy.get('[name="from"]').clear().type(day());
    cy.contains('.report-filters button', 'Refresh').click();
    cy.get('.toast--error').should('be.visible');
    cy.apiAs('admin', 'GET', `/reports/occupancy?from=${day()}&to=${day(-1)}`).its('status').should('eq', 422);
    cy.apiAs('admin', 'GET', '/reports/pt-utilisation?branchId=abc').its('status').should('eq', 422);
  });

  it('ST-UC2.35-08 (TC-UC2.35-07) the manager reads the own branch only and the Receptionist nothing', () => {
    for (const name of ['occupancy', 'pt-utilisation', 'booking-demand', 'group-fill-rate']) {
      cy.apiAs('branchManager', 'GET', `/reports/${name}?branchId=2`).its('body.error.code').should('eq', 'BRANCH_SCOPE_VIOLATION');
      cy.apiAs('receptionist', 'GET', `/reports/${name}?branchId=1`).its('status').should('eq', 403);
    }
    report('branchManager', { from: day(-40), to: day(3) });
    section('PT utilisation').should('contain', 'Lê Thu Hà').and('not.contain', 'Phạm Thanh Tùng');
  });
});
