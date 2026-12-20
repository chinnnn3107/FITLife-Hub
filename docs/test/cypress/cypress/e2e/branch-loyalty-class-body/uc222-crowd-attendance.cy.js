// UC 2.22 View crowd density & attendance. Source test cases: docs/test/FITLife_S4-06D_Test_Cases.xlsx.
// Seed, branch 1: Hương 26 days ago 06:05-07:30 and 12 days ago exactly at 06:00; Hân 26 days ago 07:40.
// The tests set the number of people themselves (run them between 06:05 and 22:00, the opening hours of the branches).
import { day, dmy } from '../../support/values';

describe('UC 2.22 View crowd density & attendance', () => {
  before(() => {
    cy.resetData();
    for (const role of ['admin', 'receptionist', 'branchManager', 'member']) cy.apiAs(role, 'GET', '/branches');
  });

  beforeEach(() => cy.setLanguage('en'));

  /** Everybody leaves, then these members enter the branch. */
  const inside = (branchId, memberIds) =>
    cy.task('sql', `UPDATE dbo.CHECK_IN SET CheckOutTime = GETDATE() WHERE CheckOutTime IS NULL;
      ${memberIds.map((id) => `INSERT INTO dbo.CHECK_IN (MemberID, BranchID, CheckInTime) VALUES (${id}, ${branchId}, DATEADD(MINUTE, -1, GETDATE()));`).join('\n')}`);
  const capacity = (branchId, maxCapacity) => cy.apiAs('admin', 'PATCH', `/branches/${branchId}`, { maxCapacity }).its('status').should('eq', 200);
  const crowd = (branch) => cy.contains('#occupancy .occupancy', branch);

  function openLog() {
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/occupancy.html');
    cy.get('#slot option').should('have.length', 17);
  }
  const filter = (id, value) => cy.get(`#${id}`).clear().type(value).trigger('change');
  // [date, entry, member, exit]
  const logIs = (expected) => cy.get('#log tbody tr').should((tr) => {
    const rows = [...tr].map((r) => {
      const text = (i) => r.cells[i].textContent;
      return [r.cells[0].querySelector('small').textContent, r.cells[0].querySelector('b').textContent, r.cells[1].querySelector('b').textContent, text(3)];
    });
    expect(rows.sort()).to.deep.eq(expected.sort());
  });

  it('ST-UC2.22-01 (TC-UC2.22-01) a member sees the number of people, the rate and the level of each branch, and no history', () => {
    inside(2, [1, 4]);
    capacity(2, 10);
    cy.loginAs('member');
    cy.visit('/pages/member/home.html');
    crowd('FITLife Phú Nhuận').should('contain', '2').and('contain', '20%').and('contain', 'Quiet');
    crowd('FITLife Thảo Điền').should('contain', '0%').and('contain', 'Quiet');
    cy.get('a[href*="occupancy.html"]').should('not.exist');
    capacity(2, 250);
  });

  it('ST-UC2.22-02 (TC-UC2.22-02) a check-in adds one person and a check-out takes one away', () => {
    inside(1, [1]);
    openLog();
    crowd('FITLife Thảo Điền').should('contain', '1/300');
    cy.apiAs('receptionist', 'POST', '/check-ins', { memberId: 2 }).its('status').should('eq', 201);
    cy.reload();
    crowd('FITLife Thảo Điền').should('contain', '2/300');
    cy.apiAs('receptionist', 'POST', '/check-ins/check-out', { memberId: 2 }).its('status').should('be.oneOf', [200, 201]);
    cy.reload();
    crowd('FITLife Thảo Điền').should('contain', '1/300');
  });

  it('ST-UC2.22-03 (TC-UC2.22-03, TC-UC2.22-04) boundary: 50% is Moderate, 80% is Busy and 100% is Full', () => {
    inside(2, [1, 2, 4, 5]);
    for (const [max, rate, level] of [[9, 44, 'Quiet'], [8, 50, 'Moderate'], [5, 80, 'Busy'], [4, 100, 'Full']]) {
      capacity(2, max);
      openLog();
      crowd('FITLife Phú Nhuận').should('contain', `4/${max} · ${rate}%`).and('contain', level);
    }
    capacity(2, 250);
  });

  it('ST-UC2.22-04 (TC-UC2.22-05) the Receptionist reads the entry log by date, time slot and member', () => {
    openLog();
    filter('from', day(-26));
    filter('to', day(-26));
    logIs([[dmy(day(-26)), '06:05', 'Ngô Thanh Hương', '07:30'], [dmy(day(-26)), '07:40', 'Phan Ngọc Hân', '09:05']]);
    cy.get('#slot').select('06:00 – 07:00');
    logIs([[dmy(day(-26)), '06:05', 'Ngô Thanh Hương', '07:30']]);
    cy.get('#slot').select('All time slots');
    cy.get('#member-q').type('FL-00005').trigger('change');
    logIs([[dmy(day(-26)), '07:40', 'Phan Ngọc Hân', '09:05']]);
  });

  it('ST-UC2.22-05 (TC-UC2.22-05) boundary: an entry at 06:00 belongs to the slot that starts at 06:00', () => {
    openLog();
    filter('from', day(-12));
    filter('to', day(-12));
    cy.get('#slot').select('06:00 – 07:00');
    logIs([[dmy(day(-12)), '06:00', 'Ngô Thanh Hương', '07:35']]);
  });

  it('ST-UC2.22-06 (TC-UC2.22-06) an empty day has no rows and a reversed period shows an error', () => {
    openLog();
    filter('from', day(-75));
    filter('to', day(-65));
    cy.get('#log').should('contain', 'No data available.');
    filter('to', day(-76));
    cy.get('#to-error').should('be.visible').and('contain', '"From" must not be after "To".');
    cy.get('#log').should('contain', 'No data available.');
    cy.apiAs('receptionist', 'GET', `/check-ins?from=${day()}&to=${day(-1)}`).its('status').should('eq', 422);
  });

  it('ST-UC2.22-07 (TC-UC2.22-07, TC-UC2.22-08) a Member gets no history and the branch staff get the own branch only', () => {
    const range = `from=${day(-30)}&to=${day()}&pageSize=100`;
    cy.request({ url: `/api/v1/check-ins?${range}`, failOnStatusCode: false }).its('status').should('eq', 401);
    cy.apiAs('member', 'GET', `/check-ins?${range}`).its('status').should('eq', 403);
    for (const role of ['receptionist', 'branchManager']) {
      cy.apiAs(role, 'GET', `/check-ins?${range}&branchId=2`).its('body.error.code').should('eq', 'BRANCH_SCOPE_VIOLATION');
    }
    cy.loginAs('member');
    cy.visit('/pages/staff/occupancy.html');
    cy.location('pathname').should('eq', '/pages/member/home.html');
    openLog();
    filter('from', day(-30));
    cy.get('#log tbody tr').should('have.length.at.least', 5);
    cy.get('#log').should('not.contain', 'Bùi Khánh Vy'); // she only visits branch 2
  });
});
