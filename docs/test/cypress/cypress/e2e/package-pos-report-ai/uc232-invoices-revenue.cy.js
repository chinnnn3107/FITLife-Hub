// UC 2.32 View invoices & daily branch revenue. Source test cases: docs/test/FITLife_S4-06C_Test_Cases.xlsx.
// Seed invoices: 11 (today, branch 1, 300.000), 10 (yesterday, branch 2, 2.790.000), 5 and 8 (45 days ago, branch 1, 285.000 + 4.000.000), 6 (40 days ago, branch 2).
import { money, day, dmy } from '../../support/values';

describe('UC 2.32 View invoices & daily branch revenue', () => {
  before(() => cy.resetData());

  beforeEach(() => cy.setLanguage('en'));

  function open(role) {
    cy.loginAs(role);
    cy.visit(`/pages/${role === 'receptionist' ? 'staff' : 'management'}/invoices.html`);
    cy.get('.retail-kpis .stat').should('have.length', 2);
  }
  function choose(branch, date) {
    if (branch) cy.get('[name="branchId"]').select(branch);
    cy.get('[name="date"]').clear().type(date);
    cy.contains('button', 'Refresh').click();
    cy.contains('h2', `Invoices & revenue on ${dmy(date)}`).should('be.visible');
  }
  function shows(revenue, invoices) {
    cy.get('.retail-kpis .stat__value').should((value) => {
      expect([value.eq(0).text(), value.eq(1).text()]).to.deep.eq([money(revenue), String(invoices)]);
    });
  }
  const rows = () => cy.get('#retail .table-wrap').first().find('tbody tr');

  it('ST-UC2.32-01 (TC-UC2.32-01) the Receptionist sees the invoices and the revenue of today at the own branch', () => {
    open('receptionist');
    cy.contains('h2', "Today's invoices & revenue").should('be.visible');
    shows(300000, 1);
    rows().should('have.length', 1).and('contain', 'INV-11').and('contain', 'Walk-in').and('contain', money(300000)).and('contain', 'Cash');
    cy.get('[name="date"], [name="branchId"]').should('not.exist');
    cy.contains('button', 'View').click();
    cy.contains('.retail-section', 'Invoice details').should('contain', 'Invoice number: 11').and('contain', 'Bình nước FITLife · 1L · Xanh').and('contain', money(150000));
  });

  it('ST-UC2.32-02 (TC-UC2.32-04, TC-UC2.32-05) the daily revenue is the sum of the discounted invoices of the day', () => {
    open('branchManager');
    cy.get('[name="branchId"]').should('be.disabled').find('option:selected').should('have.text', 'FITLife Thảo Điền');
    choose(null, day(-45));
    shows(4285000, 2);
    rows().should('have.length', 2);
    cy.contains('tr', 'INV-5').should('contain', 'Hoàng Gia Hưng').and('contain', money(285000)).contains('button', 'View').click();
    cy.get('.retail-totals').contains('dt', 'Subtotal').next('dd').should('have.text', money(300000));
    cy.get('.retail-totals').contains('dt', /^Tier discount$/).next('dd').should('have.text', money(15000));
    cy.contains('tr', 'INV-8').should('contain', 'Phan Ngọc Hân').and('contain', money(4000000)).and('contain', 'Card');
  });

  it('ST-UC2.32-03 (TC-UC2.32-04) the Admin changes the branch; the open invoice of the other branch closes', () => {
    open('admin');
    choose('FITLife Phú Nhuận', day(-40));
    shows(12290000, 1);
    cy.contains('tr', 'INV-6').contains('button', 'View').click();
    cy.contains('.retail-section', 'Invoice details').should('contain', 'Gym 12 tháng').and('contain', 'PT 1 kèm 1').and('contain', 'Whey Protein');
    cy.get('[name="branchId"]').select('FITLife Thảo Điền');
    cy.contains('button', 'Refresh').click();
    shows(0, 0);
    cy.contains('.retail-section', 'Invoice details').should('not.exist');
  });

  it('ST-UC2.32-04 (TC-UC2.32-06) a day without invoices shows an empty list and 0 VND', () => {
    open('admin');
    choose('FITLife Thảo Điền', day(-44)); // the day after two invoices
    shows(0, 0);
    rows().should('have.length', 1).and('contain', 'No data');
  });

  it('ST-UC2.32-05 (TC-UC2.32-05) boundary: an invoice counts on its own day only', () => {
    open('admin');
    choose('FITLife Phú Nhuận', day(-2));
    shows(0, 0);
    choose(null, day(-1));
    shows(2790000, 1);
    cy.contains('tr', 'INV-10').should('be.visible');
    cy.get('[name="date"]').clear().type(day());
    cy.contains('button', 'Refresh').click();
    cy.contains('h2', "Today's invoices & revenue").should('be.visible');
    shows(0, 0);
  });

  it('ST-UC2.32-06 (TC-UC2.32-02, TC-UC2.32-03) no history for the Receptionist, no other branch for the branch staff', () => {
    const denied = (role, path) => cy.apiAs(role, 'GET', path).then((res) => {
      expect(res.status, `${role} ${path}`).to.eq(403);
      expect(res.body).not.to.have.property('data');
    });
    denied('receptionist', `/branches/1/daily-revenue?date=${day(-1)}`);
    denied('receptionist', `/invoices?branchId=1&date=${day(-1)}`);
    for (const role of ['receptionist', 'branchManager']) {
      denied(role, '/branches/2/daily-revenue');
      denied(role, '/invoices/2');
    }
    denied('member', '/branches/1/daily-revenue');
    cy.loginAs('member');
    cy.visit('/pages/staff/invoices.html');
    cy.location('pathname').should('eq', '/pages/member/home.html');
  });

  it('ST-UC2.32-07 (TC-UC2.32-07) a wrong date or branch is refused', () => {
    cy.apiAs('admin', 'GET', '/branches/1/daily-revenue?date=2026-02-30').its('status').should('eq', 422);
    cy.apiAs('admin', 'GET', '/branches/abc/daily-revenue').its('status').should('eq', 422);
  });

  it('ST-UC2.32-08 (TC-UC2.32-07) an empty date never shows figures without saying which day they belong to', () => {
    open('admin');
    cy.get('[name="date"]').clear();
    cy.contains('button', 'Refresh').click();
    cy.contains('h2', '—').should('not.exist');
    cy.wait(500); // the list is loaded again
    cy.contains('h2', "Today's invoices & revenue").should('be.visible');
  });
});
