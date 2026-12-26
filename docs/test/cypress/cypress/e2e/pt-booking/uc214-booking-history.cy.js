// UC 2.14 View member PT booking history. Source test cases: docs/test/FITLife_S4-06B_Test_Cases.xlsx (TC-UC2.14-xx).
import { PT, COACH, COACH1, freshCoach, STAFF, BRANCH, offsetOf, shown, startOf, visitAs, api, newMember, appointment, freeSlot, pastSlot, item } from './pt';

const BOOKINGS = '/pages/member/bookings.html';
const NOTE = 'Buổi đánh giá: squat 3x10, cần giữ lưng thẳng.';

// A member with a Completed (rated 4, with a note), a Cancelled and a Booked appointment with the coach.
function memberWithHistory() {
  return newMember().then((m) => {
    pastSlot(COACH, -25, -13).then((s) =>
      appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH.id, date: s.date, timeSlotId: s.timeSlotId, outcome: 'Completed', note: NOTE, rating: 4 }).then((a) => (m.completed = { ...s, ...a })),
    );
    pastSlot(COACH, -12, -1).then((s) =>
      appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH.id, date: s.date, timeSlotId: s.timeSlotId, outcome: 'Cancelled' }).then((a) => (m.cancelled = { ...s, ...a })),
    );
    freeSlot(COACH, 1, 10).then((s) =>
      appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH.id, date: s.date, timeSlotId: s.timeSlotId }).then((a) => (m.booked = { ...s, ...a })),
    );
    return cy.wrap(m);
  });
}

const chip = (label) => cy.contains('#chips .pt-chip', label);

describe('UC 2.14 View member PT booking history', () => {
  freshCoach();

  beforeEach(() => {
    cy.setLanguage('en');
  });

  it('ST-UC2.14-01 (TC-UC2.14-01) the member sees each session with date, branch, PT, slot, status, rating and note', () => {
    memberWithHistory().then((m) => {
      visitAs(m.email, BOOKINGS);
      cy.get('#list li.pt-item').should('have.length', 3);
      // Newest first.
      cy.get('#list li.pt-item').first().should('contain', shown(m.booked.date));
      item(shown(m.completed.date))
        .should('contain', `Coach ${COACH.name}`)
        .and('contain', BRANCH[2])
        .and('contain', `Time slot ${startOf(m.completed.timeSlotId)}`)
        .and('contain', 'Completed')
        .and('contain', `PT note: ${NOTE}`)
        .find('.pt-stars')
        .should('have.attr', 'aria-label', '4/5');
      item(shown(m.cancelled.date)).should('contain', 'Cancelled').and('contain', 'Cancelled by Member');
      item(shown(m.booked.date)).should('contain', 'Booked');
    });
  });

  it('ST-UC2.14-02 (TC-UC2.14-02) the status chips count and filter the sessions', () => {
    memberWithHistory().then((m) => {
      visitAs(m.email, BOOKINGS);
      chip('All').should('contain', '3');
      chip('Completed').should('contain', '1').click();
      chip('Completed').should('have.attr', 'aria-pressed', 'true'); // the chips are drawn again
      cy.get('#list li.pt-item').should('have.length', 1).and('contain', shown(m.completed.date));
      chip('Cancelled').click();
      cy.get('#list li.pt-item').should('have.length', 1).and('contain', 'Cancelled by Member');
      chip('All').click();
      cy.get('#list li.pt-item').should('have.length', 3);
      // The API sorts by date both ways.
      api(m.email, 'GET', '/pt-appointments?sort=date').its('body.data').then((rows) => expect(rows.map((r) => r.date)).to.deep.eq([m.completed.date, m.cancelled.date, m.booked.date]));
    });
  });

  it('ST-UC2.14-03 (TC-UC2.14-03) a member without PT sessions sees the empty message', () => {
    newMember().then((m) => {
      visitAs(m.email, BOOKINGS);
      cy.get('#list .empty-state').should('have.text', 'No sessions here yet.');
      chip('All').should('contain', '0');
    });
  });

  it('ST-UC2.14-04 (TC-UC2.14-04) a filter without matching sessions shows the empty message', () => {
    memberWithHistory().then((m) => {
      visitAs(m.email, BOOKINGS);
      chip('No-show').should('contain', '0').click();
      cy.get('#list .empty-state').should('have.text', 'No sessions here yet.');
      api(m.email, 'GET', '/pt-appointments?from=2025-01-01&to=2025-12-31').its('body.data').should('have.length', 0);
    });
  });

  it('ST-UC2.14-05 (TC-UC2.14-05, TC-UC2.14-07) a member sees only their own sessions', () => {
    memberWithHistory().then((m) => {
      newMember().then((other) => {
        visitAs(other.email, BOOKINGS);
        cy.get('#list').should('not.contain', COACH.name);
        api(other.email, 'GET', `/pt-appointments/${m.completed.appointmentId}`).its('status').should('eq', 404);
        api(other.email, 'GET', `/pt-appointments?memberId=${m.memberId}`).its('status').should('eq', 403);
        api(m.email, 'GET', '/pt-appointments').its('body.data').then((rows) => {
          expect(rows).to.have.length(3);
          rows.forEach((r) => expect(r.member.memberId).to.eq(m.memberId));
        });
        api(null, 'GET', '/pt-appointments').its('status').should('eq', 401);
        api(PT.ha.email, 'GET', `/pt-appointments?trainerId=${COACH.id}`).its('status').should('eq', 403);
      });
    });
  });

  it('ST-UC2.14-06 (TC-UC2.14-06) a Branch Manager sees only the sessions of a member held at their branch', () => {
    memberWithHistory().then((m) => {
      // One more session of the member at branch 1, with the coach of branch 1, after the Booked one (1 a day at most).
      freeSlot(COACH1, offsetOf(m.booked.date) + 1, offsetOf(m.booked.date) + 14).then((s) => appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH1.id, date: s.date, timeSlotId: s.timeSlotId }));
      api(STAFF.manager1, 'GET', `/pt-appointments?memberId=${m.memberId}`).its('body.data').then((rows) => {
        expect(rows).to.have.length(1);
        expect(rows[0].branch.branchName).to.eq(BRANCH[1]);
      });
      api(STAFF.manager2, 'GET', `/pt-appointments?memberId=${m.memberId}`).its('body.data').should('have.length', 3);
      api(STAFF.manager1, 'GET', `/pt-appointments?memberId=${m.memberId}&branchId=2`).its('body.error.code').should('eq', 'BRANCH_SCOPE_VIOLATION');
    });
  });
});
