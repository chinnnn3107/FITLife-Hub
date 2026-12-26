// UC 2.28 View PT commissions: the stored commission of each completed session of a month, totals per branch.
// New PTs keep the totals exact. Source test cases: docs/test/FITLife_S4-06B_Test_Cases.xlsx (TC-UC2.28-xx).
import { PT, STAFF, BRANCH, day, month, offsetOf, visitAs, api, sql, newMember, newPt, appointment, pastSlot, freeSlot } from './pt';

const EARNINGS = '/pages/staff/earnings.html';
const PAYROLL = '/pages/management/payroll.html';

// One session of the PT with a new member, on a day between the offsets (yields { appointmentId, date }).
function session(pt, outcome, from, to) {
  return newMember().then((m) =>
    (outcome === 'Booked' ? freeSlot(pt, from, to) : pastSlot(pt, from, to)).then((s) =>
      appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: pt.id, date: s.date, timeSlotId: s.timeSlotId, outcome }).then((a) => ({ appointmentId: a.appointmentId, date: s.date })),
    ),
  );
}

// Two ended days of the same month: yesterday and the day before, or the end of the last month early in a month.
function twoDaysOfOneMonth() {
  const dom = new Date().getDate();
  return dom >= 3 ? [-2, -1] : [-dom - 2, -dom - 1];
}

const money = (n) => `${n.toLocaleString('vi-VN')}`; // 150000 -> "150.000"

function openEarnings(pt, value) {
  visitAs(pt.email, EARNINGS);
  cy.get('#month').select(value);
}

describe('UC 2.28 View PT commissions', () => {
  beforeEach(() => {
    cy.setLanguage('en');
  });

  it('ST-UC2.28-01 (TC-UC2.28-01) the PT sees the total, the number of sessions and each stored commission of a month', () => {
    newPt({ commission: 150000 }).then((pt) => {
      session(pt, 'Completed', -6, -1).then((first) => {
        const d = offsetOf(first.date);
        session(pt, 'Completed', d, d).then((second) => {
          openEarnings(pt, month(first.date));
          cy.get('#kpi-total').should('contain', money(300000));
          cy.get('#kpi-sessions').should('have.text', '2');
          [first, second].forEach((s) => {
            cy.contains('#details tr', `#${s.appointmentId}`).should('contain', BRANCH[1]).and('contain', money(150000));
          });
          cy.contains('#details tr', `Total branch ${BRANCH[1]}`).should('contain', money(300000));
        });
      });
    });
  });

  it('ST-UC2.28-02 (TC-UC2.28-02) a PT moved to another branch gets one total per branch', () => {
    const [before, after] = twoDaysOfOneMonth();
    newPt({ branchId: 1, commission: 100000 }).then((pt) => {
      // Branch 1 until the day before, branch 2 from the second day (no session exists yet).
      sql('EXEC dbo.sp_TransferEmployee @EmployeeID = @id, @NewBranchID = 2, @TransferDate = @date', { id: pt.id, date: day(after) });
      session(pt, 'Completed', before, before).then((a) => {
        session(pt, 'Completed', after, after).then((b) => {
          api(STAFF.admin, 'GET', `/pt-commissions?month=${month(a.date)}&trainerId=${pt.id}`).then((res) => {
            expect(res.status).to.eq(200);
            expect(res.body.data.total).to.eq(200000);
            const byBranch = res.body.data.totalsByBranch.map((t) => [t.branch.branchId, t.sessions, t.total]);
            expect(byBranch).to.have.deep.members([
              [1, 1, 100000],
              [2, 1, 100000],
            ]);
          });
          openEarnings(pt, month(a.date));
          cy.contains('#details tr', `#${a.appointmentId}`).should('contain', BRANCH[1]);
          cy.contains('#details tr', `#${b.appointmentId}`).should('contain', BRANCH[2]);
          cy.contains('#details tr', `Total branch ${BRANCH[1]}`).should('contain', money(100000));
          cy.contains('#details tr', `Total branch ${BRANCH[2]}`).should('contain', money(100000));
          cy.get('#kpi-total').should('contain', money(200000));
        });
      });
    });
  });

  it('ST-UC2.28-03 (TC-UC2.28-03) only completed sessions count, once, with the commission stored at completion', () => {
    newPt({ commission: 120000 }).then((pt) => {
      session(pt, 'Completed', -6, -1).then((done) => {
        const d = offsetOf(done.date);
        session(pt, 'Cancelled', d, d);
        session(pt, 'NoShow', d, d);
        session(pt, 'Booked', 1, 10);
        // A later raise does not change the stored amount.
        sql('UPDATE dbo.EMPLOYEE SET SessionCommission = 999000 WHERE EmployeeID = @id', { id: pt.id });
        api(pt.email, 'GET', `/pt-commissions?month=${month(done.date)}`).then((res) => {
          expect(res.body.data.lines.map((l) => l.appointmentId)).to.deep.eq([done.appointmentId]);
          expect(res.body.data.total).to.eq(120000);
        });
        openEarnings(pt, month(done.date));
        cy.get('#kpi-sessions').should('have.text', '1');
        cy.get('#kpi-total').should('contain', money(120000)).and('not.contain', money(999000));
        cy.get('#details tbody tr').should('have.length', 2); // the session and the branch total
      });
    });
  });

  it('ST-UC2.28-04 (TC-UC2.28-04) a month without completed sessions shows no earnings', () => {
    newPt().then((pt) => {
      session(pt, 'Booked', 1, 10); // booked, not completed yet
      visitAs(pt.email, EARNINGS);
      cy.get('#details').should('contain', 'No completed session in this month.');
      cy.get('#kpi-total').should('contain', '0');
      cy.get('#kpi-sessions').should('have.text', '0');
      api(pt.email, 'GET', `/pt-commissions?month=${month(day(0))}`).its('body.data').should('deep.include', { lines: [], totalsByBranch: [], total: 0 });
    });
  });

  it('ST-UC2.28-05 (TC-UC2.28-05) the Admin chooses a PT, a branch and a month', () => {
    const value = month(day(0));
    api(STAFF.admin, 'GET', `/pt-commissions?month=${value}&trainerId=${PT.huy.id}`).then((res) => {
      const { lines, total } = res.body.data;
      visitAs(STAFF.admin, PAYROLL);
      cy.get('#trainer-select').select(PT.huy.name);
      cy.get('#commission-month').select(value);
      if (lines.length) {
        lines.forEach((l) => cy.contains('#commission tr', `#${l.appointmentId}`).should('contain', money(l.commissionAmount)));
        cy.get('#commission tbody tr').should('have.length', lines.length + res.body.data.totalsByBranch.length);
        cy.get('#commission').should('contain', money(total));
      } else {
        cy.get('#commission').should('contain', 'No completed session in this month.');
      }
    });
    // The branch filter keeps only the sessions held at that branch.
    newPt({ branchId: 2, commission: 80000 }).then((pt) => {
      session(pt, 'Completed', -6, -1).then((s) => {
        api(STAFF.admin, 'GET', `/pt-commissions?month=${month(s.date)}&trainerId=${pt.id}&branchId=2`).its('body.data.total').should('eq', 80000);
        api(STAFF.admin, 'GET', `/pt-commissions?month=${month(s.date)}&trainerId=${pt.id}&branchId=1`).its('body.data.lines').should('have.length', 0);
      });
    });
  });

  it('ST-UC2.28-06 (TC-UC2.28-06) a PT sees only their own commission; other roles are refused', () => {
    const value = month(day(0));
    newPt().then((pt) => {
      api(pt.email, 'GET', `/pt-commissions?month=${value}&trainerId=${PT.huy.id}`).its('status').should('eq', 403);
      api(pt.email, 'GET', '/pt-commissions?month=2026-13').its('status').should('eq', 422);
    });
    api(STAFF.manager1, 'GET', `/pt-commissions?month=${value}`).its('status').should('eq', 403);
    api(STAFF.receptionist1, 'GET', `/pt-commissions?month=${value}`).its('status').should('eq', 403);
    api(null, 'GET', `/pt-commissions?month=${value}`).its('status').should('eq', 401);
    // A receptionist who opens the earnings page is sent to the staff home.
    visitAs(STAFF.receptionist1, EARNINGS);
    cy.location('pathname').should('not.contain', 'earnings');
  });
});
