// UC 2.40 Manage member tiers. Source test cases: docs/test/FITLife_S4-06D_Test_Cases.xlsx.
// Seed: Silver 1/0/0%, Gold 2/100/5%, Platinum 3/300/10%; Hưng and Vy are Gold, the other three members Silver.
describe('UC 2.40 Manage member tiers', () => {
  before(() => {
    cy.resetData();
    cy.apiAs('admin', 'GET', '/member-tiers');
  });

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('POST', '**/api/v1/member-tiers').as('create');
  });

  const SEED = [['1', 'Silver', '0', '0%', '3'], ['2', 'Gold', '100', '5%', '2'], ['3', 'Platinum', '300', '10%', '0']];
  const tiersAre = (expected) => cy.get('#tiers tbody tr').should((tr) => {
    expect([...tr].map((r) => [...r.cells].slice(0, 5).map((c) => c.textContent))).to.deep.eq(expected);
  });
  const row = (name) => cy.contains('#tiers tbody tr', name);

  function open() {
    cy.loginAs('admin');
    cy.visit('/pages/management/member-tiers.html');
    row('Platinum').should('be.visible');
  }
  function fill(values) {
    for (const [name, value] of Object.entries(values)) {
      cy.get(`dialog.modal [name="${name}"]`).clear();
      if (value !== '') cy.get(`dialog.modal [name="${name}"]`).type(value);
    }
    cy.get('dialog.modal').contains('button', 'Save').click();
  }
  function add(tierName, tierRank, minYearlyPoints, discountPercent) {
    cy.get('#new-tier').click();
    fill({ tierName, tierRank, minYearlyPoints, discountPercent });
  }
  const remove = (name) => {
    row(name).contains('button', 'Delete').click();
    cy.get('dialog.modal').contains('button', 'Delete').click();
    cy.get('#tiers').should('not.contain', name);
  };

  it('ST-UC2.40-01 (TC-UC2.40-01) the tiers are listed by rank with points, discount and members', () => {
    open();
    tiersAre(SEED);
  });

  it('ST-UC2.40-02 (TC-UC2.40-02, TC-UC2.40-09) a new tier is added and, without members, deleted again', () => {
    open();
    add('Diamond', 4, 500, 15);
    cy.get('.toast').should('contain', 'Tier saved.');
    tiersAre([...SEED, ['4', 'Diamond', '500', '15%', '0']]);
    remove('Diamond');
    tiersAre(SEED);
  });

  it('ST-UC2.40-03 (TC-UC2.40-03) a used name, rank or number of points is refused', () => {
    open();
    for (const [values, field] of [[['Gold', 4, 500, 15], 'tierName'], [['Diamond', 3, 500, 15], 'tierRank'], [['Diamond', 4, 300, 15], 'minYearlyPoints']]) {
      add(...values);
      cy.wait('@create').then(({ response }) => {
        expect(response.statusCode).to.eq(409);
        expect(response.body.error.details.map((d) => d.field)).to.include(field);
      });
      cy.get('.toast--error').should('contain', 'already used');
      tiersAre(SEED);
    }
  });

  it('ST-UC2.40-04 (TC-UC2.40-04, TC-UC2.40-06) boundary: a discount of 0% and 100% is saved; -1%, 101% and an empty one are refused', () => {
    open();
    for (const discount of [-1, 101, '']) {
      add('Diamond', 4, 500, discount);
      cy.get('dialog.modal [name="discountPercent"]').should('match', ':invalid');
      cy.get('dialog.modal').contains('button', 'Cancel').click();
    }
    cy.get('@create.all').should('have.length', 0);
    cy.apiAs('admin', 'POST', '/member-tiers', { tierName: 'Diamond', tierRank: 4, minYearlyPoints: 500, discountPercent: 101 }).its('status').should('eq', 422);
    for (const discount of [0, 100]) {
      add('Diamond', 4, 500, discount);
      row('Diamond').find('td').eq(3).should('have.text', `${discount}%`);
      remove('Diamond');
    }
  });

  it('ST-UC2.40-05 (TC-UC2.40-05) a higher rank needs more points than the rank below', () => {
    open();
    add('Diamond', 4, 299, 15);
    cy.wait('@create').then(({ response }) => {
      expect(response.statusCode).to.eq(422);
      expect(response.body.error.details[0].code).to.eq('TIER_ORDER');
    });
    cy.get('.toast--error').should('be.visible');
    tiersAre(SEED);
    add('Diamond', 4, 301, 15);
    row('Diamond').should('contain', '301');
    remove('Diamond');
  });

  it('ST-UC2.40-06 (TC-UC2.40-07, TC-UC2.40-08) a new discount counts for the next invoice, not for an old one', () => {
    const sale = { memberId: 1, discountAmount: 0, lines: [{ type: 'PRODUCT', variantId: 5, quantity: 2 }] };
    cy.apiAs('receptionist', 'POST', '/invoices/preview', sale).its('body.data.totalAmount').should('eq', 285000); // 300.000 less 5%
    open();
    row('Gold').contains('button', 'Edit').click();
    fill({ discountPercent: 7 });
    tiersAre([SEED[0], ['2', 'Gold', '100', '7%', '2'], SEED[2]]);
    cy.apiAs('receptionist', 'POST', '/invoices/preview', sale).its('body.data.totalAmount').should('eq', 279000);
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/members.html');
    cy.get('[name="memberQuery"]').type('FL-00001{enter}');
    cy.get('.desk-profile').should('contain', '7% discount');
    cy.loginAs('member');
    cy.visit('/pages/member/membership.html');
    cy.get('#tier-sub').should('contain', '7% off');
    open();
    row('Gold').contains('button', 'Edit').click();
    fill({ discountPercent: 5 });
    tiersAre(SEED);
    cy.task('sql', 'SELECT TierDiscountPercent AS p FROM dbo.INVOICE WHERE InvoiceID = 5').its('0.p').should('eq', 5);
  });

  it('ST-UC2.40-07 (TC-UC2.40-09) a tier with members cannot be deleted', () => {
    open();
    row('Silver').should('contain', 'Has members').contains('button', 'Delete').should('not.exist');
    cy.apiAs('admin', 'DELETE', '/member-tiers/1').then(({ status, body }) => expect([status, body.error.code]).to.deep.eq([409, 'TIER_HAS_MEMBERS']));
    cy.reload();
    tiersAre(SEED);
  });

  it('ST-UC2.40-08 (TC-UC2.40-11) only the Admin manages tiers; the other roles may read them', () => {
    for (const role of ['branchManager', 'receptionist', 'member', 'pt']) {
      cy.apiAs(role, 'GET', '/member-tiers').its('body.data').should('have.length', 3);
      cy.apiAs(role, 'DELETE', '/member-tiers/3').its('status').should('eq', 403);
      cy.apiAs(role, 'PATCH', '/member-tiers/2', { discountPercent: 99 }).its('status').should('eq', 403);
    }
    cy.loginAs('branchManager');
    cy.visit('/pages/management/dashboard.html');
    cy.get('a[href*="branches.html"]').should('exist');
    cy.get('a[href*="member-tiers.html"]').should('not.exist');
    cy.visit('/pages/management/member-tiers.html');
    cy.location('pathname').should('eq', '/pages/management/dashboard.html');
  });
});
