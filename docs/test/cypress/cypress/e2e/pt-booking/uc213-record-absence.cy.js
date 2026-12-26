// UC 2.13 Record PT session absence (Receptionist of branch 1, PT Hà of branch 1).
// Source test cases: docs/test/FITLife_S4-06B_Test_Cases.xlsx (TC-UC2.13-xx).
import { PT, COACH1, freshCoach, STAFF, visitAs, api, newMember, appointment, freeSlot, pastSlot, appointmentRow, item, clickInItem, toast, confirmModal, cancelModal } from './pt';

const SESSIONS = '/pages/staff/sessions.html';

// A new member with one appointment with Hà whose slot has ended. Yields { m, slot, appointmentId }.
function startedWithHa(outcome = 'Booked') {
  return newMember().then((m) =>
    pastSlot(COACH1).then((slot) =>
      appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH1.id, date: slot.date, timeSlotId: slot.timeSlotId, outcome }).then((a) => ({ m, slot, appointmentId: a.appointmentId })),
    ),
  );
}

function openDay(email, date) {
  visitAs(email, SESSIONS);
  cy.get('#title').should('have.text', 'PT sessions of the branch');
  cy.get('#from').invoke('val', date).trigger('change');
  cy.get('#days').select('1');
}

function recordAbsence(memberName, party) {
  clickInItem(memberName, 'Record absence');
  cy.get('dialog.modal[open]').should('contain', memberName).find('select').select(party);
  confirmModal();
  toast('Absence recorded.');
}

describe('UC 2.13 Record PT session absence', () => {
  freshCoach();

  beforeEach(() => {
    cy.setLanguage('en');
  });

  it('ST-UC2.13-01 (TC-UC2.13-01) the member did not come: no-show, the session is lost and no commission', () => {
    startedWithHa().then(({ m, slot, appointmentId }) => {
      openDay(STAFF.receptionist1, slot.date);
      item(m.fullName).should('contain', `PT ${COACH1.name}`).and('contain', 'Booked');
      recordAbsence(m.fullName, 'MEMBER');
      item(m.fullName).should('contain', 'No-show').contains('button', 'Record absence').should('not.exist');
      appointmentRow(appointmentId).should((row) => {
        expect(row.status).to.eq('NoShow');
        expect(row.remaining).to.eq(9);
        expect(row.commission).to.be.null;
        expect(row.rating).to.be.null;
      });
    });
  });

  it('ST-UC2.13-02 (TC-UC2.13-02) the PT did not come: cancelled by the receptionist and the session returns', () => {
    startedWithHa().then(({ m, slot, appointmentId }) => {
      openDay(STAFF.receptionist1, slot.date);
      recordAbsence(m.fullName, 'PT');
      item(m.fullName).should('contain', 'Cancelled').and('contain', 'Cancelled by Receptionist');
      appointmentRow(appointmentId).should((row) => {
        expect(row.status).to.eq('Cancelled');
        expect(row.cancelledBy).to.eq('Receptionist');
        expect(row.remaining).to.eq(10);
        expect(row.commission).to.be.null;
      });
    });
  });

  it('ST-UC2.13-03 (TC-UC2.13-03) a session that has not started cannot be marked absent', () => {
    newMember().then((m) => {
      freeSlot(COACH1, 1, 10).then((slot) => {
        appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH1.id, date: slot.date, timeSlotId: slot.timeSlotId }).then(({ appointmentId }) => {
          openDay(STAFF.receptionist1, slot.date);
          item(m.fullName).should('contain', 'Booked').contains('button', 'Record absence').should('not.exist');
          api(STAFF.receptionist1, 'POST', `/pt-appointments/${appointmentId}/absence`, { absentParty: 'MEMBER' }).then((res) => {
            expect(res.status).to.eq(409);
            expect(res.body.error.code).to.eq('APPOINTMENT_NOT_STARTED');
          });
          appointmentRow(appointmentId).its('status').should('eq', 'Booked');
        });
      });
    });
  });

  it('ST-UC2.13-04 (TC-UC2.13-04) a completed session cannot be marked absent', () => {
    startedWithHa('Completed').then(({ m, slot, appointmentId }) => {
      openDay(STAFF.receptionist1, slot.date);
      item(m.fullName).should('contain', 'Completed').contains('button', 'Record absence').should('not.exist');
      api(STAFF.receptionist1, 'POST', `/pt-appointments/${appointmentId}/absence`, { absentParty: 'PT' }).its('body.error.code').should('eq', 'APPOINTMENT_STATE_INVALID');
      appointmentRow(appointmentId).its('status').should('eq', 'Completed');
    });
  });

  it('ST-UC2.13-05 (TC-UC2.13-05) closing the dialog records nothing', () => {
    startedWithHa().then(({ m, slot, appointmentId }) => {
      cy.intercept('POST', '**/api/v1/pt-appointments/*/absence').as('absence');
      openDay(STAFF.receptionist1, slot.date);
      clickInItem(m.fullName, 'Record absence');
      cy.get('dialog.modal[open] select').select('MEMBER');
      cancelModal();
      item(m.fullName).should('contain', 'Booked').contains('button', 'Record absence').should('exist');
      cy.get('@absence.all').should('have.length', 0);
      appointmentRow(appointmentId).should((row) => {
        expect(row.status).to.eq('Booked');
        expect(row.remaining).to.eq(9);
      });
    });
  });

  it('ST-UC2.13-06 (TC-UC2.13-06) a receptionist of another branch, a member or a PT cannot record the absence', () => {
    startedWithHa().then(({ m, slot, appointmentId }) => {
      // The receptionist of branch 2 does not see the session of branch 1.
      openDay(STAFF.receptionist2, slot.date);
      cy.get('#list').should('not.contain', m.fullName);
      api(STAFF.receptionist2, 'POST', `/pt-appointments/${appointmentId}/absence`, { absentParty: 'MEMBER' }).then((res) => {
        expect(res.status).to.eq(403);
        expect(res.body.error.code).to.eq('BRANCH_SCOPE_VIOLATION');
      });
      api(m.email, 'POST', `/pt-appointments/${appointmentId}/absence`, { absentParty: 'MEMBER' }).its('status').should('eq', 403);
      api(PT.ha.email, 'POST', `/pt-appointments/${appointmentId}/absence`, { absentParty: 'MEMBER' }).its('status').should('eq', 403);
      api(null, 'POST', `/pt-appointments/${appointmentId}/absence`, { absentParty: 'MEMBER' }).its('status').should('eq', 401);
      appointmentRow(appointmentId).its('status').should('eq', 'Booked');
    });
  });
});
