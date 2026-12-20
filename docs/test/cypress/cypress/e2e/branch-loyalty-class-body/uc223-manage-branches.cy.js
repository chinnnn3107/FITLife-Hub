// UC 2.23 Manage branches & amenities. Source test cases: docs/test/FITLife_S4-06D_Test_Cases.xlsx.
const NEW = { branchName: 'Cypress Branch', address: '1 Test Street', phoneNumber: '028 7777 0001', maxCapacity: '80', openTime: '07:00', closeTime: '21:00' };

describe('UC 2.23 Manage branches & amenities', () => {
  before(() => {
    cy.resetData();
    cy.apiAs('admin', 'GET', '/branches');
  });

  // The application never deletes a branch (BRA-01), so the test records go through the database.
  after(() => {
    cy.task('sql', `DELETE ba FROM dbo.BRANCH_AMENITY ba JOIN dbo.BRANCH b ON b.BranchID = ba.BranchID WHERE b.BranchName LIKE 'Cypress%';
      DELETE ba FROM dbo.BRANCH_AMENITY ba JOIN dbo.AMENITY a ON a.AmenityID = ba.AmenityID WHERE a.AmenityName LIKE 'Cypress%';
      DELETE FROM dbo.BRANCH WHERE BranchName LIKE 'Cypress%'; DELETE FROM dbo.AMENITY WHERE AmenityName LIKE 'Cypress%'`);
  });

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('POST', '**/api/v1/branches').as('create');
    cy.intercept('PATCH', '**/api/v1/branches/*').as('update');
  });

  function open(role = 'admin') {
    cy.loginAs(role);
    cy.visit('/pages/management/branches.html');
    cy.contains('#branches tbody tr', 'FITLife Phú Nhuận').should('be.visible');
  }
  const row = (name) => cy.contains('#branches tbody tr', name);
  const dialog = () => cy.get('dialog.modal');
  function fill(values) {
    for (const [name, value] of Object.entries(values)) {
      dialog().find(`[name="${name}"]`).clear();
      if (value) dialog().find(`[name="${name}"]`).type(value);
    }
  }
  const save = () => dialog().contains('button', 'Save').click();
  const fieldError = (name) => dialog().find(`[name="${name}"]`).closest('.field').find('.field__error').should('be.visible');
  const edit = (name) => row(name).contains('button', 'Edit').click();

  it('ST-UC2.23-01 (TC-UC2.23-01) the list shows the data and the manager of each branch', () => {
    open();
    row('FITLife Thảo Điền').should('contain', '028 3822 1001').and('contain', '06:00 – 22:00').and('contain', '300').and('contain', 'Trần Quốc Bảo');
    row('FITLife Phú Nhuận').should('contain', '250').and('contain', 'Nguyễn Minh Anh').and('contain', 'Hồ bơi');
  });

  it('ST-UC2.23-02 (TC-UC2.23-02) a new branch with amenities appears in the list and on the public page', () => {
    open();
    cy.get('#new-branch').click();
    fill(NEW);
    dialog().contains('label', 'Phòng gym').find('input').check();
    dialog().contains('label', 'Phòng Yoga').find('input').check();
    save();
    cy.get('.toast').should('contain', 'Branch saved.');
    row(NEW.branchName).should('contain', '07:00 – 21:00').and('contain', '80').and('contain', 'None yet').and('contain', 'Phòng gym, Phòng Yoga');
    cy.visit('/pages/public/home.html');
    cy.contains('#branch-list > details', NEW.branchName).should('contain', NEW.address).and('contain', NEW.phoneNumber);
  });

  it('ST-UC2.23-03 (TC-UC2.23-03) a used name, address or phone number is refused and the field is marked', () => {
    open();
    cy.get('#new-branch').click();
    const unique = { ...NEW, branchName: 'Cypress Branch 2', address: '2 Test Street', phoneNumber: '028 7777 0002' };
    for (const [name, value] of [['branchName', 'FITLife Thảo Điền'], ['phoneNumber', '028 3822 1001'], ['address', '45 Phan Xích Long, Phường 2, Quận Phú Nhuận, TP. Hồ Chí Minh']]) {
      fill({ ...unique, [name]: value });
      save();
      cy.wait('@create').then(({ response }) => {
        expect(response.statusCode).to.eq(409);
        expect(response.body.error.details.map((d) => d.field)).to.deep.eq([name]);
      });
      cy.get('.toast--error').last().should('contain', 'already used');
      dialog().find('[aria-invalid="true"]').should('have.length', 1).and('have.attr', 'name', name);
    }
    fill(unique);
    save();
    row('Cypress Branch 2').should('be.visible');
  });

  it('ST-UC2.23-04 (TC-UC2.23-04, TC-UC2.23-06) the opening time must be before the closing time and the phone number valid', () => {
    open();
    edit('FITLife Phú Nhuận');
    for (const closeTime of ['06:00', '05:59']) {
      fill({ closeTime });
      save();
      cy.wait('@update').its('response.statusCode').should('eq', 422);
      fieldError('closeTime').should('contain', 'Opening time must be before closing time');
    }
    fill({ closeTime: '22:00', phoneNumber: 'abc' });
    save();
    cy.wait('@update').its('response.statusCode').should('eq', 422);
    fieldError('phoneNumber');
    fill({ phoneNumber: '028 3896 2002', branchName: '' });
    save();
    dialog().find('[name="branchName"]').should('match', ':invalid');
    cy.reload();
    row('FITLife Phú Nhuận').should('contain', '06:00 – 22:00').and('contain', '028 3896 2002');
  });

  it('ST-UC2.23-05 (TC-UC2.23-05) boundary: capacity 0 is refused, 1 is saved', () => {
    cy.apiAs('admin', 'PATCH', '/branches/2', { maxCapacity: 0 }).its('status').should('eq', 422);
    open();
    edit('FITLife Phú Nhuận');
    for (const maxCapacity of ['0', '-5', '']) {
      fill({ maxCapacity });
      save();
      dialog().find('[name="maxCapacity"]').should('match', ':invalid');
    }
    cy.get('@update.all').should('have.length', 0);
    cy.reload();
    cy.apiAs('admin', 'POST', '/branches', { ...NEW, branchName: 'Cypress Small', address: '3 Test Street', phoneNumber: '028 7777 0003', maxCapacity: 1, amenityIds: [] }).its('status').should('eq', 201);
    cy.reload();
    row('Cypress Small').find('td').eq(3).should('have.text', '1');
  });

  it('ST-UC2.23-06 (TC-UC2.23-07, TC-UC2.23-08) the Admin edits a branch and its amenities; the other branch keeps its own', () => {
    open();
    edit('FITLife Phú Nhuận');
    fill({ maxCapacity: '200' });
    dialog().contains('label', 'Phòng xông hơi').find('input').uncheck();
    dialog().contains('label', 'Sàn Boxing').find('input').check();
    save();
    row('FITLife Phú Nhuận').should('contain', '200').and('contain', 'Sàn Boxing').and('not.contain', 'Phòng xông hơi').and('contain', '45 Phan Xích Long');
    row('FITLife Thảo Điền').should('contain', 'Phòng xông hơi');
    cy.request('/api/v1/branches/2').its('body.data.amenities').should((list) => {
      expect(list.map((a) => a.amenityName)).to.have.members(['Phòng gym', 'Hồ bơi', 'Sàn Boxing']);
    });
    cy.apiAs('admin', 'PATCH', '/branches/2', { maxCapacity: 250, amenityIds: [1, 3, 4] }).its('status').should('eq', 200);
  });

  it('ST-UC2.23-07 (TC-UC2.23-09) a new amenity belongs to no branch; a used amenity name is refused', () => {
    open();
    const add = (name) => {
      cy.get('#new-amenity').click();
      fill({ amenityName: name });
      save();
    };
    add('Cypress Steam Room');
    cy.contains('#amenities tbody tr', 'Cypress Steam Room').find('td').eq(2).should('have.text', '0');
    add('Phòng Yoga');
    cy.get('.toast--error').should('contain', 'already used');
    cy.get('#amenities tbody tr').should('have.length', 6);
    cy.visit('/pages/public/home.html');
    cy.get('#branch-list > details').should('have.length.at.least', 2);
    cy.get('#branch-list').should('not.contain', 'Cypress Steam Room');
  });

  it('ST-UC2.23-08 (TC-UC2.23-10) only the Admin changes branches, and nobody deletes one', () => {
    for (const role of ['branchManager', 'receptionist', 'member', 'pt']) {
      cy.apiAs(role, 'PATCH', '/branches/1', { maxCapacity: 1 }).its('status').should('eq', 403);
      cy.apiAs(role, 'POST', '/amenities', { amenityName: 'Cypress X' }).its('status').should('eq', 403);
    }
    cy.apiAs('admin', 'DELETE', '/branches/1').its('status').should('eq', 404);
    open('branchManager');
    row('FITLife Thảo Điền').should('contain', '300');
    cy.get('#new-branch, #new-amenity').should('not.be.visible');
    cy.get('#branches button, #amenities button').should('not.exist');
    open('admin');
    cy.contains('#branches button', 'Delete').should('not.exist');
  });
});
