// UC 2.45 View group class timetable & teaching sessions. Source test cases: docs/test/FITLife_S4-06D_Test_Cases.xlsx.
// Seed, branch 1, taught by Huỳnh Mai Chi: Vinyasa 5 days ago (Completed) and in 2 days, Zumba in 4 and 9 days, Hatha in 7 days.
import { day, dmy } from '../../support/values';

describe('UC 2.45 View group class timetable & teaching sessions', () => {
  before(() => {
    cy.resetData();
    cy.apiAs('memberHuong', 'GET', '/branches');
  });

  beforeEach(() => cy.setLanguage('en'));

  function openTimetable(role = 'memberHuong') {
    cy.loginAs(role);
    cy.visit('/pages/member/group-classes.html');
    cy.get('#timetable tbody tr').should('have.length', 4);
  }
  // [date, class] of each row, in the order of the screen
  const rowsAre = (table, expected) => cy.get(`${table} tbody tr`).should((tr) => {
    expect([...tr].map((r) => [r.cells[0].textContent.slice(0, 10), r.cells[2].querySelector('b').textContent])).to.deep.eq(expected.map(([offset, name]) => [dmy(day(offset)), name]));
  });
  const VINYASA = 'Vinyasa Flow buổi tối';
  const ZUMBA = 'Zumba sôi động';
  const HATHA = 'Hatha Yoga buổi sáng';

  it('ST-UC2.45-01 (TC-UC2.45-01) a member sees the scheduled sessions from today with the free places', () => {
    openTimetable();
    rowsAre('#timetable', [[2, VINYASA], [4, ZUMBA], [7, HATHA], [9, ZUMBA]]);
    cy.get('#timetable tbody tr').first()
      .should('contain', '18:00 – 19:00').and('contain', 'Yoga').and('contain', 'FITLife Thảo Điền').and('contain', 'Huỳnh Mai Chi').and('contain', '19 / 20');
    cy.get('#timetable').should('not.contain', dmy(day(-5)));
  });

  it('ST-UC2.45-02 (TC-UC2.45-02) the filters by category, instructor, branch and date can be combined', () => {
    openTimetable();
    cy.get('#category').select('Yoga');
    rowsAre('#timetable', [[2, VINYASA], [7, HATHA]]);
    cy.get('#date').invoke('val', day(7)).trigger('change');
    rowsAre('#timetable', [[7, HATHA]]);
    cy.get('#category').select('All');
    cy.get('#date').invoke('val', '').trigger('change');
    cy.get('#instructor').select('Huỳnh Mai Chi');
    cy.get('#branch').select('FITLife Thảo Điền');
    rowsAre('#timetable', [[2, VINYASA], [4, ZUMBA], [7, HATHA], [9, ZUMBA]]);
    cy.get('#branch').select('FITLife Phú Nhuận');
    cy.get('#timetable').should('contain', 'No sessions found.');
  });

  it('ST-UC2.45-03 (TC-UC2.45-06) a day or a category without sessions shows "No sessions found."', () => {
    openTimetable();
    cy.get('#category').select('Boxing');
    cy.get('#timetable').should('contain', 'No sessions found.');
    cy.get('#category').select('All');
    cy.get('#timetable tbody tr').should('have.length', 4);
    cy.get('#date').invoke('val', day(30)).trigger('change');
    cy.get('#timetable').should('contain', 'No sessions found.');
    cy.get('.toast--error').should('not.exist');
  });

  it('ST-UC2.45-04 (TC-UC2.45-03) My classes lists the own registrations only, each with its status', () => {
    openTimetable();
    cy.contains('#tabs button', 'My classes').click();
    cy.get('#mine tbody tr').should('have.length', 3);
    cy.contains('#mine tbody tr', dmy(day(2))).should('contain', 'Registered');
    cy.contains('#mine tbody tr', dmy(day(4))).should('contain', 'Cancelled');
    cy.contains('#mine tbody tr', dmy(day(-5))).should('contain', 'Completed');
    openTimetable('member'); // Hưng has no registration
    cy.contains('#tabs button', 'My classes').click();
    cy.get('#mine').should('contain', 'You have not registered for any class.');
  });

  it('ST-UC2.45-05 (TC-UC2.45-04) the instructor sees the own sessions by day and by week, and who is registered', () => {
    cy.loginAs('instructor');
    cy.visit('/pages/staff/group-sessions.html');
    cy.get('#list tbody tr').should('have.length', 5);
    cy.get('#stat-upcoming').should('have.text', '4');
    cy.get('#stat-completed').should('have.text', '1');
    cy.contains('#list tbody tr', dmy(day(2))).should('contain', '1 / 20').contains('button', 'List').click();
    cy.get('dialog.modal tbody tr').should('have.length', 1).and('contain', 'Ngô Thanh Hương');
    cy.get('dialog.modal').contains('button', 'Close').click();
    cy.contains('#list tbody tr', dmy(day(4))).contains('button', 'List').click(); // Hương cancelled this one
    cy.get('dialog.modal').should('contain', 'No registrations yet.').contains('button', 'Close').click();

    cy.contains('#view-tabs button', 'Day').click();
    cy.get('#view-date').type(day(7)).trigger('change');
    rowsAre('#list', [[7, HATHA]]);
    cy.get('#view-next').click();
    cy.get('#list').should('contain', 'No sessions on this day.');
    cy.get('#view-next').click();
    rowsAre('#list', [[9, ZUMBA]]);
  });

  it('ST-UC2.45-06 (TC-UC2.45-04) boundary: the week view holds Monday to Sunday', () => {
    const monday = (offset) => offset - ((new Date(`${day(offset)}T00:00:00`).getDay() + 6) % 7);
    const inWeek = [[-5, VINYASA], [2, VINYASA], [4, ZUMBA], [7, HATHA], [9, ZUMBA]].filter(([offset]) => monday(offset) === monday(7));
    cy.loginAs('instructor');
    cy.visit('/pages/staff/group-sessions.html');
    cy.get('#list tbody tr').should('have.length', 5);
    cy.contains('#view-tabs button', 'Week').click();
    for (const edge of [monday(7), monday(7) + 6]) {
      cy.get('#view-date').clear().type(day(edge)).trigger('change');
      cy.get('#list-sub').should('have.text', `Week ${dmy(day(monday(7)))} – ${dmy(day(monday(7) + 6))}`);
      rowsAre('#list', inWeek);
    }
  });

  it('ST-UC2.45-07 (TC-UC2.45-05) the Receptionist sees the week of the own branch, without any action', () => {
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/group-sessions.html');
    rowsAre('#list', [[2, VINYASA], [4, ZUMBA]]);
    cy.get('#list button').should('not.exist');
    cy.apiAs('receptionist', 'GET', '/group-sessions?branchId=2').its('body.error.code').should('eq', 'BRANCH_SCOPE_VIOLATION');
  });

  it('ST-UC2.45-08 (TC-UC2.45-07, TC-UC2.45-08) a visitor must sign in, and a member never sees who is registered', () => {
    cy.visit('/pages/member/group-classes.html');
    cy.location('search').should('contain', 'reason=login-required');
    cy.get('body').should('contain', 'You need a GroupClass package: packages are sold at the reception counter');
    cy.request({ url: '/api/v1/group-sessions', failOnStatusCode: false }).its('status').should('eq', 401);
    cy.apiAs('member', 'GET', '/group-sessions/2').its('body.data').then((data) => {
      expect(data).not.to.have.property('registrations');
      expect(JSON.stringify(data)).not.to.contain('Hương');
    });
  });

  it('ST-UC2.45-09 (TC-UC2.45-09, TC-UC2.45-10) invalid filters and IDs are refused, an unknown session gives 404', () => {
    for (const query of ['from=28/11/2026', 'branchId=abc', 'groupClassId=0', 'status=Open']) {
      cy.apiAs('memberHuong', 'GET', `/group-sessions?${query}`).its('status').should('eq', 422);
    }
    cy.apiAs('memberHuong', 'GET', '/group-sessions?groupClassId=9999').its('body.data').should('have.length', 0);
    cy.apiAs('memberHuong', 'GET', '/group-sessions/9999').its('status').should('eq', 404);
    for (const id of ['abc', 0]) cy.apiAs('memberHuong', 'GET', `/group-sessions/${id}`).its('status').should('eq', 422);
  });
});
