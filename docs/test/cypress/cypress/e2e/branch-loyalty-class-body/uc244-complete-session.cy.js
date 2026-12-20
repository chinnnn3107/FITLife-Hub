// UC 2.44 Confirm group session completion. Source test cases: docs/test/FITLife_S4-06D_Test_Cases.xlsx.
// Each test creates its own session; a session of the past is prepared in the database, because the API refuses to create one.
// Run these tests between 07:00 and 22:00: test 04 needs a time slot that ended today.
import { day, dmy } from '../../support/values';
import { createSession, pastSession, registerInThePast, session } from '../../support/groupClasses';

describe('UC 2.44 Confirm group session completion', () => {
  before(() => {
    cy.resetData();
    for (const role of ['admin', 'instructor', 'branchManager', 'branchManager2']) cy.apiAs(role, 'GET', '/branches');
  });

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('POST', '**/group-sessions/*/complete').as('complete');
  });

  function openTeaching() {
    cy.loginAs('instructor');
    cy.visit('/pages/staff/group-sessions.html');
    cy.get('#list').should('contain', 'Vinyasa Flow buổi tối');
  }
  const row = (date, table = '#list') => cy.contains(`${table} tbody tr`, dmy(date));
  const complete = (role, id) => cy.apiAs(role, 'POST', `/group-sessions/${id}/complete`);
  const refused = (status, code) => (res) => expect([res.status, res.body.error.code]).to.deep.eq([status, code]);

  it('ST-UC2.44-01 (TC-UC2.44-01) the instructor confirms a session that ended; the registrations stay', () => {
    pastSession(1, 10).then((id) => {
      registerInThePast(id, 1);
      openTeaching();
      cy.get('#stat-waiting').should('have.text', '1');
      cy.get('#stat-completed').should('have.text', '1');
      row(day(-1)).should('contain', '1 / 20').contains('button', 'Confirm completion').click();
      cy.get('dialog.modal').should('contain', 'Vinyasa Flow buổi tối').and('contain', dmy(day(-1))).contains('button', 'Confirm').click();
      cy.get('.toast').should('contain', 'Session completed.');
      row(day(-1)).should('contain', 'Completed').and('contain', '1 / 20').contains('button', 'Confirm completion').should('not.exist');
      cy.get('#stat-waiting').should('have.text', '0');
      cy.get('#stat-completed').should('have.text', '2');
      session(id).should('include', { status: 'COMPLETED', registeredCount: 1 });
    });
  });

  it('ST-UC2.44-02 (TC-UC2.44-02) the Branch Manager confirms a session of the own branch', () => {
    pastSession(2, 10).then((id) => {
      cy.loginAs('branchManager');
      cy.visit('/pages/management/group-classes.html');
      row(day(-2), '#sessions').contains('button', 'Complete').click();
      cy.get('dialog.modal').contains('button', 'Confirm').click();
      cy.get('.toast').should('contain', 'Session completed.');
      row(day(-2), '#sessions').should('contain', 'Completed').find('button').should('not.exist');
      session(id).its('status').should('eq', 'COMPLETED');
    });
  });

  it('ST-UC2.44-03 (TC-UC2.44-03) a session that has not ended is not offered and is refused', () => {
    openTeaching();
    row(day(2)).should('contain', 'Scheduled').contains('button', 'Confirm completion').should('not.exist');
    complete('instructor', 2).then(refused(409, 'SESSION_NOT_ENDED'));
    session(2).its('status').should('eq', 'SCHEDULED');
  });

  it('ST-UC2.44-04 (TC-UC2.44-03) boundary: the slot that ended this hour can be confirmed, the running one cannot', () => {
    const hour = new Date().getHours();
    pastSession(0, hour - 1).then((ended) => {
      pastSession(0, hour).then((running) => {
        openTeaching();
        cy.get('#list tbody tr').filter(':contains("Today")').should('have.length', 2);
        cy.get('#list tbody tr').filter(':contains("Today")').contains('button', 'Confirm completion').should('have.length', 1).click();
        cy.get('dialog.modal').contains('button', 'Confirm').click();
        cy.wait('@complete').its('request.url').should('contain', `/group-sessions/${ended}/complete`);
        complete('instructor', running).then(refused(409, 'SESSION_NOT_ENDED'));
        session(ended).its('status').should('eq', 'COMPLETED');
      });
    });
  });

  it('ST-UC2.44-05 (TC-UC2.44-04) a cancelled or completed session cannot be confirmed', () => {
    createSession(day(20), 10).then((id) => {
      cy.apiAs('admin', 'POST', `/group-sessions/${id}/cancel`).its('status').should('eq', 200);
      complete('instructor', id).then(refused(409, 'SESSION_STATE_INVALID'));
      session(id).its('status').should('eq', 'CANCELLED');
    });
    complete('branchManager', 1).then(refused(409, 'SESSION_STATE_INVALID')); // the seed completed session 1
    openTeaching();
    row(day(-5)).should('contain', 'Completed').contains('button', 'Confirm completion').should('not.exist');
    row(day(20)).should('contain', 'Cancelled').contains('button', 'Confirm completion').should('not.exist');
  });

  it('ST-UC2.44-06 (TC-UC2.44-07) closing the question changes nothing', () => {
    pastSession(3, 10).then((id) => {
      openTeaching();
      row(day(-3)).contains('button', 'Confirm completion').click();
      cy.get('dialog.modal').contains('button', 'Cancel').click();
      cy.get('dialog.modal').should('not.exist');
      row(day(-3)).should('contain', 'Scheduled').contains('button', 'Confirm completion').should('be.visible');
      cy.get('@complete.all').should('have.length', 0);
      session(id).its('status').should('eq', 'SCHEDULED');
    });
  });

  it('ST-UC2.44-07 (TC-UC2.44-05, TC-UC2.44-06) the manager of another branch and the other roles cannot confirm', () => {
    pastSession(4, 10).then((id) => {
      complete('branchManager2', id).then(refused(403, 'BRANCH_SCOPE_VIOLATION'));
      for (const role of ['receptionist', 'member', 'pt']) complete(role, id).its('status').should('eq', 403);
      cy.request({ method: 'POST', url: `/api/v1/group-sessions/${id}/complete`, failOnStatusCode: false }).its('status').should('eq', 401);
      session(id).its('status').should('eq', 'SCHEDULED');
      cy.loginAs('branchManager2');
      cy.visit('/pages/management/group-classes.html');
      cy.get('#sessions').should('contain', 'No sessions yet.').and('not.contain', dmy(day(-4)));
    });
  });

  it('ST-UC2.44-08 (TC-UC2.44-08, TC-UC2.44-09) an unknown session gives 404 and an invalid ID 422', () => {
    complete('instructor', 9999).then(refused(404, 'NOT_FOUND'));
    for (const id of ['abc', 0, -1]) complete('instructor', id).then(refused(422, 'VALIDATION_ERROR'));
  });
});
