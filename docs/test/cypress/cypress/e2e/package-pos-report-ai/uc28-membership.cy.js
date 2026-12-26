// UC 2.8 View membership, PT quota, loyalty points, tier. Source test cases: docs/test/FITLife_S4-06C_Test_Cases.xlsx.
// Seed: Hưng has Gym 12 tháng (valid) and a PT package (expired, 0 left), Gold, 138 points; Hân has a PT package in date with 0 left.
import { money, day, dmy } from '../../support/values';

describe('UC 2.8 View membership, PT quota, loyalty points, tier', () => {
  before(() => cy.resetData());

  beforeEach(() => cy.setLanguage('en'));

  function membership(role) {
    cy.loginAs(role);
    cy.visit('/pages/member/membership.html');
  }
  function lookUp(code) {
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/members.html');
    cy.get('[name="memberQuery"]').type(`${code}{enter}`);
  }

  it('ST-UC2.8-01 (TC-UC2.8-11) a Gym package shows its dates, price and invoice, and no session quota', () => {
    membership('member');
    cy.get('#pk-count').should('contain', '2 packages');
    cy.contains('.subscription', 'Gym 12 tháng')
      .should('contain', 'Valid')
      .and('contain', `${dmy(day(-120))} – ${dmy(day(244))}`)
      .and('contain', money(5500000))
      .and('contain', '#3')
      .and('not.contain', 'sessions');
  });

  it('ST-UC2.8-02 (TC-UC2.8-05) the points, the tier and the gap to the next tier are shown', () => {
    membership('member');
    cy.get('#tier').should('have.text', 'Gold');
    cy.get('#tier-sub').should('have.text', '138 points · 5% off');
    cy.get('#tier-note').should('contain', '162 points to Platinum');
  });

  it('ST-UC2.8-03 (TC-UC2.8-01, TC-UC2.8-04) used-up and expired packages stay in the list, and Expired comes before Used up', () => {
    membership('memberHan');
    cy.contains('.subscription', 'PT 1 kèm 1').should('contain', 'Used up').and('contain', '10 / 0').and('contain', dmy(day(134)));
    membership('memberHuy');
    cy.contains('.subscription', 'Vé Spa 1 lần').should('contain', 'Expired').and('contain', '1 / 0').and('not.contain', 'Used up');
  });

  it('ST-UC2.8-04 (TC-UC2.8-03) a member without a package sees the empty state', () => {
    // Accounts are only created together with a package (UC 2.1), so the empty list is stubbed; the screen is real.
    cy.intercept('GET', '**/api/v1/members/me/purchased-packages*', { data: [], meta: { page: 1, pageSize: 100, totalItems: 0, totalPages: 0 } });
    membership('memberHuong');
    cy.get('#packages').should('contain', 'You have no purchased packages.').find('.subscription').should('not.exist');
    cy.get('#pk-count').should('contain', '0 packages');
  });

  it('ST-UC2.8-05 (TC-UC2.8-06) the desk finds a member by QR code and phone number; an unknown number shows no member', () => {
    lookUp('FL-00001');
    cy.get('.desk-profile').should('contain', 'Hoàng Gia Hưng').and('contain', 'Gold tier · 138 points').and('contain', '5% discount');
    cy.contains('.retail-section', 'Member profile').find('tbody tr').should('have.length', 2);
    cy.get('[name="memberQuery"]').clear().type('0933456789{enter}');
    cy.get('.desk-profile').should('contain', 'Bùi Khánh Vy').and('contain', '122 points');
    cy.get('[name="memberQuery"]').clear().type('0999999911{enter}');
    cy.contains('No member found for “0999999911”.').should('be.visible');
    cy.get('.desk-profile').should('not.exist');
  });

  it('ST-UC2.8-06 (TC-UC2.8-07) boundary: an invoice under 100.000 VND gives 0 points and the tier stays Silver', () => {
    cy.apiAs('receptionist', 'POST', '/invoices', {
      newMember: { fullName: 'Lê Không Điểm', phoneNumber: '0977000028', nationalId: '079300000028', gender: 'MALE', dateOfBirth: '1999-01-01', email: 'cypress.uc28@example.com' },
      discountAmount: 250001, paymentMethod: 'CASH', expectedTotalAmount: 99999, lines: [{ type: 'PACKAGE', packageId: 5 }],
    }).its('status').should('eq', 201);
    lookUp('0977000028');
    cy.get('.desk-profile').should('contain', 'Silver tier · 0 points').and('contain', '0% discount');
  });

  it('ST-UC2.8-07 (TC-UC2.8-08) a malformed code is refused and no profile is shown', () => {
    lookUp('abc');
    cy.get('.toast').should('contain', 'Scan the QR code (FL-xxxxx) or type a 10-digit phone number.');
    cy.get('.desk-profile').should('not.exist');
    cy.apiAs('member', 'GET', '/members/me/purchased-packages?state=INVALID').its('status').should('eq', 422);
  });

  it('ST-UC2.8-08 (TC-UC2.8-02) a member cannot read the packages or points of another member', () => {
    for (const path of ['/members/2/purchased-packages', '/purchased-packages/5', '/members/2/loyalty']) {
      cy.apiAs('member', 'GET', path).then((res) => {
        expect(res.status, path).to.be.oneOf([403, 404]);
        expect(res.body).not.to.have.property('data');
      });
    }
    membership('member');
    cy.get('#packages').should('not.contain', 'Lớp nhóm 6 tháng');
  });

  it('ST-UC2.8-09 (TC-UC2.8-10) a PT package with a training plan links to it, a Gym package does not', () => {
    membership('memberVy');
    cy.contains('.subscription', 'PT 1 kèm 1').should('contain', '10 / 7').contains('button', 'Open training plan').should('be.visible');
    cy.contains('.subscription', 'Gym 12 tháng').find('button').should('not.exist');
  });

  it('ST-UC2.8-10 (TC-UC2.8-02) one purchased package is open to its member, its PT and its branch only', () => {
    const VY_PT = 7; // sold at branch 2, taught by Phạm Đức Huy
    const HAN_PT = 8; // sold at branch 1, taught by another PT
    const read = (role, id) => cy.apiAs(role, 'GET', `/purchased-packages/${id}`);
    for (const role of ['memberVy', 'pt', 'branchManager2', 'receptionist', 'admin']) {
      read(role, VY_PT).its('body.data').should((data) => {
        expect(data.member.memberId).to.eq(4);
        expect(data.package.packageName).to.eq('PT 1 kèm 1 (10 buổi)');
      });
    }
    for (const [role, id] of [['member', VY_PT], ['branchManager', VY_PT], ['pt', HAN_PT], ['admin', 9999]]) read(role, id).its('status').should('eq', 404);
  });
});
