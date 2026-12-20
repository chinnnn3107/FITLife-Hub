// UC 2.50 Record body measurement. Source test cases: docs/test/FITLife_S4-06D_Test_Cases.xlsx.
// A member has one measurement a day and it is never deleted, so each test uses another member:
// Hương (01), Huy (02), Hân (03 and 04), Vy (05), Hưng (06). Test 03 saves nothing.
import { day, dmy } from '../../support/values';

describe('UC 2.50 Record body measurement', () => {
  before(() => {
    cy.resetData();
    cy.apiAs('receptionist', 'GET', '/branches');
  });

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('POST', '**/body-measurements').as('record');
    cy.intercept('PATCH', '**/body-measurements/*').as('correct');
  });

  function open(query, name) {
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/body-measurements.html');
    cy.get('#query').type(`${query}{enter}`);
    cy.contains('#results tbody tr', name).contains('button', 'Select').click();
    cy.get('#member-line').should('contain', name);
    cy.get('#history').should('not.contain', 'Loading');
  }
  function fill(form, values) {
    for (const [name, value] of Object.entries(values)) {
      cy.get(`${form} [name="${name}"]`).clear();
      if (value !== '') cy.get(`${form} [name="${name}"]`).type(value);
    }
  }
  function save(values) {
    fill('#record', values);
    cy.get('#record-save').click();
  }
  // date, weight, height, waist, fat, muscle, BMI of the history row of this day
  const historyIs = (date, expected) => cy.contains('#history tbody tr', dmy(date)).should((tr) => {
    expect([...tr[0].cells].slice(1, 7).map((c) => c.textContent)).to.deep.eq(expected);
  });
  const post = (memberId, body, role = 'receptionist') => cy.apiAs(role, 'POST', `/members/${memberId}/body-measurements`, body);

  it('ST-UC2.50-01 (TC-UC2.50-01) a full measurement is saved and the BMI is shown to the Receptionist and to the member', () => {
    open('0912345678', 'Ngô Thanh Hương');
    cy.get('#history').should('contain', 'This member has no measurements yet.');
    save({ weight: 60, height: 165, waistSize: 70, bodyFatPercent: 24.5, muscleMass: 25 });
    cy.get('.toast').should('contain', "Today's measurement saved. BMI: 22.");
    historyIs(day(), ['60', '165', '70', '24,5', '25', '22']);
    cy.loginAs('memberHuong');
    cy.visit('/pages/member/progress.html');
    historyIs(day(), ['60', '165', '70', '24,5', '25', '22']);
  });

  it('ST-UC2.50-02 (TC-UC2.50-02) weight and height are enough, the other values stay empty', () => {
    open('Lý Gia Huy', 'Lý Gia Huy');
    save({ weight: 55, height: 160 });
    cy.get('.toast').should('contain', 'BMI: 21,5');
    historyIs(day(), ['55', '160', '—', '—', '—', '21,5']);
  });

  it('ST-UC2.50-03 (TC-UC2.50-04, TC-UC2.50-05, TC-UC2.50-06) invalid values are refused and the field is marked', () => {
    open('Phan Ngọc Hân', 'Phan Ngọc Hân');
    for (const [name, value] of [['weight', 0], ['weight', ''], ['height', -1], ['waistSize', 0], ['muscleMass', 0], ['muscleMass', 70], ['muscleMass', 75], ['bodyFatPercent', -0.1], ['bodyFatPercent', 100.1]]) {
      save({ weight: 70, height: 175, waistSize: '', bodyFatPercent: '', muscleMass: '', [name]: value });
      cy.wait('@record').its('response.statusCode').should('eq', 422);
      cy.get(`#record [name="${name}"]`).should('have.attr', 'aria-invalid', 'true').closest('.field').find('.field__error').should('be.visible');
    }
    for (const invalid of [{ weight: 0 }, { height: -1 }, { waistSize: 0 }, { bodyFatPercent: 100.1 }, { weight: undefined }]) {
      post(5, { weight: 70, height: 175, ...invalid }).its('status').should('eq', 422);
    }
    cy.get('#history').should('contain', 'This member has no measurements yet.');
  });

  it('ST-UC2.50-04 (TC-UC2.50-05, TC-UC2.50-06) boundary: body fat 0% and 100% and muscle just below the weight are saved', () => {
    open('Phan Ngọc Hân', 'Phan Ngọc Hân');
    save({ weight: 70, height: 175, bodyFatPercent: 0, muscleMass: 69.99 });
    historyIs(day(), ['70', '175', '—', '0', '69,99', '22,9']);
    cy.apiAs('receptionist', 'PATCH', `/members/5/body-measurements/${day()}`, { bodyFatPercent: 100 }).its('status').should('eq', 200);
    open('Phan Ngọc Hân', 'Phan Ngọc Hân');
    historyIs(day(), ['70', '175', '—', '100', '69,99', '22,9']);
  });

  it('ST-UC2.50-05 (TC-UC2.50-07) a second measurement of the day is refused and the first one is shown', () => {
    post(4, { weight: 56, height: 162 }).its('status').should('eq', 201);
    open('Bùi Khánh Vy', 'Bùi Khánh Vy');
    save({ weight: 61, height: 162 });
    cy.wait('@record').its('response.body.error.code').should('eq', 'ALREADY_MEASURED_TODAY');
    cy.get('.toast--error').should('be.visible');
    historyIs(day(), ['56', '162', '—', '—', '—', '21,3']);
    cy.get('#history tbody tr').should('have.length', 2);
  });

  it('ST-UC2.50-06 (TC-UC2.50-03, TC-UC2.50-07) the Receptionist corrects a measurement on the screen and the BMI follows', () => {
    open('Hoàng Gia Hưng', 'Hoàng Gia Hưng');
    historyIs(day(-125), ['78', '175', '87,5', '20,1', '36,4', '25,5']);
    cy.contains('#history tbody tr', dmy(day(-125))).contains('button', 'Edit').click();
    fill('dialog.modal', { weight: 79.5 });
    cy.get('dialog.modal').contains('button', 'Confirm').click();
    cy.wait('@correct').its('request.body').should('deep.eq', { weight: 79.5 });
    cy.get('.toast').should('contain', 'Measurement corrected.');
    historyIs(day(-125), ['79,5', '175', '87,5', '20,1', '36,4', '26']);
  });

  it('ST-UC2.50-07 (TC-UC2.50-07) a correction cannot move a measurement to another day or member', () => {
    for (const extra of [{ measureDate: day() }, { memberId: 2 }]) {
      cy.apiAs('receptionist', 'PATCH', `/members/1/body-measurements/${day(-200)}`, { weight: 80, ...extra }).its('status').should('eq', 422);
    }
    cy.apiAs('receptionist', 'PATCH', `/members/1/body-measurements/${day(-199)}`, { weight: 80 }).its('status').should('eq', 404);
    open('Hoàng Gia Hưng', 'Hoàng Gia Hưng');
    historyIs(day(-200), ['82,5', '175', '92', '24,5', '35,2', '26,9']);
  });

  it('ST-UC2.50-08 (TC-UC2.50-08) a member who does not exist cannot be measured', () => {
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/body-measurements.html');
    cy.get('#query').type('0900000000{enter}');
    cy.get('#results').should('contain', 'No member found.');
    cy.get('#record-card').should('not.be.visible');
    post(9999, { weight: 70, height: 175 }).its('status').should('eq', 404);
  });

  it('ST-UC2.50-09 (TC-UC2.50-09) only a Receptionist records, and nobody deletes a measurement', () => {
    for (const role of ['member', 'pt', 'branchManager', 'admin']) post(1, { weight: 70, height: 175 }, role).its('status').should('eq', 403);
    for (const role of ['receptionist', 'admin']) cy.apiAs(role, 'DELETE', `/members/1/body-measurements/${day(-200)}`).its('status').should('eq', 404);
    cy.loginAs('pt');
    cy.visit('/pages/staff/home.html');
    cy.get('a[href*="pages/staff/"]').should('exist');
    cy.get('a[href*="body-measurements.html"]').should('not.exist');
    cy.visit('/pages/staff/body-measurements.html'); // also not by its address
    cy.location('pathname').should('eq', '/pages/staff/home.html');
    open('Hoàng Gia Hưng', 'Hoàng Gia Hưng');
    cy.contains('#history tbody tr', dmy(day(-200))).contains('button', 'Delete').should('not.exist');
  });
});
