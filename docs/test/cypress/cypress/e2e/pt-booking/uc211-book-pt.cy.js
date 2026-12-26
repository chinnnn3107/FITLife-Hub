// UC 2.11 Book PT session (demo flow). Source test cases: docs/test/FITLife_S4-06B_Test_Cases.xlsx (TC-UC2.11-xx).
// Each scenario makes a new member with a new PT package; slots are chosen from the free slots of today's data.
import { PT, COACH, COACH1, freshCoach, STAFF, BRANCH, day, offsetOf, nextMondayOffset, shown, startOf, visitAs, api, newMember, newPt, appointment, freeSlot, remaining, sql, toast } from './pt';

const PAGE = '/pages/member/book-pt.html';

// The time slot tile that starts at the slot ("16:00 – 17:00" must not match 17:00).
const tile = (timeSlotId) => cy.contains('#slots .pt-slot', new RegExp(`^${startOf(timeSlotId)}`));

// Branch, then day, then the time slot of the booking screen.
function choose(branchId, date, timeSlotId) {
  cy.get('#branch-select').select(String(branchId));
  cy.get('#date-input').invoke('val', date).trigger('change');
  cy.get('#slots-meta').should('contain', shown(date));
  cy.get('#slots').should('have.attr', 'aria-busy', 'false');
  if (timeSlotId) tile(timeSlotId).click();
}

/** Picks the PT in the card "Choose a matching PT". */
function pickTrainer(name) {
  cy.contains('#trainers button.pt-trainer', name).click();
  cy.contains('#trainers button.pt-trainer', name).should('have.attr', 'aria-pressed', 'true');
}

/**
 * New members book the slot with every PT of the branch free then, but the one of except (a trainer id).
 * Earlier runs left more PTs at branch 2, so this makes the slot's free PTs known. Yields the trainer ids.
 */
function takeSlot(branchId, slot, except = null) {
  return cy.task('freeSlots', { branchId, from: slot.date, to: slot.date }).then((rows) => {
    const free = rows.filter((r) => r.timeSlotId === slot.timeSlotId && r.trainerId !== except);
    free.forEach((r) =>
      newMember().then((other) => appointment({ purchasedPackageId: other.purchasedPackageId, trainerId: r.trainerId, date: slot.date, timeSlotId: slot.timeSlotId })),
    );
    return cy.wrap(free.map((r) => r.trainerId));
  });
}

describe('UC 2.11 Book PT session', () => {
  freshCoach();

  beforeEach(() => {
    cy.setLanguage('en');
  });

  it('ST-UC2.11-01 (TC-UC2.11-01) a member books a free slot and the package loses one session', () => {
    newMember().then((m) => {
      freeSlot(COACH, 1, 6).then((slot) => {
        takeSlot(2, slot, COACH.id); // the coach is the only free PT of the slot
        cy.intercept('POST', '**/api/v1/pt-appointments').as('book');
        visitAs(m.email, PAGE);
        cy.get('#package-left').should('have.text', '10 sessions left');
        cy.get('#plan-badge').should('contain', 'Plan uploaded');
        choose(COACH.branchId, slot.date, slot.timeSlotId);
        pickTrainer(COACH.name);
        cy.get('#summary').should('contain', COACH.name).and('contain', BRANCH[2]).and('contain', shown(slot.date)).and('contain', '9 sessions');
        cy.get('#confirm-btn').should('be.enabled').click();
        cy.wait('@book').its('response.statusCode').should('eq', 201);
        toast(`at ${startOf(slot.timeSlotId)} with ${COACH.name}`).should('contain', shown(slot.date));
        cy.get('#package-left').should('have.text', '9 sessions left');
        tile(slot.timeSlotId).should('be.disabled').and('contain', 'No PT left');
        remaining(m.purchasedPackageId).its('n').should('eq', 9);
        sql(`SELECT Status AS status FROM dbo.PT_APPOINTMENT WHERE PurchasedPackageID = @id`, { id: m.purchasedPackageId }).should('deep.equal', [{ status: 'Booked' }]);
      });
    });
  });

  it('ST-UC2.11-02 (TC-UC2.11-02) only the free slots of working PTs of the chosen branch are offered', () => {
    freeSlot(COACH, 1, 6).then((slot) => {
      // Other members take the slot with every PT of branch 2 free then, so no PT is left at branch 2.
      takeSlot(2, slot);
      // A free slot of a PT of branch 1 on the same day (a new PT: the seed PTs' days fill up over the runs).
      newPt({ branchId: 1 }).then((pt1) => freeSlot(pt1, offsetOf(slot.date), offsetOf(slot.date)).then((haSlot) => {
        newMember().then((m) => {
          visitAs(m.email, PAGE);
          choose(2, slot.date);
          cy.get('#slots-meta').should('contain', BRANCH[2]).and('contain', shown(slot.date));
          tile(slot.timeSlotId).should('be.disabled').and('contain', 'No PT left');
          // Branch 1 lists only its own PTs, not the coach of branch 2.
          cy.get('#branch-select').select('1');
          cy.get('#slots-meta').should('contain', BRANCH[1]);
          tile(haSlot.timeSlotId).should('be.enabled').and('contain', 'available').click();
          cy.get('#trainers').should('contain', pt1.name).and('contain', BRANCH[1]).and('not.contain', COACH.name);
        });
      }));
    });
  });

  it('ST-UC2.11-03 (TC-UC2.11-03) a package with no sessions left cannot book', () => {
    newMember({ remainingSessions: 0 }).then((m) => {
      visitAs(m.email, PAGE);
      cy.get('#no-package').should('be.visible').and('contain', 'Your PT package has no sessions left');
      cy.get('#booking').should('not.be.visible');
      freeSlot(COACH, 1, 6).then((slot) => {
        api(m.email, 'POST', '/pt-appointments', { purchasedPackageId: m.purchasedPackageId, workScheduleId: slot.workScheduleId, timeSlotId: slot.timeSlotId }).then((res) => {
          expect(res.status).to.eq(409);
          expect(res.body.error.code).to.eq('NO_SESSIONS_LEFT');
        });
      });
      remaining(m.purchasedPackageId).its('n').should('eq', 0);
    });
  });

  it('ST-UC2.11-04 (TC-UC2.11-04) an expired package is not offered and is refused by the API', () => {
    newMember({ issuedDaysAgo: 200 }).then((m) => {
      visitAs(m.email, PAGE);
      cy.get('#no-package').should('be.visible').and('contain', 'You have no PT package');
      api(m.email, 'GET', `/purchased-packages/${m.purchasedPackageId}/available-slots?date=${day(1)}`).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('PACKAGE_NOT_VALID');
      });
    });
  });

  it('ST-UC2.11-05 (TC-UC2.11-05) two members confirm the same slot: the second one is refused and sees the slot taken', () => {
    newMember().then((m) => {
      freeSlot(COACH, 1, 6).then((slot) => {
        takeSlot(2, slot, COACH.id); // the coach is the only free PT of the slot
        visitAs(m.email, PAGE);
        choose(2, slot.date, slot.timeSlotId);
        pickTrainer(COACH.name);
        cy.get('#summary').should('contain', COACH.name);
        // Another member confirms the same slot first.
        newMember().then((first) => appointment({ purchasedPackageId: first.purchasedPackageId, trainerId: COACH.id, date: slot.date, timeSlotId: slot.timeSlotId }));
        cy.get('#confirm-btn').click();
        toast('The trainer is already booked in this time slot.').should('have.class', 'toast--error');
        tile(slot.timeSlotId).should('be.disabled').and('contain', 'No PT left');
        cy.get('#package-left').should('have.text', '10 sessions left');
        sql(
          `SELECT COUNT(*) AS n FROM dbo.PT_APPOINTMENT a JOIN dbo.WORK_SCHEDULE w ON w.WorkScheduleID = a.WorkScheduleID
            WHERE w.EmployeeID = @trainer AND w.WorkDate = @date AND a.TimeSlotID = @slot AND a.Status <> 'Cancelled'`,
          { trainer: COACH.id, date: slot.date, slot: slot.timeSlotId },
        ).its('0.n').should('eq', 1);
      });
    });
  });

  it('ST-UC2.11-06 (TC-UC2.11-06) the weekly limit of 3 blocks a fourth session in the same week', () => {
    const monday = nextMondayOffset();
    // A new PT of branch 1 has every slot of that week free, however often the specs ran before.
    newPt({ branchId: 1 }).then((pt) => {
      newMember().then((m) => {
        [0, 1, 2].forEach((i) =>
          freeSlot(pt, monday + i, monday + i).then((slot) =>
            appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: pt.id, date: slot.date, timeSlotId: slot.timeSlotId }),
          ),
        );
        visitAs(m.email, PAGE);
        choose(1, day(monday + 3));
        cy.get('#limits').should('contain', '3/3');
        cy.get('#summary-alert').should('be.visible').and('contain', 'already has 3 sessions or requests this week');
        cy.get('#confirm-btn').should('be.disabled');
        freeSlot(pt, monday + 3, monday + 3).then((slot) => {
          api(m.email, 'POST', '/pt-appointments', { purchasedPackageId: m.purchasedPackageId, workScheduleId: slot.workScheduleId, timeSlotId: slot.timeSlotId }).its('body.error.code').should('eq', 'WEEKLY_LIMIT_REACHED');
        });
        remaining(m.purchasedPackageId).its('n').should('eq', 7);
      });
    });
  });

  it('ST-UC2.11-07 (TC-UC2.11-07) the daily limit of 1 blocks a second session on the same day', () => {
    newMember().then((m) => {
      freeSlot(COACH, 1, 6).then((slot) => {
        appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH.id, date: slot.date, timeSlotId: slot.timeSlotId });
        visitAs(m.email, PAGE);
        choose(2, slot.date);
        cy.get('#limits').should('contain', '1/1');
        cy.get('#summary-alert').should('be.visible').and('contain', 'already has a session or request on this day');
        cy.get('#confirm-btn').should('be.disabled');
        remaining(m.purchasedPackageId).its('n').should('eq', 9);
      });
    });
  });

  it('ST-UC2.11-08 (TC-UC2.11-08) without a training plan only the assessment session can be booked', () => {
    newMember({ plan: false }).then((m) => {
      // The assessment session, then a second booking on a later day, so the daily limit does not apply.
      freeSlot(COACH, 1, 10).then((first) => {
        appointment({ purchasedPackageId: m.purchasedPackageId, trainerId: COACH.id, date: first.date, timeSlotId: first.timeSlotId });
        freeSlot(COACH1, offsetOf(first.date) + 1, 20).then((slot) => {
          visitAs(m.email, PAGE);
          cy.get('#plan-badge').should('contain', 'No plan yet');
          choose(COACH1.branchId, slot.date, slot.timeSlotId);
          pickTrainer(COACH1.name);
          cy.get('#summary-alert').should('be.visible').and('contain', 'The package has no training plan yet');
          cy.get('#confirm-btn').should('be.disabled');
          api(m.email, 'POST', '/pt-appointments', { purchasedPackageId: m.purchasedPackageId, workScheduleId: slot.workScheduleId, timeSlotId: slot.timeSlotId }).its('body.error.code').should('eq', 'TRAINING_PLAN_REQUIRED');
        });
      });
    });
  });

  it('ST-UC2.11-09 (TC-UC2.11-13) only a member can book, and only with their own package', () => {
    newMember().then((m) => {
      freeSlot(COACH, 1, 6).then((slot) => {
        const body = { purchasedPackageId: m.purchasedPackageId, workScheduleId: slot.workScheduleId, timeSlotId: slot.timeSlotId };
        visitAs(STAFF.receptionist1, PAGE);
        cy.location('pathname').should('eq', '/pages/staff/home.html');
        api(null, 'POST', '/pt-appointments', body).its('status').should('eq', 401);
        api(STAFF.receptionist1, 'POST', '/pt-appointments', body).its('status').should('eq', 403);
        api(COACH.email, 'POST', '/pt-appointments', body).its('status').should('eq', 403);
        api(m.email, 'POST', '/pt-appointments', { purchasedPackageId: m.purchasedPackageId }).its('body.error.code').should('eq', 'VALIDATION_ERROR');
        newMember().then((other) => {
          api(other.email, 'POST', '/pt-appointments', body).its('status').should('eq', 404);
        });
        remaining(m.purchasedPackageId).its('n').should('eq', 10);
      });
    });
  });

  it('ST-UC2.11-10 (defect S5-24-03) the late answer of the day chosen before is ignored, and the day shown is the day booked', () => {
    newMember().then((m) => {
      freeSlot(COACH, 3, 3).then((old) => {
        freeSlot({ ...COACH, slots: [old.timeSlotId] }, 5, 5).then((slot) => {
          visitAs(m.email, PAGE);
          cy.get('#slots-meta').should('be.visible');
          cy.get('#branch-select').select('2');
          cy.get('#slots').should('have.attr', 'aria-busy', 'false');
          cy.intercept('GET', `**/available-slots?date=${old.date}*`, (req) => req.on('response', (res) => res.setDelay(3000))).as('oldDay');
          cy.intercept('GET', `**/available-slots?date=${slot.date}*`).as('newDay');
          cy.get('#date-input').invoke('val', old.date).trigger('change');
          cy.get('#date-input').invoke('val', slot.date).trigger('change');
          cy.wait(['@newDay', '@oldDay']);
          cy.get('#slots').should('have.attr', 'aria-busy', 'false');
          tile(slot.timeSlotId).click();
          pickTrainer(COACH.name);
          cy.get('#summary').should('contain', shown(slot.date));
          cy.get('#confirm-btn').click();
          toast(`at ${startOf(slot.timeSlotId)} with ${COACH.name}`).should('contain', shown(slot.date));
          sql(
            `SELECT CONVERT(CHAR(10), w.WorkDate, 23) AS date FROM dbo.PT_APPOINTMENT a JOIN dbo.WORK_SCHEDULE w ON w.WorkScheduleID = a.WorkScheduleID
              WHERE a.PurchasedPackageID = @id`,
            { id: m.purchasedPackageId },
          ).should('deep.equal', [{ date: slot.date }]);
        });
      });
    });
  });

  it('ST-UC2.11-11 (defect S5-24-03) choosing a branch while a day loads does not offer the slots of the day chosen before', () => {
    newMember().then((m) => {
      visitAs(m.email, PAGE);
      cy.get('#branch-select').select('2');
      cy.get('#slots').should('have.attr', 'aria-busy', 'false');
      cy.intercept('GET', `**/available-slots?date=${day(5)}*`, (req) => req.on('response', (res) => res.setDelay(3000))).as('newDay');
      cy.get('#date-input').invoke('val', day(5)).trigger('change');
      cy.get('#branch-select').select('1');
      cy.get('#slots-meta').should('contain', BRANCH[1]).and('contain', shown(day(5)));
      cy.get('#slots').should('have.attr', 'aria-busy', 'true').find('.pt-slot').should('not.exist');
      cy.get('#confirm-btn').should('be.disabled');
      cy.wait('@newDay');
      cy.get('#slots').should('have.attr', 'aria-busy', 'false').find('.pt-slot').should('exist');
    });
  });
});
