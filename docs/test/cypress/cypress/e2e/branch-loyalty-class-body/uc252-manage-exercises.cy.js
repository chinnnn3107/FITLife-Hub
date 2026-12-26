// UC 2.52 Manage exercise library. Source test cases: docs/test/FITLife_S4-06D_Test_Cases.xlsx.
// Seed: six exercises (Gym 3, Yoga 1, Cardio 1, Stretching 1; one of them Advanced).
describe('UC 2.52 Manage exercise library', () => {
  before(() => {
    cy.resetData();
    cy.apiAs('admin', 'GET', '/branches');
  });

  beforeEach(() => {
    cy.setLanguage('en');
    cy.intercept('POST', '**/api/v1/exercises').as('create');
    cy.intercept('PATCH', '**/api/v1/exercises/*').as('update');
  });

  // Each test removes its own records, also after a failure.
  afterEach(() => cy.task('sql', "DELETE FROM dbo.EXERCISE WHERE ExerciseName LIKE 'Cypress%'"));

  function open() {
    cy.loginAs('admin');
    cy.visit('/pages/management/exercises.html');
    cy.get('#exercises tbody tr').should('have.length', 6);
  }
  const row = (name) => cy.contains('#exercises tbody tr', name);
  const rowIs = (name, expected) => row(name).should((tr) => {
    expect([...tr[0].cells].slice(0, 4).map((c) => c.textContent)).to.deep.eq([name, ...expected]);
  });
  function fill({ exerciseName, category, level, description }) {
    const input = (name, value) => {
      cy.get(`dialog.modal [name="${name}"]`).clear();
      if (value) cy.get(`dialog.modal [name="${name}"]`).type(value);
    };
    if (exerciseName !== undefined) input('exerciseName', exerciseName);
    if (category) cy.get('dialog.modal [name="category"]').select(category);
    if (level) cy.get('dialog.modal [name="level"]').select(level);
    if (description !== undefined) input('description', description);
    cy.get('dialog.modal').contains('button', 'Save').click();
  }
  function add(values) {
    cy.get('#add-btn').click();
    fill(values);
  }

  it('ST-UC2.52-01 (TC-UC2.52-01) the six exercises are listed and counted', () => {
    open();
    rowIs('Nhảy dây', ['Cardio', 'Beginner', 'Bật nhẹ bằng mũi chân, giữ nhịp đều.']);
    row('Squat với tạ đòn').should('contain', 'Gym').and('contain', 'Intermediate').and('contain', 'Đặt tạ trên lưng trên');
    cy.get('#kpi-total').should('have.text', '6');
    cy.get('#kpi-gym').should('have.text', '3');
    cy.get('#kpi-others').should('have.text', '1 · 1 · 1');
    cy.get('#kpi-advanced').should('have.text', '1');
  });

  it('ST-UC2.52-02 (TC-UC2.52-02) an exercise is added with or without a description and the member sees it', () => {
    open();
    add({ exerciseName: 'Cypress Pull Up', category: 'Gym', level: 'Intermediate', description: 'Hang from the bar' });
    cy.get('.toast').should('contain', 'Exercise saved.');
    rowIs('Cypress Pull Up', ['Gym', 'Intermediate', 'Hang from the bar']);
    add({ exerciseName: 'Cypress Plank', category: 'Stretching', level: 'Beginner' });
    rowIs('Cypress Plank', ['Stretching', 'Beginner', '—']);
    cy.get('#kpi-total').should('have.text', '8');
    cy.loginAs('member');
    cy.visit('/pages/member/exercises.html');
    cy.contains('#tiles .ex-tile', 'Cypress Pull Up').should('contain', 'Gym · Intermediate').and('contain', 'Hang from the bar');
  });

  it('ST-UC2.52-03 (TC-UC2.52-03) an exercise is changed, its description removed, and it keeps its ID', () => {
    open();
    add({ exerciseName: 'Cypress Plank', category: 'Stretching', level: 'Beginner', description: 'Hold the body straight' });
    cy.wait('@create').its('response.body.data.exerciseId').then((id) => {
      row('Cypress Plank').contains('button', 'Edit').click();
      fill({ exerciseName: 'Cypress Front Plank', level: 'Advanced', description: '' });
      cy.wait('@update').its('request.url').should('contain', `/exercises/${id}`);
      cy.reload();
      rowIs('Cypress Front Plank', ['Stretching', 'Advanced', '—']);
      cy.get('#exercises tbody tr').should('have.length', 7);
    });
  });

  it('ST-UC2.52-04 (TC-UC2.52-04) a removed exercise disappears for the Admin and for the member', () => {
    open();
    add({ exerciseName: 'Cypress Plank' });
    row('Cypress Plank').contains('button', 'Delete').click();
    cy.get('dialog.modal').should('contain', 'Remove "Cypress Plank" from the library?').contains('button', 'Cancel').click();
    row('Cypress Plank').contains('button', 'Delete').click();
    cy.get('dialog.modal').contains('button', 'Delete').click();
    cy.get('.toast').should('contain', 'Exercise deleted.');
    cy.get('#exercises').should('not.contain', 'Cypress Plank').find('tbody tr').should('have.length', 6);
    cy.loginAs('member');
    cy.visit('/pages/member/exercises.html');
    cy.get('#tiles .ex-tile').should('have.length', 6);
    cy.apiAs('admin', 'DELETE', '/exercises/9999').its('status').should('eq', 404);
  });

  it('ST-UC2.52-05 (TC-UC2.52-05) a used name is refused when adding and when renaming', () => {
    open();
    add({ exerciseName: 'Deadlift', category: 'Gym', level: 'Beginner' });
    cy.wait('@create').its('response.body.error.code').should('eq', 'DUPLICATE_VALUE');
    cy.get('.toast--error').should('contain', 'already used');
    row('Nhảy dây').contains('button', 'Edit').click();
    fill({ exerciseName: 'Deadlift' });
    cy.wait('@update').its('response.statusCode').should('eq', 409);
    cy.get('#exercises tbody tr').should('have.length', 6);
    rowIs('Nhảy dây', ['Cardio', 'Beginner', 'Bật nhẹ bằng mũi chân, giữ nhịp đều.']);
  });

  it('ST-UC2.52-06 (TC-UC2.52-06) boundary: a name of 100 characters is saved; an empty one, 101 and unknown values are refused', () => {
    const name100 = `Cypress ${'x'.repeat(92)}`;
    open();
    cy.get('#add-btn').click();
    cy.get('dialog.modal').contains('button', 'Save').click();
    cy.get('dialog.modal [name="exerciseName"]').should('match', ':invalid');
    cy.get('dialog.modal [name="category"] option').should((o) => expect([...o].map((x) => x.textContent)).to.deep.eq(['Gym', 'Yoga', 'Cardio', 'Stretching']));
    cy.get('dialog.modal [name="level"] option').should((o) => expect([...o].map((x) => x.textContent)).to.deep.eq(['Beginner', 'Intermediate', 'Advanced']));
    fill({ exerciseName: `${name100}y` }); // the field takes 100 characters
    cy.wait('@create').its('request.body.exerciseName').should('eq', name100);
    row(name100).should('be.visible');
    const valid = { exerciseName: 'Cypress Y', category: 'GYM', level: 'BEGINNER' };
    for (const invalid of [{ exerciseName: '' }, { exerciseName: `${name100}y` }, { category: 'SWIMMING' }, { level: 'EXPERT' }, { description: 'x'.repeat(1001) }]) {
      cy.apiAs('admin', 'POST', '/exercises', { ...valid, ...invalid }).its('status').should('eq', 422);
    }
  });

  it('ST-UC2.52-07 (TC-UC2.52-07) every category and level can be saved', () => {
    open();
    for (const [category, level] of [['Gym', 'Beginner'], ['Yoga', 'Intermediate'], ['Cardio', 'Advanced'], ['Stretching', 'Beginner']]) {
      add({ exerciseName: `Cypress ${category}`, category, level });
      rowIs(`Cypress ${category}`, [category, level, '—']);
    }
    cy.get('#kpi-others').should('have.text', '2 · 2 · 2');
  });

  it('ST-UC2.52-08 (TC-UC2.52-08) only the Admin changes the library', () => {
    for (const role of ['member', 'receptionist', 'branchManager', 'pt']) {
      cy.apiAs(role, 'POST', '/exercises', { exerciseName: 'Cypress X', category: 'GYM', level: 'BEGINNER' }).its('status').should('eq', 403);
      cy.apiAs(role, 'PATCH', '/exercises/1', { level: 'BEGINNER' }).its('status').should('eq', 403);
      cy.apiAs(role, 'DELETE', '/exercises/1').its('status').should('eq', 403);
    }
    cy.loginAs('branchManager');
    cy.visit('/pages/management/exercises.html');
    cy.location('pathname').should('eq', '/pages/management/dashboard.html');
    cy.get('a[href*="branches.html"]').should('exist');
    cy.get('a[href*="exercises.html"]').should('not.exist');
  });
});
