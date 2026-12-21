// UC 2.29 Monthly salary report (S4-06A, TC-UC2.29-01 to 07).
// The seed dates follow the reset date, so the spec looks for a recent month with PT commissions instead of 02/2026.
// TC-03 changes the commission of Phạm Đức Huy (employee 3) and gives him the seed value 200,000 back.
describe('UC 2.29 Monthly salary report', () => {
  function monthOf(monthsFromNow) {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() + monthsFromNow);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  const thisMonth = monthOf(0);

  function report(query) {
    return cy.apiAs('admin', { url: `/salary-report?${query}` }).then((res) => {
      expect(res.status, `report ${query}`).to.eq(200);
      return res.body.data;
    });
  }

  function rowOf(rows, employeeId) {
    for (const row of rows) {
      if (row.employee.employeeId === employeeId) {
        return row;
      }
    }
    return null;
  }

  function namesOf(rows) {
    const names = [];
    for (const row of rows) {
      names.push(row.employee.fullName);
    }
    return names;
  }

  // The most recent of the last 8 months in which the PT has completed sessions
  // (the seed completes the sessions of Phạm Đức Huy from 195 to 125 days before the reset date).
  function monthWithCommission(trainerId) {
    const found = [];
    for (let i = 0; i < 8; i++) {
      const month = monthOf(-i);
      cy.apiAs('admin', { url: `/pt-commissions?month=${month}&trainerId=${trainerId}` }).then((res) => {
        expect(res.status).to.eq(200);
        let total = 0;
        for (const entry of res.body.data.totalsByBranch) {
          total = total + entry.total;
        }
        if (total > 0) {
          found.push(month);
        }
      });
    }
    return cy.then(() => {
      expect(found.length, `a month with completed sessions of PT ${trainerId}`).to.be.greaterThan(0);
      return found[0];
    });
  }

  function openPayroll() {
    cy.loginAs('admin');
    cy.setLanguage('en');
    // No 304 answer from the browser cache: the test reads the body of the answer.
    cy.intercept('GET', '**/api/v1/salary-report*', (req) => {
      delete req.headers['if-none-match'];
    }).as('report');
    cy.visit('/pages/management/payroll.html');
    cy.wait('@report');
    cy.waitForLoading();
  }

  after(() => {
    cy.apiAs('admin', { method: 'PATCH', url: '/employees/3/salary', body: { sessionCommission: 200000 } });
  });

  it('ST-UC2.29-01 (TC-UC2.29-01) gross pay = base salary + PT commission of the month', () => {
    monthWithCommission(3).then((month) => {
      cy.apiAs('admin', { url: `/pt-commissions?month=${month}` }).then((commissions) => {
        report(`month=${month}`).then((rows) => {
          expect(rows.length).to.be.greaterThan(0);
          for (const row of rows) {
            let byBranch = 0;
            for (const entry of row.commissionsByBranch) {
              byBranch = byBranch + entry.total;
            }
            let base = 0;
            if (row.baseSalary !== null) {
              base = row.baseSalary;
            }
            expect(row.ptCommission, `commission of ${row.employee.fullName}`).to.eq(byBranch);
            expect(row.grossPay, `gross pay of ${row.employee.fullName}`).to.eq(base + row.ptCommission);
          }
          // The commission of the PT is the sum of the stored commissions of the month (UC 2.28).
          let huyTotal = 0;
          for (const entry of commissions.body.data.totalsByBranch) {
            if (entry.trainer.trainerId === 3) {
              huyTotal = huyTotal + entry.total;
            }
          }
          const huy = rowOf(rows, 3);
          expect(huy.ptCommission).to.eq(huyTotal);
          expect(huy.grossPay).to.eq(huy.baseSalary + huyTotal);
        });
      });
    });

    openPayroll();
    cy.get('#report tbody tr').should('have.length.greaterThan', 1);
    cy.contains('#report tbody tr', 'Võ Ngọc Lan').should('exist');
    cy.contains('#report tbody tr', 'Total').should('exist');
  });

  it('ST-UC2.29-02 (TC-UC2.29-02) the branch filter keeps the employees of that branch with their whole pay', () => {
    report(`month=${thisMonth}`).then((all) => {
      report(`month=${thisMonth}&branchId=1`).then((branch1) => {
        expect(namesOf(branch1)).to.include('Trần Quốc Bảo').and.not.include('Nguyễn Minh Anh');
        for (const row of branch1) {
          expect(row.grossPay, row.employee.fullName).to.eq(rowOf(all, row.employee.employeeId).grossPay);
        }
      });
      report(`month=${thisMonth}&branchId=2`).then((branch2) => {
        expect(namesOf(branch2)).to.include('Nguyễn Minh Anh').and.not.include('Trần Quốc Bảo');
        for (const row of branch2) {
          expect(row.grossPay, row.employee.fullName).to.eq(rowOf(all, row.employee.employeeId).grossPay);
        }
      });
    });
  });

  it('ST-UC2.29-03 (TC-UC2.29-03) a new commission does not change sessions completed before', () => {
    monthWithCommission(3).then((month) => {
      report(`month=${month}`).then((before) => {
        cy.apiAs('admin', { method: 'PATCH', url: '/employees/3/salary', body: { sessionCommission: 250000 } }).its('status').should('eq', 200);
        report(`month=${month}`).then((after) => {
          expect(rowOf(after, 3).ptCommission).to.eq(rowOf(before, 3).ptCommission);
          expect(rowOf(after, 3).commissionsByBranch).to.deep.eq(rowOf(before, 3).commissionsByBranch);
        });
        cy.apiAs('admin', { method: 'PATCH', url: '/employees/3/salary', body: { sessionCommission: 200000 } }).its('status').should('eq', 200);
      });
    });
  });

  it('ST-UC2.29-04 (TC-UC2.29-04) an employee without base salary is marked as missing', () => {
    cy.newStaff({ role: 'INSTRUCTOR', baseSalary: undefined }).then((instructor) => {
      report(`month=${thisMonth}`).then((rows) => {
        const row = rowOf(rows, instructor.employeeId);
        expect(row).to.include({ baseSalary: null, isSalaryMissing: true, ptCommission: 0, grossPay: 0 });
      });
      openPayroll();
      cy.contains('#report tbody tr', instructor.fullName).should('contain', 'Missing · to resolve (UC 2.27)');
      // Give the salary, so the missing list of UC 2.27 does not grow with each run.
      cy.apiAs('admin', { method: 'PATCH', url: `/employees/${instructor.employeeId}/salary`, body: { baseSalary: 8000000 } })
        .its('status')
        .should('eq', 200);
    });
  });

  it('ST-UC2.29-05 (TC-UC2.29-05) a month before every hire date has no data', () => {
    report('month=2022-12').should('have.length', 0);
    openPayroll();
    cy.get('#report-month').select('2022-12');
    cy.wait('@report').its('response.body.data').should('have.length', 0);
    cy.get('#report').should('contain', 'No data available for this selection.');
  });

  it('ST-UC2.29-06 (TC-UC2.29-06) the exported file has the rows and amounts of the screen', () => {
    openPayroll();
    cy.get('@report').its('response.body.data').then((rows) => {
      cy.get('#export-btn').click();
      cy.readFile(`cypress/downloads/salary-report-${thisMonth}.csv`).then((text) => {
        const lines = [];
        for (const line of text.split('\r\n')) {
          if (line !== '') {
            lines.push(line);
          }
        }
        expect(lines, 'a header and one line per employee').to.have.length(rows.length + 1);
        for (let i = 0; i < rows.length; i++) {
          expect(lines[i + 1]).to.contain(`"${rows[i].employee.fullName}"`);
          expect(lines[i + 1].endsWith(`"${rows[i].ptCommission}","${rows[i].grossPay}"`), `amounts of ${rows[i].employee.fullName}`).to.eq(true);
        }
      });
    });
  });

  it('ST-UC2.29-07 (TC-UC2.29-07) a wrong month is refused; only the Admin reads the report', () => {
    cy.apiAs('admin', { url: '/salary-report?month=2026-13' }).then((res) => {
      expect(res.status).to.eq(422);
      expect(res.body.error.code).to.eq('VALIDATION_ERROR');
    });
    for (const role of ['branchManager', 'receptionist']) {
      cy.apiAs(role, { url: `/salary-report?month=${thisMonth}` }).its('status').should('eq', 403);
    }
    cy.loginAs('branchManager');
    cy.visit('/pages/management/dashboard.html');
    cy.get('a[href*="pages/management/schedule.html"]').should('exist');
    cy.get('a[href*="pages/management/payroll.html"]').should('not.exist');
    cy.visit('/pages/management/payroll.html');
    cy.location('pathname').should('not.eq', '/pages/management/payroll.html');

    cy.loginAs('receptionist');
    cy.visit('/pages/staff/home.html');
    cy.get('a[href*="pages/staff/checkin.html"]').should('exist');
    cy.get('a[href*="payroll.html"]').should('not.exist');
  });
});
