// UC 2.46 Manage group class categories & classes. Source test cases: docs/test/FITLife_S4-06D_Test_Cases.xlsx.
// Seed: Yoga (Hatha Yoga buổi sáng, Vinyasa Flow buổi tối), Zumba (Zumba sôi động), Boxing (no class).
describe('UC 2.46 Manage group class categories & classes', () => {
  before(() => {
    cy.resetData();
    cy.apiAs('admin', 'GET', '/branches');
  });

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept({ method: /POST|PATCH/, url: '**/api/v1/group-class*' }).as('save');
    cy.intercept({ method: 'PATCH', url: '**/api/v1/group-class*/*' }).as('save');
  });

  // Each test removes its own records, also after a failure.
  afterEach(() => {
    cy.task('sql', `DELETE FROM dbo.GROUP_CLASS WHERE ClassName LIKE 'Cypress%'; DELETE FROM dbo.GROUP_CLASS_CATEGORY WHERE CategoryName LIKE 'Cypress%'`);
  });

  function open() {
    cy.loginAs('admin');
    cy.visit('/pages/management/group-classes.html');
    cy.get('#categories tbody tr').should('have.length.at.least', 3);
    cy.get('#classes').should('contain', 'Zumba sôi động');
  }
  const category = (name) => cy.contains('#categories tbody tr', name);
  const groupClass = (name) => cy.contains('#classes tbody tr', name);
  function fill(values) {
    for (const [name, value] of Object.entries(values)) {
      if (name === 'groupClassCategoryId') cy.get('dialog.modal select').select(value);
      else cy.get(`dialog.modal [name="${name}"]`).clear().type(value);
    }
    cy.get('dialog.modal').contains('button', 'Save').click();
  }
  const addCategory = (categoryName) => {
    cy.get('#new-category').click();
    fill({ categoryName });
  };
  const addClass = (className, groupClassCategoryId) => {
    cy.get('#new-class').click();
    fill({ className, groupClassCategoryId });
  };
  const remove = (row) => {
    row.contains('button', 'Delete').click();
    cy.get('dialog.modal .modal__footer button').last().click();
  };

  it('ST-UC2.46-01 (TC-UC2.46-01) the categories are listed with their classes and number of sessions', () => {
    open();
    category('Yoga').should('contain', 'Hatha Yoga buổi sáng').and('contain', 'Vinyasa Flow buổi tối').find('td').eq(2).should('have.text', '3');
    category('Zumba').should('contain', 'Zumba sôi động').find('td').eq(2).should('have.text', '2');
    category('Boxing').find('td').eq(1).should('have.text', '—');
    cy.get('#classes tbody tr').should('have.length', 3);
  });

  it('ST-UC2.46-02 (TC-UC2.46-02) a category is created and renamed and keeps its ID', () => {
    open();
    addCategory('Cypress Pilates');
    cy.get('.toast').should('contain', 'Category saved.');
    cy.wait('@save').its('response.body.data.groupClassCategoryId').then((id) => {
      category('Cypress Pilates').contains('button', 'Rename').click();
      fill({ categoryName: 'Cypress Pilates Mat' });
      category('Cypress Pilates Mat').should('be.visible');
      cy.reload();
      category('Cypress Pilates Mat').should('be.visible');
      cy.get('#categories tbody tr').should('have.length', 4);
      cy.apiAs('admin', 'GET', '/group-class-categories').then(({ body }) => {
        expect(body.data.find((c) => c.groupClassCategoryId === id).categoryName).to.eq('Cypress Pilates Mat');
      });
    });
  });

  it('ST-UC2.46-03 (TC-UC2.46-03) a class is created, renamed and moved, and can be chosen for a session', () => {
    open();
    addClass('Cypress Reformer', 'Boxing');
    groupClass('Cypress Reformer').should('contain', 'Boxing');
    groupClass('Cypress Reformer').contains('button', 'Edit').click();
    fill({ className: 'Cypress Reformer 1', groupClassCategoryId: 'Zumba' });
    groupClass('Cypress Reformer 1').should('contain', 'Zumba').find('td').eq(2).should('have.text', '0');
    category('Boxing').find('td').eq(1).should('have.text', '—');
    cy.get('#new-session').click();
    cy.get('dialog.modal [name="groupClassId"]').should('contain', 'Cypress Reformer 1 · Zumba');
  });

  it('ST-UC2.46-04 (TC-UC2.46-04) a used category or class name is refused', () => {
    open();
    addCategory('Yoga');
    cy.wait('@save').its('response.body.error.code').should('eq', 'DUPLICATE_VALUE');
    cy.get('.toast--error').should('contain', 'already used');
    category('Boxing').contains('button', 'Rename').click();
    fill({ categoryName: 'Zumba' });
    cy.wait('@save').its('response.statusCode').should('eq', 409);
    addClass('Zumba sôi động', 'Boxing');
    cy.wait('@save').its('response.statusCode').should('eq', 409);
    cy.get('#classes tbody tr').should('have.length', 3);
    cy.get('#categories tbody tr').should('have.length', 3);
    category('Boxing').should('be.visible');
  });

  it('ST-UC2.46-05 (TC-UC2.46-05) boundary: a category name of 50 characters is saved, an empty one or 51 is refused', () => {
    const name50 = `Cypress ${'x'.repeat(42)}`;
    open();
    cy.get('#new-category').click();
    cy.get('dialog.modal').contains('button', 'Save').click();
    cy.get('dialog.modal [name="categoryName"]').should('match', ':invalid');
    fill({ categoryName: `${name50}y` }); // the field takes 50 characters
    cy.wait('@save').its('request.body.categoryName').should('eq', name50);
    category(name50).should('be.visible');
    for (const categoryName of ['', '   ', `${name50}y`]) cy.apiAs('admin', 'POST', '/group-class-categories', { categoryName }).its('status').should('eq', 422);
    cy.apiAs('admin', 'POST', '/group-classes', { className: 'Cypress X', groupClassCategoryId: 9999 }).its('status').should('be.oneOf', [404, 422]);
    cy.apiAs('admin', 'POST', '/group-classes', { className: '', groupClassCategoryId: 1 }).its('status').should('eq', 422);
  });

  it('ST-UC2.46-06 (TC-UC2.46-06) a category with classes stays, a category without classes is deleted', () => {
    open();
    category('Yoga').contains('button', 'Delete').click();
    cy.get('.toast--error').should('contain', 'The category has classes and cannot be deleted.');
    cy.apiAs('admin', 'DELETE', '/group-class-categories/1').then(({ status, body }) => expect([status, body.error.code]).to.deep.eq([409, 'IN_USE']));
    addCategory('Cypress Pilates');
    remove(category('Cypress Pilates'));
    cy.get('#categories').should('not.contain', 'Cypress Pilates').and('contain', 'Yoga');
  });

  it('ST-UC2.46-07 (TC-UC2.46-07) a class with sessions stays, a class without sessions is deleted', () => {
    open();
    groupClass('Vinyasa Flow buổi tối').contains('button', 'Delete').click();
    cy.get('.toast--error').should('contain', 'The class has sessions and cannot be deleted.');
    cy.apiAs('admin', 'DELETE', '/group-classes/2').then(({ status, body }) => expect([status, body.error.code]).to.deep.eq([409, 'IN_USE']));
    addClass('Cypress Reformer', 'Boxing');
    remove(groupClass('Cypress Reformer'));
    cy.get('#classes').should('not.contain', 'Cypress Reformer').and('contain', 'Vinyasa Flow buổi tối');
  });

  it('ST-UC2.46-08 (TC-UC2.46-08) only the Admin changes categories and classes', () => {
    for (const role of ['branchManager', 'receptionist', 'instructor', 'member']) {
      cy.apiAs(role, 'POST', '/group-class-categories', { categoryName: 'Cypress X' }).its('status').should('eq', 403);
      cy.apiAs(role, 'PATCH', '/group-classes/1', { className: 'Cypress X' }).its('status').should('eq', 403);
      cy.apiAs(role, 'DELETE', '/group-class-categories/3').its('status').should('eq', 403);
    }
    cy.loginAs('branchManager');
    cy.visit('/pages/management/group-classes.html');
    cy.get('#sessions').should('contain', 'Vinyasa Flow buổi tối');
    cy.get('#catalogue-card').should('not.be.visible');
  });
});
