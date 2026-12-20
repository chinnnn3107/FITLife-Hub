// UC 2.42 Register for a group session. Source test cases: docs/test/FITLife_S4-06D_Test_Cases.xlsx.
// Seed: Hương (member 2) has the group class package 5 and is registered for session 2 (in two days, 18:00);
// Vy has a PT session in three days at 17:00. Each test creates its own session on its own day.
import { day, dmy } from '../../support/values';
import { createSession, pastSession, buyGroupPackage, session } from '../../support/groupClasses';

describe('UC 2.42 Register for a group session', () => {
  let hanPackage;

  before(() => {
    cy.resetData();
    for (const role of ['admin', 'memberHuong', 'memberHan', 'member']) cy.apiAs(role, 'GET', '/branches');
    buyGroupPackage(5).then((id) => (hanPackage = id));
    buyGroupPackage(4);
  });

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('POST', '**/group-sessions/*/registrations').as('register');
  });

  const row = () => cy.get('#timetable tbody tr');
  const dialog = () => cy.get('dialog.modal');
  function open(role, date) {
    cy.loginAs(role);
    cy.visit('/pages/member/group-classes.html');
    cy.get('#timetable').should('contain', 'Vinyasa Flow buổi tối');
    cy.get('#date').invoke('val', date).trigger('change');
    row().should('have.length', 1).and('contain', dmy(date));
  }
  function register() {
    row().contains('button', 'Register').click();
    dialog().contains('button', 'Register').click();
  }
  const registerByApi = (role, id, purchasedPackageId) => cy.apiAs(role, 'POST', `/group-sessions/${id}/registrations`, { purchasedPackageId });
  const refused = (status, code) => (res) => expect([res.status, res.body.error.code]).to.deep.eq([status, code]);

  it('ST-UC2.42-01 (TC-UC2.42-01, TC-UC2.42-02) a member registers with the group class package and one place is taken', () => {
    createSession(day(10), 10).then((id) => {
      open('memberHuong', day(10));
      row().should('contain', 'Yoga').and('contain', 'Huỳnh Mai Chi').and('contain', 'FITLife Thảo Điền').and('contain', '20 / 20');
      row().contains('button', 'Register').click();
      dialog().should('contain', 'Lớp nhóm 6 tháng').and('contain', dmy(day(10))).contains('button', 'Register').click();
      cy.wait('@register').its('response.statusCode').should('eq', 201);
      cy.get('.toast').should('contain', 'Registered for Vinyasa Flow buổi tối');
      row().should('contain', '19 / 20').and('contain', 'Registered');
      cy.contains('#tabs button', 'My classes').click();
      cy.contains('#mine tbody tr', dmy(day(10))).should('contain', 'Registered').and('contain', 'Cancel registration');
      session(id).its('registeredCount').should('eq', 1);
    });
  });

  it('ST-UC2.42-02 (TC-UC2.42-04) boundary: the last place can be taken, then the class is full and other sessions are proposed', () => {
    createSession(day(11), 10, 1).then((id) => {
      open('memberHan', day(11));
      row().should('contain', '1 / 1');
      register();
      cy.wait('@register').its('response.statusCode').should('eq', 201);

      open('memberHuong', day(11));
      row().should('contain', 'Full').contains('button', 'Other sessions').click();
      dialog().should('contain', 'Other sessions of Vinyasa Flow buổi tối').find('tbody').should('contain', dmy(day(2))).and('not.contain', dmy(day(11)));
      registerByApi('memberHuong', id, 5).then(refused(409, 'SESSION_FULL'));
      session(id).its('registeredCount').should('eq', 1);
    });
  });

  it('ST-UC2.42-03 (TC-UC2.42-03) the last place is taken by another member while the page is open', () => {
    createSession(day(12), 10, 1).then((id) => {
      open('memberHuong', day(12));
      row().should('contain', '1 / 1');
      registerByApi('memberHan', id, hanPackage).its('status').should('eq', 201);
      register();
      cy.wait('@register').its('response.statusCode').should('eq', 409);
      cy.get('.toast--error').should('be.visible');
      dialog().should('contain', 'Other sessions of');
      session(id).its('registeredCount').should('eq', 1);
    });
  });

  it('ST-UC2.42-04 (TC-UC2.42-05) without a group class package the member is sent to the reception counter', () => {
    createSession(day(13), 10).then((id) => {
      open('member', day(13)); // Hưng has a Gym package only
      cy.get('#no-package').should('be.visible').and('contain', 'Packages are sold at the reception counter.');
      row().contains('button', 'Register').click();
      cy.get('.toast--error').should('contain', 'You have no GroupClass package valid on');
      cy.get('@register.all').should('have.length', 0);
      registerByApi('member', id, 4).then(refused(409, 'PACKAGE_NOT_VALID'));
      session(id).its('registeredCount').should('eq', 0);
    });
  });

  it('ST-UC2.42-05 (TC-UC2.42-06) a session at the time of a PT session is refused and the conflict is shown', () => {
    createSession(day(3), 17).then((id) => {
      open('memberVy', day(3));
      register();
      cy.wait('@register').its('response.body.error.code').should('eq', 'MEMBER_SLOT_OVERLAP');
      dialog().should('contain', 'Time conflict').and('contain', 'you already have a PT appointment with Phạm Đức Huy').and('contain', '17:00');
      session(id).its('registeredCount').should('eq', 0);
    });
  });

  it('ST-UC2.42-06 (TC-UC2.42-07, TC-UC2.42-09) a second registration is refused; after a cancellation the same record is used again', () => {
    open('memberHuong', day(2));
    row().should('contain', 'Registered').contains('button', /^Register$/).should('not.exist');
    registerByApi('memberHuong', 2, 5).then(refused(409, 'ALREADY_REGISTERED'));

    open('memberHuong', day(4)); // she cancelled this one
    row().should('contain', '25 / 25');
    register();
    row().should('contain', '24 / 25').and('contain', 'Registered');
    cy.contains('#tabs button', 'My classes').click();
    cy.get('#mine').should('contain', dmy(day(4)));
    cy.get(`#mine tbody tr:contains("${dmy(day(4))}")`).should('have.length', 1).and('contain', 'Registered');
  });

  it('ST-UC2.42-07 (TC-UC2.42-08) a cancelled or started session is not offered and cannot be registered', () => {
    createSession(day(14), 10).then((id) => {
      cy.apiAs('admin', 'POST', `/group-sessions/${id}/cancel`).its('status').should('eq', 200);
      registerByApi('memberHuong', id, 5).then(refused(409, 'SESSION_STATE_INVALID'));
    });
    pastSession(1, 10).then((id) => {
      registerByApi('memberHuong', id, 5).then(refused(409, 'SLOT_ALREADY_STARTED'));
    });
    cy.loginAs('memberHuong');
    cy.visit('/pages/member/group-classes.html');
    cy.get('#timetable tbody').should('contain', dmy(day(2))).and('not.contain', dmy(day(14))).and('not.contain', dmy(day(-1)));
  });

  it('ST-UC2.42-08 (TC-UC2.42-10) only a Member registers, and only with an own package', () => {
    createSession(day(15), 10).then((id) => {
      for (const role of ['receptionist', 'branchManager', 'instructor', 'admin']) registerByApi(role, id, 5).its('status').should('eq', 403);
      registerByApi('memberHuong', id, hanPackage).then(refused(404, 'NOT_FOUND'));
      cy.apiAs('memberHuong', 'POST', `/group-sessions/${id}/registrations`, {}).its('status').should('eq', 422);
      session(id).its('registeredCount').should('eq', 0);
    });
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/group-sessions.html');
    cy.get('#list tbody').should('contain', 'Vinyasa Flow buổi tối');
    cy.contains('#list button', 'Register').should('not.exist');
  });
});
