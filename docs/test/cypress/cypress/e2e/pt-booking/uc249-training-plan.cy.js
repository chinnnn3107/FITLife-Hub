// UC 2.49 Upload the training plan: one PDF of at most 10 MB, by a PT who taught the package or whose assessment
// session with it has started; the member and the PTs teaching the package open it.
// TC-UC2.49-07 (file storage unavailable) needs a broken upload folder on the server: not automated.
// Source test cases: docs/test/FITLife_S4-06B_Test_Cases.xlsx (TC-UC2.49-xx).
import { PT, COACH, freshCoach, STAFF, SEED_MEMBER, visitAs, api, newMember, newPt, appointment, pastSlot, freeSlot, remaining, toast, confirmModal, uploadPlan, pdfOfSize } from './pt';

const SESSIONS = '/pages/staff/sessions.html';
const PLAN = { fixture: 'pt-booking/training-plan.pdf', name: 'training-plan.pdf' };
const MB10 = 10 * 1024 * 1024;

// A member without a plan whose assessment session with the trainer has ended (still Booked).
function afterAssessment(trainer) {
  return newMember({ plan: false }).then((m) =>
    pastSlot(trainer).then((s) => appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: trainer.id, date: s.date, timeSlotId: s.timeSlotId }).then(() => m)),
  );
}

// A member with a plan and a completed session with the trainer.
function taught(trainer) {
  return newMember().then((m) =>
    pastSlot(trainer).then((s) => appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: trainer.id, date: s.date, timeSlotId: s.timeSlotId, outcome: 'Completed' }).then(() => m)),
  );
}

// The "Member training plans" card of the PT, the dialog opened from the member's row.
function openPlanDialog(pt, m, button) {
  visitAs(pt.email, SESSIONS);
  cy.contains('#plans tr', m.fullName).contains('button', button).click();
  cy.get('dialog.modal[open]').should('contain', m.fullName);
}

describe('UC 2.49 Upload training plan', () => {
  freshCoach();

  beforeEach(() => {
    cy.setLanguage('en');
  });

  it('ST-UC2.49-01 (TC-UC2.49-01) the PT uploads the plan after the assessment session and the member can open it', () => {
    afterAssessment(COACH).then((m) => {
      uploadPlan(COACH.email, m.purchasedPackageId, PLAN).then((res) => {
        expect(res.status).to.eq(200);
        expect(res.body.data.planUrl).to.eq(`/api/v1/purchased-packages/${m.purchasedPackageId}/training-plan/file`);
      });
      remaining(m.purchasedPackageId).its('planKey').should('match', /^plans\/[0-9a-f-]{36}\.pdf$/);
      api(m.email, 'GET', `/purchased-packages/${m.purchasedPackageId}/training-plan/file`).then((res) => {
        expect(res.status).to.eq(200);
        expect(res.headers['content-type']).to.contain('application/pdf');
        expect(res.body.slice(0, 5)).to.eq('%PDF-');
      });
      // The member's booking screen now says the plan is there.
      visitAs(m.email, '/pages/member/book-pt.html');
      cy.get('#plan-badge').should('contain', 'Plan uploaded');
    });
  });

  it('ST-UC2.49-02 (TC-UC2.49-02) a PT who taught the package replaces the plan from the training plans card', () => {
    newPt().then((pt) => {
      taught(pt).then((m) => {
        remaining(m.purchasedPackageId).its('planKey').then((before) => {
          openPlanDialog(pt, m, 'Replace');
          cy.get('dialog.modal[open]').should('contain', 'Current plan: available (the new file replaces it)');
          cy.get('dialog.modal[open] input[type="file"]').selectFile(`cypress/fixtures/${PLAN.fixture}`);
          confirmModal();
          toast('Training plan uploaded.');
          cy.contains('#plans tr', m.fullName).should('contain', 'Available');
          remaining(m.purchasedPackageId).its('planKey').should('not.eq', before).and('match', /^plans\/[0-9a-f-]{36}\.pdf$/);
        });
      });
    });
  });

  it('ST-UC2.49-03 (TC-UC2.49-03) a file that is not a PDF is refused', () => {
    newPt().then((pt) => {
      taught(pt).then((m) => {
        remaining(m.purchasedPackageId).its('planKey').then((before) => {
          uploadPlan(pt.email, m.purchasedPackageId, { text: 'not a pdf', type: 'text/plain', name: 'plan.txt' }).then((res) => {
            expect(res.status).to.eq(422);
            expect(res.body.error.code).to.eq('INVALID_FILE');
          });
          // A text file renamed to .pdf is still refused: the content must start with %PDF-.
          openPlanDialog(pt, m, 'Replace');
          cy.get('dialog.modal[open] input[type="file"]').selectFile({ contents: Cypress.Buffer.from('hello'), fileName: 'plan.pdf', mimeType: 'application/pdf' });
          confirmModal();
          cy.contains('.toast', 'Choose one PDF file of at most 10 MB.').should('be.visible');
          remaining(m.purchasedPackageId).its('planKey').should('eq', before);
        });
      });
    });
  });

  it('ST-UC2.49-04 (TC-UC2.49-04) exactly 10 MB is accepted, one byte more is refused', () => {
    newPt().then((pt) => {
      taught(pt).then((m) => {
        uploadPlan(pt.email, m.purchasedPackageId, { size: MB10 }).its('status').should('eq', 200);
        remaining(m.purchasedPackageId).its('planKey').then((accepted) => {
          uploadPlan(pt.email, m.purchasedPackageId, { size: MB10 + 1 }).then((res) => {
            expect(res.status).to.eq(422);
            expect(res.body.error.code).to.eq('INVALID_FILE');
          });
          openPlanDialog(pt, m, 'Replace');
          cy.get('dialog.modal[open] input[type="file"]').selectFile({ contents: pdfOfSize(MB10 + 1), fileName: 'big.pdf', mimeType: 'application/pdf' });
          confirmModal();
          cy.contains('.toast', 'Choose one PDF file of at most 10 MB.').should('be.visible');
          remaining(m.purchasedPackageId).its('planKey').should('eq', accepted);
        });
      });
    });
  });

  it('ST-UC2.49-05 (TC-UC2.49-05) a PT who has not taught the package, or whose assessment has not started, may not upload', () => {
    afterAssessment(COACH).then((m) => {
      uploadPlan(PT.ha.email, m.purchasedPackageId, PLAN).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('PLAN_UPLOAD_NOT_ALLOWED');
      });
      remaining(m.purchasedPackageId).its('planKey').should('be.null');
    });
    newMember({ plan: false }).then((m) => {
      freeSlot(COACH, 1, 10).then((s) => {
        appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH.id, date: s.date, timeSlotId: s.timeSlotId });
        uploadPlan(COACH.email, m.purchasedPackageId, PLAN).its('body.error.code').should('eq', 'PLAN_UPLOAD_NOT_ALLOWED');
        remaining(m.purchasedPackageId).its('planKey').should('be.null');
      });
    });
  });

  it('ST-UC2.49-06 (TC-UC2.49-06) a package that is not a PT package, or does not exist, has no plan', () => {
    // PP4 is the Gym package of the seed member.
    uploadPlan(COACH.email, 4, PLAN).then((res) => {
      expect(res.status).to.eq(409);
      expect(res.body.error.code).to.eq('NOT_A_PT_PACKAGE');
    });
    api(SEED_MEMBER.email, 'GET', '/purchased-packages/4/training-plan').its('body.error.code').should('eq', 'NOT_A_PT_PACKAGE');
    uploadPlan(COACH.email, 999999, PLAN).its('status').should('eq', 404);
  });

  it('ST-UC2.49-07 (TC-UC2.49-08) only a PT uploads; the owner, the PT and the Admin read; others are refused', () => {
    taught(COACH).then((m) => {
      uploadPlan(m.email, m.purchasedPackageId, PLAN).its('status').should('eq', 403);
      uploadPlan(STAFF.receptionist2, m.purchasedPackageId, PLAN).its('status').should('eq', 403);
      uploadPlan(STAFF.admin, m.purchasedPackageId, PLAN).its('status').should('eq', 403);
      uploadPlan(null, m.purchasedPackageId, PLAN).its('status').should('eq', 401);
      const read = `/purchased-packages/${m.purchasedPackageId}/training-plan`;
      api(m.email, 'GET', read).its('status').should('eq', 200);
      api(COACH.email, 'GET', read).its('status').should('eq', 200);
      api(STAFF.admin, 'GET', read).its('status').should('eq', 200);
      newMember().then((other) => api(other.email, 'GET', read).its('status').should('eq', 404));
      api(STAFF.receptionist2, 'GET', read).its('status').should('eq', 403);
      api(null, 'GET', `${read}/file`).its('status').should('eq', 401);
    });
  });
});
