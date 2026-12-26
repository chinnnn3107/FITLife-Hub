// UC 2.54 Confirm spa visit. Source test cases: docs/test/FITLife_S4-06C_Test_Cases.xlsx.
// Seed: package 5 is "Vé Spa 1 lần" (1 session, 1 day). Huy's Spa package is used and expired, Hưng never bought one.
import { day } from '../../support/values';

const HUNG = 'FL-00001';

describe('UC 2.54 Confirm spa visit', () => {
  let phone = 0;
  let spa3; // a Spa package with three sessions

  before(() => {
    cy.resetData();
    cy.apiAs('admin', 'POST', '/packages', { packageName: 'Cypress Spa 3', packageType: 'SPA', durationDays: 30, totalSessions: 3, price: 900000 })
      .then(({ status, body }) => {
        expect(status).to.eq(201);
        spa3 = body.data.packageId;
      });
  });

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('POST', '**/spa-visits').as('visit');
  });

  /** Sells a package to a new member; gives { phoneNumber, memberId, purchaseId }. */
  function sell(packageId, total) {
    phone += 1;
    const phoneNumber = `09880002${String(phone).padStart(2, '0')}`;
    return cy.apiAs('receptionist', 'POST', '/invoices', {
      newMember: { fullName: `Spa Guest ${phone}`, phoneNumber, nationalId: `0793000002${String(phone).padStart(2, '0')}`, gender: 'FEMALE', dateOfBirth: '1998-01-01', email: `cypress.spa${phone}@example.com` },
      discountAmount: 0, paymentMethod: 'CASH', expectedTotalAmount: total, lines: [{ type: 'PACKAGE', packageId }],
    }).then(({ status }) => {
      expect(status).to.eq(201);
      return cy.apiAs('receptionist', 'GET', `/check-ins/eligibility?phone=${phoneNumber}`);
    }).then(({ body }) => {
      const { memberId } = body.data.member;
      return cy.apiAs('receptionist', 'GET', `/members/${memberId}/purchased-packages`)
        .then((res) => ({ phoneNumber, memberId, purchaseId: res.body.data[0].purchasedPackageId }));
    });
  }
  const left = (memberId, purchaseId) =>
    cy.apiAs('receptionist', 'GET', `/members/${memberId}/purchased-packages`)
      .then(({ body }) => body.data.find((p) => p.purchasedPackageId === purchaseId).remainingSessions);
  const confirmByApi = (purchaseId, role = 'receptionist') => cy.apiAs(role, 'POST', `/purchased-packages/${purchaseId}/spa-visits`);

  function lookUp(code) {
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/checkin.html');
    cy.get('#scan-input').type(`${code}{enter}`);
    cy.get('#spa').should('be.visible');
  }
  const item = () => cy.get('#spa .checkin-spa__item');
  function confirm() {
    item().contains('button', 'Confirm Spa visit').click();
    cy.get('dialog.modal').contains('button', 'Confirm Spa visit').click();
  }

  it('ST-UC2.54-01 (TC-UC2.54-01) one confirmation uses one session; cancelling the question uses none', () => {
    sell(spa3, 900000).then(({ phoneNumber, memberId, purchaseId }) => {
      lookUp(phoneNumber);
      item().should('contain', 'Cypress Spa 3').and('contain', 'Total 3 / used 0 / left 3');
      item().contains('button', 'Confirm Spa visit').click();
      cy.get('dialog.modal').should('contain', '3 → 2').contains('button', 'Cancel').click();
      cy.get('dialog.modal').should('not.exist');
      item().should('contain', 'left 3');
      cy.get('@visit.all').should('have.length', 0);

      confirm();
      cy.get('.toast').should('contain', 'Spa visit confirmed · 2 sessions left.');
      item().should('contain', 'Total 3 / used 1 / left 2');
      lookUp(phoneNumber);
      item().should('contain', 'left 2');
      left(memberId, purchaseId).should('eq', 2);
    });
  });

  it('ST-UC2.54-02 (TC-UC2.54-06) boundary: the last session can be used, then the package is used up', () => {
    sell(5, 350000).then(({ phoneNumber, purchaseId }) => {
      lookUp(phoneNumber);
      item().should('contain', 'Total 1 / used 0 / left 1');
      confirm();
      cy.get('.toast').should('contain', '0 sessions left');
      item().should('contain', 'left 0').and('contain', 'Used up').find('button').should('not.exist');
      cy.get('#spa').should('contain', 'Spa packages are sold at the reception counter (POS).');
      confirmByApi(purchaseId).then(({ status, body }) => expect([status, body.error.code]).to.deep.eq([409, 'NO_SESSIONS_LEFT']));
    });
  });

  it('ST-UC2.54-03 (TC-UC2.54-03, TC-UC2.54-06) without a usable Spa package the desk sees the reason and no button', () => {
    lookUp(HUNG);
    cy.get('#spa').should('contain', 'This member has no Spa package.').and('contain', 'sold at the reception counter');
    item().should('not.exist');
    lookUp('FL-00003'); // Huy
    cy.get('#spa').should('contain', 'No Spa package of this member is valid today');
    item().should('contain', 'Vé Spa 1 lần').and('contain', 'Expired').find('button').should('not.exist');
    cy.apiAs('receptionist', 'GET', '/members/3/purchased-packages?packageType=SPA').its('body.data.0').then((pkg) => {
      expect(pkg.endDate < day()).to.eq(true);
      confirmByApi(pkg.purchasedPackageId).its('status').should('eq', 409);
    });
  });

  it('ST-UC2.54-04 (TC-UC2.54-04) a locked member account cannot use a session', () => {
    sell(5, 350000).then(({ phoneNumber, memberId, purchaseId }) => {
      cy.apiAs('admin', 'GET', `/members?phone=${phoneNumber}`).its('body.data.0.accountId').then((accountId) =>
        cy.apiAs('admin', 'PATCH', `/accounts/${accountId}/status`, { status: 'DISABLED' }).its('status').should('eq', 200));
      lookUp(phoneNumber);
      item().find('button').should('not.exist');
      confirmByApi(purchaseId).then(({ status, body }) => expect([status, body.error.code]).to.deep.eq([409, 'MEMBER_ACCOUNT_DISABLED']));
      left(memberId, purchaseId).should('eq', 1);
    });
  });

  it('ST-UC2.54-05 (TC-UC2.54-05) the last session used at another desk cannot be used a second time', () => {
    cy.apiAs('receptionist2', 'GET', '/packages'); // signs in before the page is open
    sell(5, 350000).then(({ phoneNumber, memberId, purchaseId }) => {
      lookUp(phoneNumber);
      item().should('contain', 'left 1');
      confirmByApi(purchaseId, 'receptionist2').its('status').should('eq', 201); // the other desk, while this screen is open
      confirm();
      cy.wait('@visit').its('response.statusCode').should('eq', 409);
      cy.get('.toast--error').should('be.visible');
      left(memberId, purchaseId).should('eq', 0);
    });
  });

  it('ST-UC2.54-06 (TC-UC2.54-02) a Gym purchase or a malformed ID is refused', () => {
    confirmByApi(4).then(({ status, body }) => expect([status, body.error.code]).to.deep.eq([409, 'NOT_A_SPA_PACKAGE']));
    confirmByApi('abc').its('status').should('eq', 422);
    confirmByApi(999999).its('status').should('eq', 404);
  });

  it('ST-UC2.54-07 (TC-UC2.54-07) only a Receptionist confirms a Spa visit', () => {
    sell(5, 350000).then(({ memberId, purchaseId }) => {
      for (const [role, home] of [['member', '/pages/member/home.html'], ['branchManager', '/pages/management/dashboard.html']]) {
        confirmByApi(purchaseId, role).its('status').should('eq', 403);
        cy.loginAs(role);
        cy.visit('/pages/staff/checkin.html');
        cy.location('pathname').should('eq', home);
      }
      left(memberId, purchaseId).should('eq', 1);
    });
  });
});
