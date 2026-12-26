// UC 2.18 Rate a completed PT session (member, once, 1-5 stars).
// Source test cases: docs/test/FITLife_S4-06B_Test_Cases.xlsx (TC-UC2.18-xx).
import { PT, COACH, freshCoach, STAFF, shown, visitAs, api, newMember, appointment, freeSlot, pastSlot, appointmentRow, item, clickInItem, toast, confirmModal, cancelModal } from './pt';

const BOOKINGS = '/pages/member/bookings.html';

// A new member with one session with Huy (Completed by default).
function memberWith(outcome = 'Completed', future = false) {
  return newMember().then((m) =>
    (future ? freeSlot(COACH, 1, 10) : pastSlot(COACH)).then((s) =>
      appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH.id, date: s.date, timeSlotId: s.timeSlotId, outcome }).then((a) => ({ ...m, ...s, appointmentId: a.appointmentId })),
    ),
  );
}

function rateInUi(m, stars) {
  visitAs(m.email, BOOKINGS);
  clickInItem(shown(m.date), 'Rate');
  cy.get('dialog.modal[open]').should('contain', 'You can rate only once.').find('select').select(String(stars));
  confirmModal();
}

describe('UC 2.18 Rate a completed PT session', () => {
  freshCoach();

  beforeEach(() => {
    cy.setLanguage('en');
  });

  it('ST-UC2.18-01 (TC-UC2.18-01) the member rates a completed session 4 stars', () => {
    memberWith().then((m) => {
      rateInUi(m, 4);
      toast('Thank you for your rating.');
      item(shown(m.date)).should('contain', 'Rating').find('.pt-stars').should('have.attr', 'aria-label', '4/5');
      item(shown(m.date)).contains('button', 'Rate').should('not.exist');
      appointmentRow(m.appointmentId).its('rating').should('eq', 4);
    });
  });

  it('ST-UC2.18-02 (TC-UC2.18-02) the boundary values 1 and 5 are accepted', () => {
    memberWith().then((low) => {
      rateInUi(low, 1);
      toast('Thank you for your rating.');
      item(shown(low.date)).find('.pt-stars').should('have.attr', 'aria-label', '1/5');
      appointmentRow(low.appointmentId).its('rating').should('eq', 1);
    });
    memberWith().then((high) => {
      api(high.email, 'POST', `/pt-appointments/${high.appointmentId}/rating`, { rating: 5 }).its('status').should('eq', 201);
      appointmentRow(high.appointmentId).its('rating').should('eq', 5);
    });
  });

  it('ST-UC2.18-03 (TC-UC2.18-03) ratings outside 1-5, decimals and a missing value are refused', () => {
    memberWith().then((m) => {
      [{ rating: 0 }, { rating: 6 }, { rating: 3.5 }, { rating: '4' }, {}].forEach((body) => {
        api(m.email, 'POST', `/pt-appointments/${m.appointmentId}/rating`, body).then((res) => {
          expect(res.status, JSON.stringify(body)).to.eq(422);
          expect(res.body.error.code).to.eq('VALIDATION_ERROR');
        });
      });
      appointmentRow(m.appointmentId).its('rating').should('be.null');
      // The dialog only offers 1 to 5 stars.
      visitAs(m.email, BOOKINGS);
      clickInItem(shown(m.date), 'Rate');
      cy.get('dialog.modal[open] select option').then((options) => {
        expect([...options].map((o) => o.value)).to.deep.eq(['5', '4', '3', '2', '1']);
      });
    });
  });

  it('ST-UC2.18-04 (TC-UC2.18-04) a session that is not completed cannot be rated', () => {
    memberWith('Booked', true).then((m) => {
      visitAs(m.email, BOOKINGS);
      item(shown(m.date)).should('contain', 'Booked').contains('button', 'Rate').should('not.exist');
      api(m.email, 'POST', `/pt-appointments/${m.appointmentId}/rating`, { rating: 5 }).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('NOT_COMPLETED');
        expect(res.body.error.message).to.eq('Only a completed session can be rated.');
      });
    });
    memberWith('Cancelled').then((m) => {
      api(m.email, 'POST', `/pt-appointments/${m.appointmentId}/rating`, { rating: 5 }).its('body.error.code').should('eq', 'NOT_COMPLETED');
      appointmentRow(m.appointmentId).its('rating').should('be.null');
    });
  });

  it('ST-UC2.18-05 (TC-UC2.18-05) a session is rated only once', () => {
    memberWith().then((m) => {
      api(m.email, 'POST', `/pt-appointments/${m.appointmentId}/rating`, { rating: 3 }).its('status').should('eq', 201);
      api(m.email, 'POST', `/pt-appointments/${m.appointmentId}/rating`, { rating: 5 }).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('ALREADY_RATED');
      });
      appointmentRow(m.appointmentId).its('rating').should('eq', 3);
      visitAs(m.email, BOOKINGS);
      item(shown(m.date)).find('.pt-stars').should('have.attr', 'aria-label', '3/5');
      item(shown(m.date)).contains('button', 'Rate').should('not.exist');
    });
  });

  it('ST-UC2.18-06 (TC-UC2.18-06) cancelling the dialog sends no rating', () => {
    memberWith().then((m) => {
      cy.intercept('POST', '**/api/v1/pt-appointments/*/rating').as('rate');
      visitAs(m.email, BOOKINGS);
      clickInItem(shown(m.date), 'Rate');
      cy.get('dialog.modal[open] select').select('2');
      cancelModal();
      cy.get('dialog.modal[open]').should('not.exist');
      item(shown(m.date)).contains('button', 'Rate').should('exist');
      cy.get('@rate.all').should('have.length', 0);
      appointmentRow(m.appointmentId).its('rating').should('be.null');
    });
  });

  it('ST-UC2.18-07 (TC-UC2.18-07) only the member of the session can rate it', () => {
    memberWith().then((m) => {
      newMember().then((other) => {
        api(other.email, 'POST', `/pt-appointments/${m.appointmentId}/rating`, { rating: 1 }).its('status').should('eq', 404);
      });
      api(COACH.email, 'POST', `/pt-appointments/${m.appointmentId}/rating`, { rating: 1 }).its('status').should('eq', 403);
      api(STAFF.receptionist2, 'POST', `/pt-appointments/${m.appointmentId}/rating`, { rating: 1 }).its('status').should('eq', 403);
      api(null, 'POST', `/pt-appointments/${m.appointmentId}/rating`, { rating: 1 }).its('status').should('eq', 401);
      appointmentRow(m.appointmentId).its('rating').should('be.null');
    });
  });
});
