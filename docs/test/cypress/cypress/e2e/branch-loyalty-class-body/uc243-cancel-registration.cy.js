// UC 2.43 Cancel a group session registration. Source test cases: docs/test/FITLife_S4-06D_Test_Cases.xlsx.
// Seed: Hương (member 2, package 5) was in the completed session 1, is registered for session 2 and cancelled session 3.
import { day, dmy } from '../../support/values';
import { createSession, pastSession, registerInThePast, buyGroupPackage, session } from '../../support/groupClasses';

describe('UC 2.43 Cancel a group session registration', () => {
  let hanPackage;

  before(() => {
    cy.resetData();
    for (const role of ['admin', 'memberHuong', 'memberHan']) cy.apiAs(role, 'GET', '/branches');
    buyGroupPackage(5).then((id) => (hanPackage = id));
  });

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('POST', '**/group-sessions/*/cancel-registration').as('cancel');
  });

  function openMine(role = 'memberHuong') {
    cy.loginAs(role);
    cy.visit('/pages/member/group-classes.html');
    cy.contains('#tabs button', 'My classes').click();
    cy.get('#mine tbody tr').should('exist');
  }
  const row = (date) => cy.contains('#mine tbody tr', dmy(date));
  const confirm = () => cy.get('dialog.modal').contains('button', 'Confirm cancellation').click();
  const call = (role, id, action, purchasedPackageId = 5) => cy.apiAs(role, 'POST', `/group-sessions/${id}/${action}`, { purchasedPackageId });
  const refused = (status, code) => (res) => expect([res.status, res.body.error.code]).to.deep.eq([status, code]);
  /** A new session with Hương registered; gives its ID. */
  const registered = (offset, capacity) => createSession(day(offset), 10, capacity).then((id) => {
    call('memberHuong', id, 'registrations').its('status').should('eq', 201);
    return cy.wrap(id, { log: false });
  });

  it('ST-UC2.43-01 (TC-UC2.43-01) a cancelled registration frees the place and keeps the record and the package', () => {
    registered(10).then((id) => {
      openMine();
      row(day(10)).contains('button', 'Cancel registration').click();
      cy.get('dialog.modal').should('contain', 'Vinyasa Flow buổi tối');
      confirm();
      cy.get('.toast').should('contain', 'Registration cancelled.');
      row(day(10)).should('contain', 'Cancelled').find('button').should('not.exist');
      session(id).should('include', { registeredCount: 0, freePlaces: 20 });
    });
    cy.apiAs('memberHuong', 'GET', '/members/me/purchased-packages').its('body.data.0.state').should('eq', 'VALID');
  });

  it('ST-UC2.43-02 (TC-UC2.43-02) My classes shows each registration with its status; only a coming one can be cancelled', () => {
    openMine();
    row(day(-5)).should('contain', 'Registered').and('contain', 'Completed').find('button').should('not.exist');
    row(day(4)).should('contain', 'Cancelled').find('button').should('not.exist');
    row(day(2)).should('contain', 'Registered').contains('button', 'Cancel registration').should('be.visible');
  });

  it('ST-UC2.43-03 (TC-UC2.43-03) closing the question keeps the registration', () => {
    openMine();
    row(day(2)).contains('button', 'Cancel registration').click();
    cy.get('dialog.modal .modal__footer').contains('button', 'Close').click();
    cy.get('dialog.modal').should('not.exist');
    row(day(2)).should('contain', 'Registered');
    cy.get('@cancel.all').should('have.length', 0);
    session(2).its('registeredCount').should('eq', 1);
  });

  it('ST-UC2.43-04 (TC-UC2.43-04) a session that has started cannot be cancelled', () => {
    pastSession(1, 10).then((id) => {
      registerInThePast(id, 1);
      openMine();
      row(day(-1)).should('contain', 'Registered').find('button').should('not.exist');
      call('memberHuong', id, 'cancel-registration').then(refused(409, 'SLOT_ALREADY_STARTED'));
      session(id).its('registeredCount').should('eq', 1);
    });
  });

  it('ST-UC2.43-05 (TC-UC2.43-05) boundary: the only place of a full class can be taken again after a cancellation', () => {
    registered(11, 1).then((id) => {
      call('memberHan', id, 'registrations', hanPackage).then(refused(409, 'SESSION_FULL'));
      openMine();
      row(day(11)).contains('button', 'Cancel registration').click();
      confirm();
      row(day(11)).should('contain', 'Cancelled');
      call('memberHan', id, 'registrations', hanPackage).its('status').should('eq', 201);
      session(id).should('include', { registeredCount: 1, freePlaces: 0 });
    });
  });

  it('ST-UC2.43-06 (TC-UC2.43-06) a registration that does not exist or is already cancelled is refused', () => {
    for (const id of [5, 3]) call('memberHuong', id, 'cancel-registration').then(refused(409, 'NOT_REGISTERED'));
    // Cancelled in another window while this page is open: the page shows a message and the new state.
    registered(12).then((id) => {
      openMine();
      row(day(12)).contains('button', 'Cancel registration').should('be.visible');
      call('memberHuong', id, 'cancel-registration').its('status').should('eq', 200);
      row(day(12)).contains('button', 'Cancel registration').click();
      confirm();
      cy.wait('@cancel').its('response.statusCode').should('eq', 409);
      cy.get('.toast--error').should('be.visible');
      row(day(12)).should('contain', 'Cancelled');
    });
  });

  it('ST-UC2.43-07 (TC-UC2.43-07) only the member who registered can cancel', () => {
    for (const role of ['receptionist', 'branchManager', 'instructor', 'admin']) call(role, 2, 'cancel-registration').its('status').should('eq', 403);
    call('memberHan', 2, 'cancel-registration', hanPackage).then(refused(409, 'NOT_REGISTERED'));
    call('memberHan', 2, 'cancel-registration', 5).then(refused(404, 'NOT_FOUND'));
    openMine('memberHan');
    cy.get('#mine').should('not.contain', dmy(day(2)));
    session(2).its('registeredCount').should('eq', 1);
  });
});
