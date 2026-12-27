// UC 2.17 Confirm PT session completion. The sessions are taught by a new PT of branch 2 with a session commission
// of 200,000 (like PT Huy of the demo seed), so its session list stays short however often the specs ran.
// Source test cases: docs/test/FITLife_S4-06B_Test_Cases.xlsx (TC-UC2.17-xx).
import { PT, STAFF, visitAs, api, newMember, newPt, appointment, freeSlot, pastSlot, appointmentRow, remaining, item, clickInItem, toast, confirmModal, cancelModal } from './pt';

const SESSIONS = '/pages/staff/sessions.html';
const PLAN = 'cypress/fixtures/pt-booking/training-plan.pdf';
let coach; // set in before()

// A member's session with the trainer whose slot has ended (plan: the package has a training plan).
function endedSession(trainer = coach, { plan = true, outcome = 'Booked' } = {}) {
  return newMember({ plan }).then((m) =>
    pastSlot(trainer).then((slot) =>
      appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: trainer.id, date: slot.date, timeSlotId: slot.timeSlotId, outcome }).then((a) => ({ m, slot, appointmentId: a.appointmentId })),
    ),
  );
}

function openDay(email, date) {
  visitAs(email, SESSIONS);
  cy.get('#from').invoke('val', date).trigger('change');
  cy.get('#days').select('1');
}

describe('UC 2.17 Confirm PT session completion', () => {
  before(() => {
    newPt({ branchId: 2, commission: 200000 }).then((pt) => {
      coach = pt;
    });
  });

  beforeEach(() => {
    cy.setLanguage('en');
  });

  it('ST-UC2.17-01 (TC-UC2.17-01) the PT confirms an ended session with a note and the commission is stored', () => {
    const note = 'Leg day: squats 4x8, good form.';
    endedSession().then(({ m, slot, appointmentId }) => {
      openDay(coach.email, slot.date);
      item(m.fullName).should('contain', 'Booked');
      clickInItem(m.fullName, 'Confirm completion');
      cy.get('dialog.modal[open]').should('contain', m.fullName).and('contain', 'No earlier notes.').find('textarea').type(note);
      confirmModal();
      toast('Session confirmed as completed.');
      item(m.fullName).should('contain', 'Completed').and('contain', `Note: ${note}`).and('contain', 'Commission 200.000');
      appointmentRow(appointmentId).should((row) => {
        expect(row.status).to.eq('Completed');
        expect(row.commission).to.eq('200000'); // BIGINT is read as a string
        expect(row.note).to.eq(note);
        expect(row.remaining).to.eq(9);
      });
    });
  });

  it('ST-UC2.17-02 (TC-UC2.17-02) a session that has not ended cannot be confirmed', () => {
    newMember().then((m) => {
      freeSlot(coach, 1, 10).then((slot) => {
        appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: coach.id, date: slot.date, timeSlotId: slot.timeSlotId }).then(({ appointmentId }) => {
          openDay(coach.email, slot.date);
          item(m.fullName).should('contain', 'Can be confirmed after').contains('button', 'Confirm completion').should('not.exist');
          api(coach.email, 'POST', `/pt-appointments/${appointmentId}/complete`, {}).then((res) => {
            expect(res.status).to.eq(409);
            expect(res.body.error.code).to.eq('SESSION_NOT_ENDED');
          });
          appointmentRow(appointmentId).its('status').should('eq', 'Booked');
        });
      });
    });
  });

  it('ST-UC2.17-03 (TC-UC2.17-05) cancelling the dialog stores nothing', () => {
    endedSession().then(({ m, slot, appointmentId }) => {
      cy.intercept('POST', '**/api/v1/pt-appointments/*/complete').as('complete');
      openDay(coach.email, slot.date);
      clickInItem(m.fullName, 'Confirm completion');
      cy.get('dialog.modal[open] textarea').type('not saved');
      cancelModal();
      item(m.fullName).should('contain', 'Booked').contains('button', 'Confirm completion').should('exist');
      cy.get('@complete.all').should('have.length', 0);
      appointmentRow(appointmentId).should((row) => {
        expect(row.status).to.eq('Booked');
        expect(row.commission).to.be.null;
      });
    });
  });

  it('ST-UC2.17-04 (TC-UC2.17-07) the assessment session asks for the training plan before it is confirmed', () => {
    endedSession(coach, { plan: false }).then(({ m, slot, appointmentId }) => {
      openDay(coach.email, slot.date);
      clickInItem(m.fullName, 'Confirm completion');
      cy.get('dialog.modal[open]').should('contain', 'This is the assessment session: upload the training plan (PDF)');
      cy.get('dialog.modal[open] input[type="file"]').selectFile(PLAN);
      confirmModal();
      toast('Training plan uploaded.');
      toast('Session confirmed as completed.');
      item(m.fullName).should('contain', 'Completed');
      appointmentRow(appointmentId).should((row) => {
        expect(row.status).to.eq('Completed');
        expect(row.planKey).to.match(/^plans\/[0-9a-f-]{36}\.pdf$/);
      });
      // The plan is now offered in the "Member training plans" card.
      cy.contains('#plans tr', m.fullName).should('contain', 'Available').and('contain', 'Replace');
    });
  });

  it('ST-UC2.17-05 (TC-UC2.17-06) only the PT of the session can confirm it', () => {
    endedSession().then(({ m, appointmentId }) => {
      api(PT.ha.email, 'POST', `/pt-appointments/${appointmentId}/complete`, {}).its('status').should('eq', 404);
      api(m.email, 'POST', `/pt-appointments/${appointmentId}/complete`, {}).its('status').should('eq', 403);
      api(STAFF.receptionist2, 'POST', `/pt-appointments/${appointmentId}/complete`, {}).its('status').should('eq', 403);
      api(null, 'POST', `/pt-appointments/${appointmentId}/complete`, {}).its('status').should('eq', 401);
      appointmentRow(appointmentId).its('status').should('eq', 'Booked');
    });
  });

  it('ST-UC2.17-06 (TC-UC2.17-08, TC-UC2.17-03) a completed session is confirmed only once', () => {
    endedSession(coach, { outcome: 'Completed' }).then(({ m, slot, appointmentId }) => {
      openDay(coach.email, slot.date);
      item(m.fullName).should('contain', 'Completed').contains('button', 'Confirm completion').should('not.exist');
      api(coach.email, 'POST', `/pt-appointments/${appointmentId}/complete`, { note: 'again' }).its('body.error.code').should('eq', 'APPOINTMENT_STATE_INVALID');
      appointmentRow(appointmentId).should((row) => {
        expect(row.commission).to.eq('200000');
        expect(row.note).to.be.null;
      });
      remaining(m.purchasedPackageId).its('n').should('eq', 9);
    });
  });

  it('ST-UC2.17-07 (TC-UC2.17-04) a PT with a session commission of 0 completes the session with 0', () => {
    newPt({ commission: 0 }).then((pt) => {
      endedSession(pt).then(({ m, slot, appointmentId }) => {
        openDay(pt.email, slot.date);
        clickInItem(m.fullName, 'Confirm completion');
        confirmModal();
        toast('Session confirmed as completed.');
        item(m.fullName).should('contain', 'Completed').and('contain', 'Commission 0');
        appointmentRow(appointmentId).its('commission').should('eq', '0');
      });
    });
  });
});
