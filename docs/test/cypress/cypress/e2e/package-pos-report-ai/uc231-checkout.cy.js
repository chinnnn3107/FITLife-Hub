// UC 2.31 Process counter checkout & issue invoice. Source test cases: docs/test/FITLife_S4-06C_Test_Cases.xlsx.
// Seed: member 1 Hưng is Gold (5%) with 138 points; "Bình nước FITLife" (variant 5) costs 150.000 VND, 46 in stock at branch 1.
import { money, day, dmy } from '../../support/values';

const BOTTLE = 'Bình nước FITLife';
const PT = 'PT 1 kèm 1 (10 buổi)';

describe('UC 2.31 Process counter checkout & issue invoice', () => {
  before(() => cy.resetData());

  const stock = () =>
    cy.apiAs('receptionist', 'GET', '/branches/1/inventory?pageSize=100').then((res) => res.body.data.find((row) => row.variantId === 5).quantityOnHand);
  const points = (memberId) => cy.apiAs('receptionist', 'GET', `/members/${memberId}/loyalty`).then((res) => res.body.data.loyaltyPoints);
  const invoiceCount = () => cy.apiAs('receptionist', 'GET', '/branches/1/daily-revenue').then((res) => res.body.data.invoiceCount);

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('POST', '**/api/v1/invoices/preview').as('preview');
    cy.intercept('POST', '**/api/v1/invoices').as('issue');
  });

  function open(customer) {
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/checkout.html');
    cy.get('.pos-card').should('have.length.at.least', 5);
    if (customer) cy.get('[name="mode"]').select(customer);
  }
  function findMember(code, name) {
    cy.get('[name="lookup"]').type(`${code}{enter}`);
    cy.get('.pos-receipt [role="status"]').should('contain', name);
  }
  function addPackage(name) {
    cy.contains('.pos-tabs button', 'Sell packages').click();
    cy.contains('.pos-card', name).contains('button', 'Add to invoice').click();
  }
  function addProduct(name, quantity = 1) {
    cy.contains('.pos-tabs button', 'Sell products').click();
    cy.contains('.pos-card', name).find('[name="qty"]').clear().type(quantity);
    cy.contains('.pos-card', name).contains('button', 'Add to invoice').click();
  }
  const total = (amount) => cy.get('.pos-total strong').should('have.text', money(amount));
  const issueButton = () => cy.contains('button', 'Confirm & issue invoice');
  function pay() {
    cy.get('[name="paid"]').check();
    issueButton().click();
    return cy.wait('@issue');
  }
  const receipt = (label, value) => cy.get('.retail-totals').contains('dt', label).next('dd').should('have.text', value);

  it('ST-UC2.31-01 (TC-UC2.31-01) a Gold member buys two bottles: discounts, stock and points are right', () => {
    stock().then((before) => {
      points(1).then((earned) => {
        open();
        findMember('FL-00001', 'Hoàng Gia Hưng');
        addProduct(BOTTLE, 2);
        cy.get('[name="discountAmount"]').type('10000');
        total(275000);
        cy.contains('dt', 'Tier discount (5%)').next('dd').should('contain', money(15000));
        stock().should('eq', before); // the draft changes nothing

        pay().its('response.statusCode').should('eq', 201);
        receipt('Subtotal', money(300000));
        receipt('Additional discount', money(10000));
        receipt('Total payment', money(275000));
        receipt('Points earned', '2');
        cy.contains('p', 'Tier after checkout: Gold').should('be.visible');
        cy.contains('.pos-tabs button', 'Sell products').click();
        cy.contains('.pos-card', BOTTLE).should('contain', `${before - 2} left`);
        points(1).should('eq', earned + 2);
      });
    });
  });

  it('ST-UC2.31-02 (TC-UC2.31-02) a PT package is paid by card without a trainer and starts today', () => {
    open();
    findMember('0912345678', 'Ngô Thanh Hương');
    addPackage(PT);
    cy.get('[name="paymentMethod"]').select('CARD');
    total(4000000);
    pay().then(({ request, response }) => {
      expect(response.statusCode).to.eq(201);
      expect(request.body.paymentMethod).to.eq('CARD');
      const { invoiceId } = response.body.data.invoice;
      cy.contains('.retail-section', 'Invoice details').should('contain', PT);
      cy.loginAs('memberHuong');
      cy.visit('/pages/member/membership.html');
      cy.contains('.subscription', `#${invoiceId}`)
        .should('contain', PT)
        .and('contain', 'Valid')
        .and('contain', '10 / 10')
        .and('contain', `${dmy(day())} – ${dmy(day(179))}`);
    });
  });

  it('ST-UC2.31-03 (TC-UC2.31-03) more than the stock is refused in the draft and again at the payment', () => {
    cy.apiAs('branchManager', 'GET', '/branches/1/inventory');
    stock().then((before) => {
      invoiceCount().then((count) => {
        open('walkIn');
        addProduct(BOTTLE, before + 1);
        cy.get('.pos-status').should('contain', 'Insufficient stock at the branch.');
        cy.get('[name="paid"]').check();
        issueButton().should('be.disabled');

        cy.contains('button', 'Remove').click();
        addProduct(BOTTLE, 2);
        total(300000);
        // Another employee corrects the stock to 1 after the draft was shown.
        cy.apiAs('branchManager', 'PUT', '/branches/1/inventory/5', { quantityOnHand: 1, minimumQuantity: 10 }).its('status').should('eq', 200);
        pay().its('response.body.error.code').should('eq', 'INSUFFICIENT_STOCK');
        cy.get('.pos-status').should('contain', 'Insufficient stock at the branch.');
        cy.get('.retail-totals').should('not.exist');
        stock().should('eq', 1);
        invoiceCount().should('eq', count);
        cy.apiAs('branchManager', 'PUT', '/branches/1/inventory/5', { quantityOnHand: before, minimumQuantity: 10 });
      });
    });
  });

  it('ST-UC2.31-04 (TC-UC2.31-04) a price changed after the draft shows the new total before the invoice', () => {
    const price = (amount) => cy.apiAs('admin', 'PATCH', '/product-variants/5', { price: amount }).its('status').should('eq', 200);
    price(150000);
    open('walkIn');
    addProduct(BOTTLE);
    total(150000);
    price(160000);
    pay().its('response.body.error.code').should('eq', 'PRICE_CHANGED');
    cy.get('.retail-totals').should('not.exist');
    total(160000);
    cy.contains('tr', BOTTLE).should('contain', money(160000));
    pay().its('response.statusCode').should('eq', 201);
    receipt('Total payment', money(160000));
    price(150000);
  });

  it('ST-UC2.31-05 (TC-UC2.31-05) a walk-in customer buys a product without discount, points or packages', () => {
    stock().then((before) => {
      open('walkIn');
      cy.get('[name="discountAmount"]').should('be.disabled');
      cy.contains('.pos-tabs button', 'Sell packages').should('be.disabled');
      addProduct(BOTTLE);
      total(150000);
      pay().its('response.statusCode').should('eq', 201);
      receipt('Tier discount (%)', '0%');
      receipt('Points earned', '0');
      cy.contains('Tier after checkout').should('not.exist');
      stock().should('eq', before - 1);
    });
  });

  it('ST-UC2.31-06 (TC-UC2.31-06) without a confirmed payment no invoice is issued', () => {
    stock().then((before) => {
      invoiceCount().then((count) => {
        open();
        findMember('FL-00001', 'Hoàng Gia Hưng');
        addPackage(PT);
        addProduct(BOTTLE);
        total(3942500);
        issueButton().should('be.disabled');
        cy.get('[name="paid"]').check();
        issueButton().should('be.enabled');
        cy.get('[name="paid"]').uncheck(); // the payment failed
        issueButton().should('be.disabled');
        cy.get('@issue.all').should('have.length', 0);
        stock().should('eq', before);
        invoiceCount().should('eq', count);
      });
    });
  });

  it('ST-UC2.31-07 (TC-UC2.31-07) a package needs a member before the total is calculated', () => {
    open();
    addPackage(PT);
    cy.get('.pos-status').should('contain', 'Choose a member or enter the new customer details.');
    cy.get('@preview.all').should('have.length', 0);
    issueButton().should('be.disabled');
    findMember('FL-00001', 'Hoàng Gia Hưng');
    total(3800000);
    cy.get('.pos-status').should('have.text', '');
  });

  it('ST-UC2.31-08 (TC-UC2.31-10) a new customer gets an account with the first package; a used phone number is refused', () => {
    open('newMember');
    const fields = { fullName: 'Trần Thị Cypress', phoneNumber: '0901234567', nationalId: '079300001231', email: 'cypress.uc231@example.com' };
    for (const [name, value] of Object.entries(fields)) cy.get(`[name="${name}"]`).type(value);
    cy.get('[name="dateOfBirth"]').type('2000-01-15');
    cy.get('[name="gender"]').select('FEMALE');
    addPackage('Vé Spa 1 lần');
    cy.wait('@preview').its('response.statusCode').should('eq', 409);
    cy.get('[name="phoneNumber"]').should('have.attr', 'aria-invalid', 'true');

    cy.get('[name="phoneNumber"]').clear().type('0977000231');
    total(350000);
    pay().its('response.statusCode').should('eq', 201);
    cy.contains('p', 'Account created.').should('be.visible');
    cy.visit('/pages/staff/members.html');
    cy.get('[name="memberQuery"]').type('0977000231{enter}');
    cy.get('.desk-profile').should('contain', 'Trần Thị Cypress').and('contain', '3 points');
  });

  it('ST-UC2.31-09 (TC-UC2.31-14, TC-UC2.31-15) boundary: the extra discount may reach the amount due, not pass it', () => {
    open();
    findMember('FL-00001', 'Hoàng Gia Hưng');
    addProduct(BOTTLE);
    total(142500);
    const discount = (value) => cy.get('[name="discountAmount"]').clear().type(value);
    discount('-1');
    cy.get('.pos-status').should('contain', 'Some fields are not valid.');
    issueButton().should('be.disabled');
    discount('142501');
    cy.get('.pos-status').should('contain', 'Discount exceeds the amount due.');
    cy.get('[name="paid"]').check();
    issueButton().should('be.disabled');
    discount('142500');
    cy.contains('dt', 'Manual discount').next('dd').should('contain', money(142500));
    total(0);
    cy.get('.pos-status').should('have.text', '');
  });

  it('ST-UC2.31-10 (TC-UC2.31-12) only a Receptionist can open the checkout or issue an invoice', () => {
    const sale = { discountAmount: 0, paymentMethod: 'CASH', expectedTotalAmount: 150000, lines: [{ type: 'PRODUCT', variantId: 5, quantity: 1 }] };
    for (const [role, home] of [['admin', '/pages/management/dashboard.html'], ['member', '/pages/member/home.html']]) {
      cy.apiAs(role, 'POST', '/invoices', sale).its('status').should('eq', 403);
      cy.loginAs(role);
      cy.visit('/pages/staff/checkout.html');
      cy.location('pathname').should('eq', home);
    }
  });

  it('ST-UC2.31-11 (TC-UC2.31-16) the same product added twice becomes one invoice line', () => {
    open('walkIn');
    addProduct(BOTTLE);
    addProduct(BOTTLE);
    total(300000);
    pay().its('response.body.data.productLines').should('have.length', 1);
    cy.contains('.retail-section', 'Invoice details').find('tbody tr').should('have.length', 1).and('contain', BOTTLE).find('td').eq(1).should('have.text', '2');
    receipt('Total payment', money(300000));
  });
});
