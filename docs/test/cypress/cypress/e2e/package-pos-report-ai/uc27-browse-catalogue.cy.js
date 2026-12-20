// UC 2.7 Browse membership packages & available products. Source test cases: docs/test/FITLife_S4-06C_Test_Cases.xlsx.
// Seed: packages 1-5 are on sale, package 6 (Gym 6 tháng) is not; yoga mat has 0 in stock at branch 1 and is not sold at branch 2.
import { money } from '../../support/values';

describe('UC 2.7 Browse membership packages & available products', () => {
  before(() => cy.resetData());

  beforeEach(() => cy.setLanguage('en'));

  const open = () => {
    cy.visit('/pages/public/home.html');
    cy.get('#package-list .lp-plan h3').should('have.length', 5);
    cy.get('#products-row .lp-prod').should('have.length', 3);
  };
  const product = (name) => cy.contains('#products-row .lp-prod', name);

  it('ST-UC2.7-01 (TC-UC2.7-01) a visitor filters and sorts the packages on sale', () => {
    open();
    cy.get('#package-list').should('not.contain', 'Gym 6 tháng');
    cy.get('#package-list .lp-plan__price').first().should('contain', money(350000)); // cheapest first
    cy.get('#sort').select('price-desc');
    cy.get('#package-list .lp-plan__price').first().should('contain', money(5500000));

    cy.get('#type-filter [data-type="SPA"]').click();
    cy.get('#package-list .lp-plan').should('have.length', 1).and('contain', 'Vé Spa 1 lần').and('contain', money(350000));
    cy.get('#type-filter [data-type="PT"]').click();
    cy.get('#package-list .lp-plan').should('have.length', 1).and('contain', 'PT 1 kèm 1 (10 buổi)').and('contain', '10 sessions').and('contain', '180 days');
  });

  it('ST-UC2.7-02 (TC-UC2.7-02, TC-UC2.7-03) a package that is off sale is hidden from a visitor and a member, not from the Admin', () => {
    const names = (res) => res.body.data.map((pkg) => pkg.packageName);
    cy.request({ url: '/api/v1/packages/6', failOnStatusCode: false }).its('status').should('eq', 404);
    cy.request('/api/v1/packages?includeOffSale=true').then(names).should('not.include', 'Gym 6 tháng');
    cy.apiAs('member', 'GET', '/packages/6').its('status').should('eq', 404);
    cy.apiAs('member', 'GET', '/packages?includeOffSale=true').then(names).should('not.include', 'Gym 6 tháng');
    cy.loginAs('admin');
    cy.visit('/pages/management/catalog.html');
    cy.contains('#packages-body tr', 'Gym 6 tháng').should('contain', 'No');
  });

  it('ST-UC2.7-03 (TC-UC2.7-04) a visitor sees the options, the price and the stock of a product at the chosen branch', () => {
    open();
    product('Bình nước FITLife').should('contain', 'Water bottle').and('contain', 'Nhựa Tritan, không chứa BPA').and('contain', '1L · Xanh')
      .and('contain', money(150000)).and('contain', 'In stock at FITLife Thảo Điền');
    product('Whey Protein').contains('button', '5lbs · Socola').click();
    product('Whey Protein').should('contain', money(4190000));
    cy.get('#product-branch').select('FITLife Phú Nhuận');
    product('Bình nước FITLife').should('contain', 'In stock at FITLife Phú Nhuận');
    product('Thảm Yoga FITLife').should('contain', 'Not sold at this branch');
  });

  it('ST-UC2.7-04 (TC-UC2.7-05) a product with no stock left is marked and another one can be chosen', () => {
    open();
    product('Thảm Yoga FITLife').should('contain', 'Out of stock').and('contain', money(450000));
    cy.get('#category [data-cat="WATER_BOTTLE"]').click();
    cy.get('#products-row .lp-prod').should('have.length', 1).and('contain', 'In stock');
  });

  it('ST-UC2.7-05 (TC-UC2.7-06) a category with everything off sale shows the empty message', () => {
    const spa = (isOnSale) => cy.apiAs('admin', 'PATCH', '/packages/5', { isOnSale }).its('status').should('eq', 200);
    spa(false);
    cy.visit('/pages/public/home.html?type=SPA');
    cy.get('#package-list').should('contain', 'No packages on sale right now.').find('.lp-plan').should('not.exist');
    spa(true);
    cy.reload();
    cy.get('#package-list .lp-plan').should('have.length', 1);
  });

  it('ST-UC2.7-06 (TC-UC2.7-07) the catalogue sends the buyer to the reception and offers no online payment', () => {
    open();
    cy.get('#package-list .lp-plan').each((plan) => cy.wrap(plan).contains('a', 'Sign up at the desk').should('have.attr', 'href', '#branches'));
    cy.contains('For reference — sign up and pay at the front desk.').should('exist');
    cy.contains('h2', 'Products at the desk').should('exist');
    cy.get('#products-row').find('a, form').should('not.exist');
    cy.contains('#packages, #products', /add to cart|checkout|pay now/i).should('not.exist');
  });

  it('ST-UC2.7-07 (TC-UC2.7-08) wrong filter values are refused without any item', () => {
    for (const url of ['/api/v1/packages?packageType=INVALID', '/api/v1/products?branchId=abc', '/api/v1/products?pageSize=101']) {
      cy.request({ url, failOnStatusCode: false }).then((res) => {
        expect(res.status, url).to.eq(422);
        expect(res.body.error.code).to.eq('VALIDATION_ERROR');
        expect(res.body).not.to.have.property('data');
      });
    }
    cy.request('/api/v1/products?pageSize=100').its('status').should('eq', 200); // the largest page
  });
});
