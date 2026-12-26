// UC 2.12 Cancel PT booking. Source test cases: docs/test/FITLife_S4-06B_Test_Cases.xlsx (TC-UC2.12-xx).
import { PT, COACH, freshCoach, STAFF, shown, startOf, visitAs, api, newMember, appointment, freeSlot, pastSlot, appointmentRow, item, clickInItem, toast, confirmModal, cancelModal } from './pt';

const BOOKINGS = '/pages/member/bookings.html';
const SESSIONS = '/pages/staff/sessions.html';

// A new member with one Booked appointment with the coach in the coming days. Yields { m, slot, appointmentId }.
function bookedWithCoach() {
  return newMember().then((m) =>
    freeSlot(COACH, 1, 10).then((slot) =>
      appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH.id, date: slot.date, timeSlotId: slot.timeSlotId }).then((a) => ({ m, slot, appointmentId: a.appointmentId })),
    ),
  );
}

describe('UC 2.12 Cancel PT booking', () => {
  freshCoach();

  beforeEach(() => {
    cy.setLanguage('en');
  });

  it('ST-UC2.12-01 (TC-UC2.12-01, TC-UC2.12-07) the member cancels before the start: the session returns and the slot is free again', () => {
    bookedWithCoach().then(({ m, slot, appointmentId }) => {
      visitAs(m.email, BOOKINGS);
      item(shown(slot.date)).should('contain', `Coach ${COACH.name}`).and('contain', 'Booked');
      clickInItem(shown(slot.date), 'Cancel');
      cy.get('dialog.modal[open]').should('contain', `with ${COACH.name}`).and('contain', startOf(slot.timeSlotId));
      confirmModal();
      toast('Session cancelled. The session was returned to your package.');
      item(shown(slot.date)).should('contain', 'Cancelled').and('contain', 'Cancelled by Member').find('button').should('not.exist');
      appointmentRow(appointmentId).should((row) => {
        expect(row.status).to.eq('Cancelled');
        expect(row.cancelledBy).to.eq('Member');
        expect(row.remaining).to.eq(10);
      });
      // The freed slot can be booked again by another member (TC-UC2.12-07).
      cy.task('freeSlots', { trainerId: COACH.id, from: slot.date, to: slot.date }).then((slots) => {
        expect(slots.map((s) => s.timeSlotId)).to.include(slot.timeSlotId);
      });
    });
  });

  it('ST-UC2.12-02 (TC-UC2.12-02) the PT cancels a booked session from the PT session list', () => {
    bookedWithCoach().then(({ m, slot, appointmentId }) => {
      visitAs(COACH.email, SESSIONS);
      cy.get('#from').invoke('val', slot.date).trigger('change');
      cy.get('#days').select('1');
      item(m.fullName).should('contain', 'Booked');
      clickInItem(m.fullName, 'Cancel');
      cy.get('dialog.modal[open]').should('contain', m.fullName);
      confirmModal();
      toast('Session cancelled.');
      item(m.fullName).should('contain', 'Cancelled by PT');
      appointmentRow(appointmentId).should((row) => {
        expect(row.status).to.eq('Cancelled');
        expect(row.cancelledBy).to.eq('PT');
        expect(row.remaining).to.eq(10);
      });
    });
  });

  it('ST-UC2.12-03 (TC-UC2.12-03) after the start time the member cannot cancel', () => {
    newMember().then((m) => {
      pastSlot(COACH).then((slot) => {
        appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH.id, date: slot.date, timeSlotId: slot.timeSlotId }).then(({ appointmentId }) => {
          visitAs(m.email, BOOKINGS);
          item(shown(slot.date)).should('contain', 'Start time passed').and('contain', 'Booked').contains('button', 'Cancel').should('not.exist');
          api(m.email, 'POST', `/pt-appointments/${appointmentId}/cancel`).then((res) => {
            expect(res.status).to.eq(409);
            expect(res.body.error.code).to.eq('CANCEL_WINDOW_PASSED');
            expect(res.body.error.message).to.eq('The start time has passed; the receptionist records the absence.');
          });
          appointmentRow(appointmentId).should((row) => {
            expect(row.status).to.eq('Booked');
            expect(row.remaining).to.eq(9);
          });
        });
      });
    });
  });

  it('ST-UC2.12-04 (TC-UC2.12-04, TC-UC2.12-09) a completed, no-show or cancelled session cannot be cancelled', () => {
    newMember().then((m) => {
      pastSlot(COACH, -25, -13).then((a) => appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH.id, date: a.date, timeSlotId: a.timeSlotId, outcome: 'Completed' }).as('completed'));
      pastSlot(COACH, -12, -1).then((a) => appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH.id, date: a.date, timeSlotId: a.timeSlotId, outcome: 'NoShow' }).as('noShow'));
      freeSlot(COACH, 1, 10).then((a) => appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH.id, date: a.date, timeSlotId: a.timeSlotId, outcome: 'Cancelled' }).as('cancelled'));
      visitAs(m.email, BOOKINGS);
      cy.get('li.pt-item').should('have.length', 3).each((li) => cy.wrap(li).contains('button', 'Cancel').should('not.exist'));
      ['@completed', '@noShow', '@cancelled'].forEach((alias) =>
        cy.get(alias).then(({ appointmentId }) => {
          api(m.email, 'POST', `/pt-appointments/${appointmentId}/cancel`).its('body.error.code').should('eq', 'APPOINTMENT_STATE_INVALID');
        }),
      );
      api(m.email, 'POST', '/pt-appointments/999999/cancel').its('status').should('eq', 404);
      api(m.email, 'POST', '/pt-appointments/abc/cancel').its('body.error.code').should('eq', 'VALIDATION_ERROR');
      api(null, 'POST', '/pt-appointments/1/cancel').its('status').should('eq', 401);
    });
  });

  it('ST-UC2.12-05 (TC-UC2.12-06) closing the confirmation keeps the booking', () => {
    bookedWithCoach().then(({ m, slot, appointmentId }) => {
      cy.intercept('POST', '**/api/v1/pt-appointments/*/cancel').as('cancel');
      visitAs(m.email, BOOKINGS);
      clickInItem(shown(slot.date), 'Cancel');
      cancelModal();
      cy.get('dialog.modal[open]').should('not.exist');
      item(shown(slot.date)).should('contain', 'Booked').contains('button', 'Cancel').should('exist');
      cy.get('@cancel.all').should('have.length', 0);
      appointmentRow(appointmentId).should((row) => {
        expect(row.status).to.eq('Booked');
        expect(row.remaining).to.eq(9);
      });
    });
  });

  it('ST-UC2.12-06 (TC-UC2.12-05) another member, another PT or a receptionist cannot cancel the booking', () => {
    bookedWithCoach().then(({ appointmentId }) => {
      newMember().then((other) => api(other.email, 'POST', `/pt-appointments/${appointmentId}/cancel`).its('status').should('eq', 404));
      api(PT.ha.email, 'POST', `/pt-appointments/${appointmentId}/cancel`).its('status').should('eq', 404);
      api(STAFF.receptionist2, 'POST', `/pt-appointments/${appointmentId}/cancel`).its('status').should('eq', 403);
      appointmentRow(appointmentId).its('status').should('eq', 'Booked');
    });
  });
});
