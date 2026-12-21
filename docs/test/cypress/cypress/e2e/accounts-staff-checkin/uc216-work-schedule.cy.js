// UC 2.16 View working schedule (S4-06A, TC-UC2.16-01 to 07).
// The spec makes its own Receptionist and gives them work schedules next week, so it can be run again:
//   Monday    "Ca sáng" 06:00-12:00 at branch 1, Scheduled
//   Tuesday   "Ca chiều" 12:00-17:00 at branch 1, Cancelled
//   Friday    "Ca sáng" 06:00-12:00 at branch 2 (transferred there from Thursday)
describe('UC 2.16 View working schedule', () => {
  const PASSWORD = 'Start2026a';
  let employee;
  let days; // Monday to Sunday of next week, yyyy-MM-dd

  function localDate(daysFromToday) {
    const date = new Date();
    date.setDate(date.getDate() + daysFromToday);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  function nextWeek() {
    const weekday = new Date().getDay(); // 0 = Sunday
    let toMonday = 8 - weekday;
    if (weekday === 0) {
      toMonday = 1;
    }
    const list = [];
    for (let i = 0; i < 7; i++) {
      list.push(localDate(toMonday + i));
    }
    return list;
  }

  function schedule(role, workDate, shiftId) {
    const body = { employeeId: employee.employeeId, workDate, shiftIds: [shiftId] };
    return cy.apiAs(role, { method: 'POST', url: '/work-schedules', body }).then((res) => {
      expect(res.status, `schedule on ${workDate}`).to.eq(201);
      return res.body.data[0];
    });
  }

  // The new Receptionist, signed in once for the whole spec.
  function openMySchedule() {
    cy.session(['uc216', employee.email], () => {
      cy.loginWith(employee.email, PASSWORD);
    });
    cy.setLanguage('en');
    // No 304 answer from the browser cache: the test reads the body of each answer.
    cy.intercept('GET', '**/api/v1/work-schedules*', (req) => {
      delete req.headers['if-none-match'];
    }).as('schedules');
    cy.visit('/pages/staff/schedule.html');
    cy.wait('@schedules');
  }

  function showNextWeek() {
    cy.get('#next').click();
    return cy.wait('@schedules');
  }

  function column(index) {
    return cy.get('#calendar .sch-col').eq(index);
  }

  before(() => {
    days = nextWeek();
    cy.newStaff().then((created) => {
      employee = created;
      schedule('branchManager', days[0], 1);
      schedule('branchManager', days[1], 2).then((tuesday) => {
        cy.apiAs('branchManager', { method: 'POST', url: `/work-schedules/${tuesday.workScheduleId}/cancel` })
          .its('status')
          .should('eq', 200);
      });
      const transfer = { branchId: 2, startDate: days[3] };
      cy.apiAs('admin', { method: 'POST', url: `/employees/${employee.employeeId}/branch-assignments`, body: transfer })
        .its('status')
        .should('eq', 201);
      schedule('admin', days[4], 1);
      cy.setPasswordByResetLink(employee.email, PASSWORD);
    });
  });

  it('ST-UC2.16-01 (TC-UC2.16-01) the Receptionist sees their own shifts of the week', () => {
    openMySchedule();
    showNextWeek().then(({ request, response }) => {
      expect(request.url).to.include(`from=${days[0]}`);
      expect(request.url).to.include(`to=${days[6]}`);
      expect(response.body.data).to.have.length(3);
      for (const item of response.body.data) {
        expect(item.employee.employeeId, 'only own schedules').to.eq(employee.employeeId);
      }
    });
    cy.get('#calendar .sch-col').should('have.length', 7);
    column(0).should('contain', 'Ca sáng').and('contain', '06:00 – 12:00').and('contain', 'Scheduled').and('contain', 'FITLife Thảo Điền');
    // Only the Scheduled shifts count: Monday and Friday, 6 hours each.
    cy.get('#summary').should('contain', '2 days').and('contain', '12 hours');
  });

  it('ST-UC2.16-02 (TC-UC2.16-02) the Receptionist opens one day, then moves by week', () => {
    openMySchedule();
    showNextWeek();
    cy.get('#view-day').click();
    cy.wait('@schedules');
    // The shown day is today + 7: go back to the Monday of that week.
    const stepsBack = (new Date().getDay() + 6) % 7;
    for (let i = 0; i < stepsBack; i++) {
      cy.get('#prev').click();
      cy.wait('@schedules');
    }
    const [year, month, day] = days[0].split('-');
    cy.get('#period-label').should('have.text', `Day ${day}/${month}/${year}`);
    cy.get('#calendar .sch-daybox').should('contain', 'Ca sáng').and('contain', 'Scheduled').and('contain', 'FITLife Thảo Điền');

    cy.get('#view-week').click();
    cy.wait('@schedules').then(({ response }) => {
      for (const item of response.body.data) {
        expect(item.workDate >= days[0] && item.workDate <= days[6], `${item.workDate} is in the shown week`).to.eq(true);
      }
    });
  });

  it('ST-UC2.16-03 (TC-UC2.16-03) each shift shows the branch of the assignment valid on that day', () => {
    openMySchedule();
    showNextWeek();
    column(0).should('contain', 'FITLife Thảo Điền');
    column(4).should('contain', 'Ca sáng').and('contain', 'FITLife Phú Nhuận');
    cy.apiAs('admin', { url: `/work-schedules?employeeId=${employee.employeeId}&from=${days[0]}&to=${days[6]}` }).then((res) => {
      expect(res.status).to.eq(200);
      for (const item of res.body.data) {
        if (item.workDate < days[3]) {
          expect(item.branch.branchId, `branch on ${item.workDate}`).to.eq(1);
        } else {
          expect(item.branch.branchId, `branch on ${item.workDate}`).to.eq(2);
        }
      }
    });
  });

  it('ST-UC2.16-04 (TC-UC2.16-04) a cancelled shift is shown with its status', () => {
    openMySchedule();
    showNextWeek();
    column(1).find('.sch-shift.cancelled').should('contain', 'Ca chiều').and('contain', '12:00 – 17:00').and('contain', 'Cancelled');
    column(1).should('not.contain', 'Scheduled');
  });

  it('ST-UC2.16-05 (TC-UC2.16-05) a week without shifts shows "No assigned schedule"', () => {
    openMySchedule();
    // This week has no shift of the new Receptionist.
    cy.get('#calendar').should('contain', 'No assigned schedule this week.');
    showNextWeek();
    showNextWeek().its('response.body.data').should('have.length', 0);
    cy.get('#calendar').should('contain', 'No assigned schedule this week.');
  });

  it('ST-UC2.16-06 (TC-UC2.16-06) a Receptionist cannot read the schedules of another employee', () => {
    cy.apiAs('receptionist', { url: '/work-schedules?employeeId=3' }).then((res) => {
      expect(res.status).to.eq(403);
      expect(res.body.error.code).to.eq('FORBIDDEN');
    });
  });

  it('ST-UC2.16-07 (TC-UC2.16-07) Members and Instructors have no working schedule', () => {
    cy.loginAs('member');
    cy.visit('/pages/member/home.html');
    cy.get('a[href*="pages/member/"]').should('have.length.greaterThan', 0); // the menu is shown
    cy.get('a[href*="pages/staff/schedule.html"]').should('not.exist');

    cy.loginAs('instructor');
    cy.visit('/pages/staff/home.html');
    cy.get('a[href*="pages/staff/group-sessions.html"]').should('exist'); // the menu is shown
    cy.get('a[href*="pages/staff/schedule.html"]').should('not.exist');
    cy.visit('/pages/staff/schedule.html');
    cy.location('pathname').should('eq', '/pages/staff/home.html');

    for (const role of ['member', 'instructor']) {
      cy.apiAs(role, { url: '/work-schedules' }).then((res) => {
        expect(res.status, role).to.eq(403);
        expect(res.body.error.code).to.eq('FORBIDDEN');
      });
    }
  });
});
