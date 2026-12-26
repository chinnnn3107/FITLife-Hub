// UC 2.30 Manage retail products & Inventory. Source test cases: docs/test/FITLife_S4-06C_Test_Cases.xlsx.
// Seed: variant 5 (Bình nước FITLife 1L Xanh, 150.000 VND) has 46 at branch 1 and 29 at branch 2, minimum 10; variant 2 is stocked nowhere.
import { money } from '../../support/values';

const BOTTLE = 'Bình nước FITLife · 1L · Xanh';

describe('UC 2.30 Manage retail products & Inventory', () => {
  before(() => cy.resetData());

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('POST', '**/api/v1/products').as('createProduct');
    cy.intercept('POST', '**/api/v1/products/*/variants').as('createVariant');
    cy.intercept({ method: /POST|PUT/, url: '**/api/v1/branches/*/inventory/**' }).as('stock');
  });

  const stockOf = (branchId, variantId = 5) =>
    cy.apiAs('admin', 'GET', `/branches/${branchId}/inventory?pageSize=100`).then((res) => {
      const row = res.body.data.find((item) => item.variantId === variantId);
      return row ? [row.quantityOnHand, row.minimumQuantity] : null;
    });
  const setStock = (quantityOnHand, minimumQuantity) =>
    cy.apiAs('admin', 'PUT', '/branches/1/inventory/5', { quantityOnHand, minimumQuantity }).its('status').should('eq', 200);

  function openStock(role = 'branchManager') {
    cy.loginAs(role);
    cy.visit(role === 'receptionist' ? '/pages/staff/inventory.html' : '/pages/management/inventory.html');
    row(BOTTLE).should('be.visible');
  }
  const row = (name) => cy.contains('#retail tbody tr', name);
  const cells = (name, quantity, minimum, state) =>
    row(name).find('td').should((td) => {
      expect([td.eq(1).text(), td.eq(2).text(), td.eq(3).text()]).to.deep.eq([String(quantity), String(minimum), state]);
    });
  function changeStock(name, action, values) {
    row(name).contains('button', action).click();
    submitStock(values);
  }
  function submitStock({ quantity, minimum }) {
    cy.get('#retail [name="quantity"]').clear().type(quantity);
    if (minimum !== undefined) cy.get('#retail [name="minimumQuantity"]').clear().type(minimum);
    cy.contains('#retail form button', 'Save').click();
  }

  function openProducts() {
    cy.loginAs('admin');
    cy.visit('/pages/management/products.html');
    card('Bình nước FITLife').should('be.visible');
  }
  const card = (name) => cy.contains('#retail .retail-cards > section', name);
  const form = () => cy.get('#retail form').last();
  function fill(values) {
    for (const [name, value] of Object.entries(values)) {
      form().find(`[name="${name}"]`).then((control) => {
        if (control.is('select')) return cy.wrap(control).select(value);
        cy.wrap(control).clear();
        return value === '' ? null : cy.wrap(control).type(value);
      });
    }
  }
  const save = () => form().contains('button', 'Save').click();

  it('ST-UC2.30-01 (TC-UC2.30-01, TC-UC2.30-06) the Admin creates a product with an image; the public page shows both', () => {
    cy.apiAs('admin', 'GET', '/products');
    openProducts();
    cy.contains('button', 'New product with first variant').click();
    fill({ productName: 'Cypress Bottle', productType: 'WATER_BOTTLE', description: 'Made by a test', size: '750 mL', colour: 'Blue', price: 120000 });
    save();
    cy.wait('@createProduct').its('response.statusCode').should('eq', 201);
    card('Cypress Bottle').should('contain', '750 mL · Blue').and('contain', money(120000));

    card('Cypress Bottle').contains('button', 'Edit variant').click();
    fill({ price: 125000 });
    save();
    card('Cypress Bottle').should('contain', money(125000));

    card('Cypress Bottle').contains('button', 'Edit variant').click();
    cy.intercept('PUT', '**/api/v1/product-variants/*/image').as('image');
    cy.get('#retail [name="file"]').selectFile({ contents: Cypress.Buffer.from('RIFF0000WEBPVP8 '), fileName: 'bottle.webp', mimeType: 'image/webp' });
    cy.contains('button', 'Upload image').click();
    cy.wait('@image').then(({ request, response }) => {
      expect(response.statusCode).to.eq(200);
      const variantId = request.url.match(/product-variants\/(\d+)/)[1];
      const { imageUrl } = response.body.data;
      cy.apiAs('admin', 'POST', `/branches/1/inventory/${variantId}/restock`, { quantity: 3, minimumQuantity: 1 }).its('status').should('eq', 200);
      cy.intercept('GET', imageUrl).as('photo');
      cy.visit('/pages/public/home.html');
      cy.contains('#products-row .lp-prod', 'Cypress Bottle').scrollIntoView().should('contain', money(125000)).and('contain', 'In stock');
      cy.wait('@photo'); // the uploaded image, not the photo of the category
      cy.apiAs('admin', 'PATCH', `/product-variants/${variantId}`, { isOnSale: false });
    });
  });

  it('ST-UC2.30-02 (TC-UC2.30-02, TC-UC2.30-13) the Branch Manager restocks and corrects the stock of the own branch only', () => {
    setStock(46, 10);
    stockOf(2).then((other) => {
      openStock();
      cy.get('[name="branchId"]').should('be.disabled').find('option').should('have.length', 1);
      changeStock(BOTTLE, 'Restock', { quantity: 4 });
      cells(BOTTLE, 50, 10, 'In stock');
      changeStock(BOTTLE, 'Correct counted stock', { quantity: 6, minimum: 3 });
      cells(BOTTLE, 6, 3, 'In stock');
      changeStock(BOTTLE, 'Correct counted stock', { quantity: 0 });
      cells(BOTTLE, 0, 3, 'Out of stock');
      cy.reload();
      cells(BOTTLE, 0, 3, 'Out of stock');
      stockOf(2).should('deep.eq', other);
    });
    setStock(46, 10);
  });

  it('ST-UC2.30-03 (TC-UC2.30-09) a variant without a stock record gets one at this branch', () => {
    stockOf(1, 2).should('be.null');
    openStock();
    cy.contains('#retail .retail-toolbar button', 'Restock').click();
    cy.get('#retail [name="variantId"]').select('Whey Protein Dymatize ISO 100 · 3lbs · Vani');
    submitStock({ quantity: 4, minimum: 2 });
    cells('3lbs · Vani', 4, 2, 'In stock');
    stockOf(2, 2).should('be.null');
  });

  it('ST-UC2.30-04 (TC-UC2.30-04, TC-UC2.30-07, TC-UC2.30-12) a used option, a wrong price or a blank name is refused', () => {
    openProducts();
    card('Bình nước FITLife').contains('button', 'Add variant').click();
    fill({ size: '1L', colour: 'Xanh', price: 99000 });
    save();
    cy.wait('@createVariant').its('response.statusCode').should('eq', 409);
    cy.get('.toast--error').should('be.visible');
    for (const price of ['0', '-1', '']) {
      fill({ size: '2L', price });
      save();
      form().find('[name="price"]').should('match', ':invalid');
    }
    cy.get('@createVariant.all').should('have.length', 1);
    cy.contains('button', 'New product with first variant').click();
    fill({ productName: '', price: 1000 });
    save();
    form().find('[name="productName"]').should('match', ':invalid');
    cy.get('@createProduct.all').should('have.length', 0);
    cy.reload();
    card('Bình nước FITLife').find('article').should('have.length', 1).and('contain', money(150000));
  });

  it('ST-UC2.30-05 (TC-UC2.30-08) a negative or fractional stock is refused and nothing changes', () => {
    setStock(46, 10);
    openStock();
    for (const [action, quantity] of [['Correct counted stock', '-1'], ['Correct counted stock', '1.5'], ['Restock', '0']]) {
      changeStock(BOTTLE, action, { quantity });
      cy.get('#retail [name="quantity"]').should('match', ':invalid');
    }
    cy.get('@stock.all').should('have.length', 0);
    cy.apiAs('admin', 'PUT', '/branches/1/inventory/5', { quantityOnHand: -1, minimumQuantity: 10 }).its('status').should('eq', 422);
    cy.apiAs('admin', 'POST', '/branches/1/inventory/5/restock', { quantity: 1.5 }).its('status').should('eq', 422);
    stockOf(1).should('deep.eq', [46, 10]);
  });

  it('ST-UC2.30-06 (TC-UC2.30-05) boundary: stock equal to the minimum is low, one more is not', () => {
    setStock(3, 3);
    openStock();
    cells(BOTTLE, 3, 3, 'Low stock');
    cy.get('[name="belowMinimum"]').check();
    cy.contains('button', 'Refresh').click();
    row('Whey Protein Dymatize ISO 100 · 5lbs').should('not.exist'); // 7 of minimum 3
    row('Thảm Yoga FITLife').should('contain', 'Out of stock');
    row(BOTTLE).should('contain', 'Low stock');
    setStock(4, 3);
    cy.contains('button', 'Refresh').click();
    row(BOTTLE).should('not.exist');
    row('Thảm Yoga FITLife').should('be.visible');
    setStock(46, 10);
  });

  it('ST-UC2.30-07 (TC-UC2.30-10, TC-UC2.30-11) a stopped variant cannot be sold; the old invoice keeps its line and price', () => {
    openProducts();
    card('Bình nước FITLife').contains('button', 'Edit variant').click();
    form().find('[name="isOnSale"]').uncheck();
    fill({ price: 160000 });
    save();
    card('Bình nước FITLife').should('contain', money(160000));
    cy.visit('/pages/public/home.html');
    cy.get('#products-row .lp-prod').should('have.length.at.least', 2);
    cy.get('#products-row').should('not.contain', 'Bình nước FITLife');
    cy.apiAs('receptionist', 'POST', '/invoices/preview', { discountAmount: 0, lines: [{ type: 'PRODUCT', variantId: 5, quantity: 1 }] })
      .its('body.error.code').should('eq', 'ITEM_NOT_FOR_SALE');
    cy.apiAs('admin', 'GET', '/invoices/5').its('body.data.productLines.0').should('include', { productName: 'Bình nước FITLife', quantity: 2, unitPrice: 150000 });
    cy.apiAs('admin', 'PATCH', '/product-variants/5', { price: 150000, isOnSale: true }).its('status').should('eq', 200);
  });

  it('ST-UC2.30-08 (TC-UC2.30-03, TC-UC2.30-14, TC-UC2.30-15) a Receptionist only reads; a manager cannot change another branch', () => {
    setStock(46, 10);
    cy.apiAs('receptionist', 'POST', '/branches/1/inventory/5/restock', { quantity: 1 }).its('status').should('eq', 403);
    cy.apiAs('receptionist', 'PUT', '/branches/1/inventory/5', { quantityOnHand: 1, minimumQuantity: 1 }).its('status').should('eq', 403);
    cy.apiAs('receptionist', 'GET', '/branches/2/inventory').its('body.error.code').should('eq', 'BRANCH_SCOPE_VIOLATION');
    cy.apiAs('branchManager', 'POST', '/branches/2/inventory/5/restock', { quantity: 1 }).its('body.error.code').should('eq', 'BRANCH_SCOPE_VIOLATION');
    cy.apiAs('branchManager', 'POST', '/products', {}).its('status').should('eq', 403);
    openStock('receptionist');
    cells(BOTTLE, 46, 10, 'In stock');
    cy.contains('#retail button', /Restock|Correct counted stock/).should('not.exist');
  });
});
