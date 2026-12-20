// UC 2.53 Browse exercise library. Source test cases: docs/test/FITLife_S4-06D_Test_Cases.xlsx.
describe('UC 2.53 Browse exercise library', () => {
  before(() => {
    cy.resetData();
    for (const role of ['admin', 'member']) cy.apiAs(role, 'GET', '/branches');
  });

  beforeEach(() => cy.setLanguage('en'));

  const SQUAT = 'Squat với tạ đòn';
  const BENCH = 'Đẩy ngực với tạ đòn';
  const DOG = 'Tư thế chó úp mặt';
  const ROPE = 'Nhảy dây';
  const HAMSTRING = 'Giãn cơ đùi sau';

  function open() {
    cy.loginAs('member');
    cy.visit('/pages/member/exercises.html');
    cy.get('#tiles .ex-tile').should('have.length.at.least', 6);
  }
  const tilesAre = (names) => cy.get('#tiles .ex-tile h3').should((h) => {
    expect([...h].map((x) => x.textContent).sort()).to.deep.eq([...names].sort());
  });

  it('ST-UC2.53-01 (TC-UC2.53-01) the member sees every exercise with its group and level', () => {
    open();
    tilesAre([SQUAT, 'Deadlift', BENCH, DOG, ROPE, HAMSTRING]);
    cy.contains('.ex-tile', 'Deadlift').should('contain', 'Gym · Advanced');
    cy.contains('.ex-tile', DOG).should('contain', 'Yoga · Beginner');
    cy.contains('#tiles button', /Edit|Delete/).should('not.exist');
  });

  it('ST-UC2.53-02 (TC-UC2.53-02) the filters by group and level can be combined', () => {
    open();
    cy.get('#category-select').select('Gym');
    tilesAre([SQUAT, 'Deadlift', BENCH]);
    cy.get('#category-select').select('All');
    cy.get('#level-select').select('Beginner');
    tilesAre([DOG, ROPE, HAMSTRING]);
    cy.get('#category-select').select('Yoga');
    tilesAre([DOG]);
  });

  it('ST-UC2.53-03 (TC-UC2.53-03) the search finds a part of the name in any letter case', () => {
    open();
    for (const text of ['dead', 'DEAD']) {
      cy.get('#search-input').clear().type(text);
      tilesAre(['Deadlift']);
    }
    cy.get('#search-input').clear().type('tạ đòn');
    tilesAre([SQUAT, BENCH]);
    cy.get('#search-input').clear();
    cy.get('#tiles .ex-tile').should('have.length', 6);
  });

  it('ST-UC2.53-04 (TC-UC2.53-03) boundary: the API searches from 3 characters', () => {
    cy.apiAs('member', 'GET', '/exercises?q=de').its('status').should('eq', 422);
    cy.apiAs('member', 'GET', '/exercises?q=dea').then(({ status, body }) => {
      expect(status).to.eq(200);
      expect(body.data.map((x) => x.exerciseName)).to.deep.eq(['Deadlift']);
    });
    cy.apiAs('member', 'GET', '/exercises?category=SWIMMING').its('status').should('eq', 422);
  });

  it('ST-UC2.53-05 (TC-UC2.53-04) the detail shows the description, or says that there is none', () => {
    open();
    cy.contains('.ex-tile', SQUAT).contains('button', 'View details').click();
    cy.get('dialog.modal').should('contain', SQUAT).and('contain', 'Gym · Intermediate').and('contain', 'Đặt tạ trên lưng trên');
    cy.get('dialog.modal .modal__footer').contains('button', 'Close').click();
    cy.get('dialog.modal').should('not.exist');
    cy.contains('.ex-tile', BENCH).contains('button', 'View details').click();
    cy.get('dialog.modal').should('contain', BENCH).and('contain', 'No description yet.');
  });

  it('ST-UC2.53-06 (TC-UC2.53-05) without a match the page says so', () => {
    open();
    cy.get('#search-input').type('zzzz');
    cy.get('#tiles').should('contain', 'No matching exercise.');
    cy.get('#search-input').clear();
    cy.get('#category-select').select('Yoga');
    cy.get('#level-select').select('Advanced');
    cy.get('#tiles').should('contain', 'No matching exercise.').find('.ex-tile').should('not.exist');
    cy.get('.toast--error').should('not.exist');
  });

  it('ST-UC2.53-07 (TC-UC2.53-06, TC-UC2.53-07) a visitor must sign in, and the staff have no library', () => {
    cy.visit('/pages/member/exercises.html');
    cy.location('search').should('contain', 'reason=login-required');
    for (const path of ['/exercises', '/exercises/1']) cy.request({ url: `/api/v1${path}`, failOnStatusCode: false }).its('status').should('eq', 401);
    for (const role of ['receptionist', 'pt', 'branchManager']) cy.apiAs(role, 'GET', '/exercises').its('status').should('eq', 403);
    cy.loginAs('receptionist');
    cy.visit('/pages/staff/home.html');
    cy.get('a[href*="pages/staff/"]').should('exist');
    cy.get('a[href*="exercises.html"]').should('not.exist');
  });

  it('ST-UC2.53-08 (TC-UC2.53-08) a change by the Admin is shown after a reload', () => {
    open();
    cy.apiAs('admin', 'POST', '/exercises', { exerciseName: 'Cypress Pull Up', category: 'GYM', level: 'INTERMEDIATE' }).then(({ status, body }) => {
      expect(status).to.eq(201);
      cy.reload();
      cy.get('#tiles .ex-tile').should('have.length', 7);
      cy.get('#search-input').type('pull');
      tilesAre(['Cypress Pull Up']);
      cy.apiAs('admin', 'DELETE', `/exercises/${body.data.exerciseId}`).its('status').should('be.oneOf', [200, 204]);
      cy.reload();
      cy.get('#tiles .ex-tile').should('have.length', 6);
    });
  });
});
