// UC 2.9 Manage Membership packages. Source test cases: docs/test/FITLife_S4-06C_Test_Cases.xlsx.
// Packages are never deleted (PKG-01): a package created here is taken off sale at the end of its scenario.
import { money } from '../../support/values';

describe('UC 2.9 Manage Membership packages', () => {
  before(() => cy.resetData());

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('POST', '**/api/v1/packages').as('create');
    cy.intercept('PATCH', '**/api/v1/packages/*').as('update');
  });

  function open() {
    cy.loginAs('admin');
    cy.visit('/pages/management/catalog.html');
    cy.get('#packages-body tbody tr').should('have.length.at.least', 6);
  }
  const row = (name) => cy.contains('#packages-body tbody tr', name);
  const form = () => cy.get('#packages-body form');
  function fill(values) {
    for (const [name, value] of Object.entries(values)) {
      if (name === 'packageType') form().find('[name="packageType"]').select(value);
      else {
        form().find(`[name="${name}"]`).clear();
        if (value !== '') form().find(`[name="${name}"]`).type(value);
      }
    }
  }
  const save = () => form().contains('button', 'Save').click();
  function takeOffSale(name) {
    row(name).contains('button', 'Edit').click();
    form().find('[name="isOnSale"]').uncheck();
    save();
    row(name).should('contain', 'No');
  }

  it('ST-UC2.9-01 (TC-UC2.9-01) the Admin creates a Spa package; it is listed and can be sold', () => {
    open();
    cy.contains('button', '+ New package').click();
    fill({ packageName: 'Cypress Spa 3 lượt', packageType: 'SPA', price: 100000, durationDays: 30, totalSessions: 3 });
    save();
    cy.wait('@create').its('response.statusCode').should('eq', 201);
    row('Cypress Spa 3 lượt').should('contain', 'Spa').and('contain', '30 days').and('contain', '3').and('contain', money(100000)).and('contain', 'Yes');

    cy.visit('/pages/public/home.html?type=SPA');
    cy.contains('#package-list .lp-plan', 'Cypress Spa 3 lượt').should('contain', '3 sessions');
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/checkout.html');
    cy.contains('.pos-card', 'Cypress Spa 3 lượt').should('contain', money(100000));
    open();
    takeOffSale('Cypress Spa 3 lượt');
  });

  it('ST-UC2.9-02 (TC-UC2.9-02) PT and Spa need sessions; boundary: 0 is refused, 1 is saved', () => {
    cy.apiAs('admin', 'POST', '/packages', { packageName: 'Cypress Quota', packageType: 'PT', durationDays: 10, totalSessions: 0, price: 50000 }).its('status').should('eq', 422);
    open();
    cy.contains('button', '+ New package').click();
    for (const type of ['PT', 'SPA']) {
      for (const totalSessions of ['', '0']) {
        fill({ packageName: 'Cypress Quota', packageType: type, price: 50000, durationDays: 10, totalSessions });
        save();
        form().find('[name="totalSessions"]').should('match', ':invalid');
      }
    }
    cy.get('@create.all').should('have.length', 0);
    fill({ totalSessions: 1 });
    save();
    row('Cypress Quota').should('contain', 'Spa');
    takeOffSale('Cypress Quota');
  });

  it('ST-UC2.9-03 (TC-UC2.9-03) Gym and group class packages have no session quota', () => {
    open();
    cy.contains('button', '+ New package').click();
    for (const type of ['GYM', 'GROUP_CLASS']) {
      fill({ packageType: type });
      form().find('[name="totalSessions"]').should('be.disabled');
      cy.apiAs('admin', 'POST', '/packages', { packageName: 'Cypress Gym', packageType: type, durationDays: 30, totalSessions: 5, price: 50000 }).its('status').should('eq', 422);
    }
    cy.reload();
    cy.get('#packages-body tbody tr').should('have.length.at.least', 6);
    cy.get('#packages-body').should('not.contain', 'Cypress Gym');
  });

  it('ST-UC2.9-04 (TC-UC2.9-04) the type, duration and sessions of a sold package cannot change', () => {
    open();
    for (const change of [{ durationDays: 181 }, { totalSessions: 9 }]) {
      row('PT 1 kèm 1').contains('button', 'Edit').click();
      form().find('[name="packageType"]').should('be.disabled');
      fill({ durationDays: 180, totalSessions: 10, ...change });
      save();
      cy.wait('@update').its('response.body.error.code').should('eq', 'PACKAGE_ALREADY_SOLD');
      cy.get('.toast--error').should('contain', 'The package has been sold');
    }
    cy.reload();
    row('PT 1 kèm 1').should('contain', '180 days').find('td').eq(3).should('have.text', '10');
  });

  it('ST-UC2.9-05 (TC-UC2.9-05) a new price applies to later sales only, and a stopped package leaves the catalogue', () => {
    open();
    row('PT 1 kèm 1').contains('button', 'Edit').click();
    fill({ price: 4100000 });
    save();
    row('PT 1 kèm 1').should('contain', money(4100000));
    cy.apiAs('receptionist', 'POST', '/invoices/preview', { memberId: 2, discountAmount: 0, lines: [{ type: 'PACKAGE', packageId: 4 }] })
      .its('body.data.subtotal').should('eq', 4100000);
    cy.apiAs('admin', 'GET', '/invoices/8').its('body.data.purchasedPackages.0.pricePaid').should('eq', 4000000);

    open();
    takeOffSale('PT 1 kèm 1');
    cy.visit('/pages/public/home.html');
    cy.get('#package-list .lp-plan h3').should('have.length', 4);
    cy.get('#package-list').should('not.contain', 'PT 1 kèm 1');
    cy.apiAs('admin', 'PATCH', '/packages/4', { price: 4000000, isOnSale: true }).its('status').should('eq', 200);
  });

  it('ST-UC2.9-06 (TC-UC2.9-06) a blank name, 0 days or 0 VND is refused; boundary: 1 day and 1 VND are saved', () => {
    open();
    cy.contains('button', '+ New package').click();
    const good = { packageName: 'Cypress Min', packageType: 'GYM', price: 1, durationDays: 1 };
    for (const field of ['packageName', 'price', 'durationDays']) {
      fill({ ...good, [field]: field === 'packageName' ? '' : 0 });
      save();
      form().find(`[name="${field}"]`).should('match', ':invalid');
    }
    cy.get('@create.all').should('have.length', 0);
    fill({ ...good, packageName: '   ' }); // only spaces: the server refuses it
    save();
    cy.wait('@create').its('response.statusCode').should('eq', 422);
    cy.get('.toast--error').should('be.visible');
    fill(good);
    save();
    row('Cypress Min').should('contain', '1 day').and('contain', money(1));
    takeOffSale('Cypress Min');
  });

  it('ST-UC2.9-07 (TC-UC2.9-07) only the Admin changes packages', () => {
    for (const [role, home] of [['receptionist', '/pages/staff/home.html'], ['member', '/pages/member/home.html']]) {
      cy.apiAs(role, 'POST', '/packages', { packageName: 'Cypress denied', packageType: 'GYM', durationDays: 30, totalSessions: null, price: 50000 }).its('status').should('eq', 403);
      cy.apiAs(role, 'PATCH', '/packages/4', { price: 1 }).its('status').should('eq', 403);
      cy.loginAs(role);
      cy.visit('/pages/management/catalog.html');
      cy.location('pathname').should('eq', home);
    }
    cy.loginAs('branchManager'); // sees the stock of the branch, not the packages
    cy.visit('/pages/management/catalog.html');
    cy.contains('#inventory-body tr', 'Bình nước').should('be.visible');
    cy.get('#packages-card').should('not.be.visible');
  });

  it('ST-UC2.9-08 (TC-UC2.9-01) the Admin adds an image to a package; another file type is refused', () => {
    open();
    row('Gym 6 tháng').contains('button', 'Edit').click(); // not on sale: the public page does not change
    const upload = (contents, fileName) => {
      cy.get('#packages-body [name="file"]').selectFile({ contents: Cypress.Buffer.from(contents), fileName, mimeType: 'image/webp' });
      cy.intercept('PUT', '**/api/v1/packages/6/image').as('image');
      cy.contains('#packages-body button', 'Upload image').click();
      return cy.wait('@image');
    };
    upload('not an image', 'fake.webp').its('response.statusCode').should('eq', 422);
    cy.get('.toast--error').should('contain', 'Only PNG, JPG and WebP images are supported.');
    upload('RIFF0000WEBPVP8 ', 'small.webp') // text bytes only: cy.intercept would change binary ones
      .its('response.statusCode').should('eq', 200);
    cy.apiAs('admin', 'GET', '/packages/6').its('body.data.imageUrl').should('match', /^\/uploads\/.+\.webp$/).and('not.contain', 'P06');
  });
});
