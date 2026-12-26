// UC 2.15 View assigned PT sessions (PT: own sessions; Receptionist: sessions of the branch).
// Source test cases: docs/test/FITLife_S4-06B_Test_Cases.xlsx (TC-UC2.15-xx).
import { PT, COACH, COACH1, freshCoach, STAFF, BRANCH, day, offsetOf, startOf, visitAs, api, newMember, appointment, freeSlot, item } from './pt';

const SESSIONS = '/pages/staff/sessions.html';

function showDay(date, days = '1') {
  cy.get('#from').invoke('val', date).trigger('change');
  cy.get('#days').select(days);
  cy.get('#list').should('not.have.attr', 'aria-busy');
}

// One Booked session with the coach (branch 2) and one with the coach of branch 1 on the same day.
function sessionsOfOneDay() {
  return freeSlot(COACH, 1, 10).then((huySlot) =>
    freeSlot(COACH1, offsetOf(huySlot.date), offsetOf(huySlot.date)).then((haSlot) =>
      newMember().then((a) =>
        newMember().then((b) => {
          appointment({ purchasedPackageId: a.purchasedPackageId, trainerId: COACH.id, date: huySlot.date, timeSlotId: huySlot.timeSlotId });
          appointment({ purchasedPackageId: b.purchasedPackageId, trainerId: COACH1.id, date: haSlot.date, timeSlotId: haSlot.timeSlotId });
          return cy.wrap({ date: huySlot.date, huySlot, haSlot, huyMember: a, haMember: b });
        }),
      ),
    ),
  );
}

describe('UC 2.15 View assigned PT sessions', () => {
  freshCoach();

  beforeEach(() => {
    cy.setLanguage('en');
  });

  it('ST-UC2.15-01 (TC-UC2.15-01) the PT sees only their own sessions with member, branch, slot and status', () => {
    sessionsOfOneDay().then((d) => {
      visitAs(COACH.email, SESSIONS);
      cy.get('#title').should('have.text', 'My PT sessions');
      showDay(d.date);
      item(d.huyMember.fullName).should('contain', BRANCH[2]).and('contain', `Time slot ${startOf(d.huySlot.timeSlotId)}`).and('contain', 'Booked').and('contain', 'Can be confirmed after');
      cy.get('#list').should('not.contain', d.haMember.fullName);
      api(COACH.email, 'GET', `/pt-appointments?from=${d.date}&to=${d.date}`).its('body.meta.totalItems').then((n) => {
        cy.get('#list-title').should('have.text', `${n} sessions`);
      });
    });
  });

  it('ST-UC2.15-02 (TC-UC2.15-03) the receptionist sees the sessions of their branch only', () => {
    sessionsOfOneDay().then((d) => {
      visitAs(STAFF.receptionist1, SESSIONS);
      cy.get('#title').should('have.text', 'PT sessions of the branch');
      showDay(d.date);
      item(d.haMember.fullName).should('contain', `PT ${COACH1.name} · ${BRANCH[1]}`).and('contain', 'Booked');
      cy.get('#list').should('not.contain', d.huyMember.fullName);
    });
  });

  it('ST-UC2.15-03 (TC-UC2.15-04) a period without sessions shows the empty message', () => {
    visitAs(COACH1.email, SESSIONS);
    showDay(day(400), '7');
    cy.get('#list .empty-state').should('have.text', 'No PT sessions in this period.');
    cy.get('#list-title').should('have.text', '0 sessions');
  });

  it('ST-UC2.15-04 (TC-UC2.15-01) the status filter and the period narrow the list', () => {
    sessionsOfOneDay().then((d) => {
      visitAs(COACH.email, SESSIONS);
      showDay(d.date);
      item(d.huyMember.fullName).should('exist');
      cy.get('#status').select('COMPLETED');
      cy.get('#list').should('not.contain', d.huyMember.fullName);
      cy.get('#status').select('BOOKED');
      item(d.huyMember.fullName).should('contain', 'Booked');
      // The day after: the session is outside the period.
      showDay(day(offsetOf(d.date) + 1));
      cy.get('#list').should('not.contain', d.huyMember.fullName);
    });
  });

  it('ST-UC2.15-05 (TC-UC2.15-05, TC-UC2.15-06) sessions outside the scope are hidden', () => {
    sessionsOfOneDay().then((d) => {
      api(COACH.email, 'GET', `/pt-appointments?trainerId=${COACH.id}&from=${d.date}&to=${d.date}`).its('body.data.0.appointmentId').then((huyAppointment) => {
        api(COACH1.email, 'GET', `/pt-appointments/${huyAppointment}`).its('status').should('eq', 404);
        api(STAFF.receptionist1, 'GET', `/pt-appointments/${huyAppointment}`).its('status').should('eq', 404);
      });
      api(COACH1.email, 'GET', `/pt-appointments?trainerId=${COACH.id}`).its('status').should('eq', 403);
      api(STAFF.receptionist1, 'GET', '/pt-appointments?branchId=2').its('body.error.code').should('eq', 'BRANCH_SCOPE_VIOLATION');
      api(d.huyMember.email, 'GET', `/pt-appointments?memberId=${d.haMember.memberId}`).its('status').should('eq', 403);
      api(null, 'GET', '/pt-appointments').its('status').should('eq', 401);
      // A member who opens the staff page is sent back to the member portal.
      visitAs(d.huyMember.email, SESSIONS);
      cy.location('pathname').should('eq', '/pages/member/home.html');
    });
  });

  it('ST-UC2.15-06 (defect S5-24-04) the late answer of the filter chosen before is ignored', () => {
    const later = day(400);
    freeSlot(COACH, 1, 3).then((slot) => {
      newMember().then((m) => {
        appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH.id, date: slot.date, timeSlotId: slot.timeSlotId });
        cy.intercept('GET', '**/pt-appointments?from=*', (req) => {
          if (req.query.from === later) return;
          req.alias = 'oldFilter';
          req.on('response', (res) => res.setDelay(3000));
        });
        visitAs(COACH.email, SESSIONS);
        showDay(later, '7');
        cy.get('#list .empty-state').should('have.text', 'No PT sessions in this period.');
        cy.wait('@oldFilter').its('response.body.data').should('not.be.empty');
        cy.wait(500); // time for the page to handle the late answer
        cy.get('#list .empty-state').should('have.text', 'No PT sessions in this period.');
        cy.get('#list-title').should('have.text', '0 sessions');
      });
    });
  });
});
