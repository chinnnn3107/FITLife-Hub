// UC 2.48 Notify freed PT slot: a cancellation or a new PT work schedule frees a slot; the job (every minute)
// emails the members with a matching Pending booking request. Without SMTP_HOST the API logs each email, so the
// specs read the API output (README, section 3). Each scenario waits up to about two minutes for the job.
// TC-UC2.48-07 (the mail server fails, the slot is tried again) needs a failing SMTP server: not automated.
// Source test cases: docs/test/FITLife_S4-06B_Test_Cases.xlsx (TC-UC2.48-xx).
import { STAFF, day, offsetOf, shown, startOf, visitAs, api, sql, newMember, newPt, appointment, requestDay, retireTestSchedules, sendRequest, requestStatus, freedSlotEmails, waitForFreedSlotEmail } from './pt';

const SLOT = 14; // 19:00 - 20:00, in the evening shift (3) of the new PTs
const EVENING = 3;
const FAR = 145; // last day offset for the requests (the new PT packages are valid 149 more days)

// A day where no PT is free anywhere at SLOT (so every kind of request is allowed).
const quietDay = (from) => requestDay(null, SLOT, from, FAR);

// A new PT of branch 2 working the evening of the date (inserted: nothing is queued), booked at SLOT by a member.
// Yields { pt, owner, appointmentId, workScheduleId }.
function bookedSlot(date) {
  return newPt({ branchId: 2 }).then((pt) =>
    sql(
      `INSERT INTO dbo.WORK_SCHEDULE (EmployeeID, ShiftID, WorkDate, Status) VALUES (@id, @shift, @date, 'Scheduled');
       SELECT CAST(SCOPE_IDENTITY() AS INT) AS ws;`,
      { id: pt.id, shift: EVENING, date },
    ).then(([{ ws }]) =>
      newMember().then((owner) =>
        appointment({ purchasedPackageId: owner.purchasedPackageId, trainerId: pt.id, date, timeSlotId: SLOT }).then((a) => ({ pt, owner, appointmentId: a.appointmentId, workScheduleId: ws })),
      ),
    ),
  );
}

// The Branch Manager of branch 2 gives a new PT of the branch a work schedule (it queues every slot of the shift).
function newSchedule(date, shiftId = EVENING) {
  return newPt({ branchId: 2 }).then((pt) =>
    api(STAFF.manager2, 'POST', '/work-schedules', { employeeId: pt.id, workDate: date, shiftIds: [shiftId] }).then((res) => {
      expect(res.status, JSON.stringify(res.body)).to.eq(201);
      return pt;
    }),
  );
}

describe('UC 2.48 Notify freed PT slot', () => {
  before(() => retireTestSchedules());
  beforeEach(() => {
    cy.setLanguage('en');
  });

  it('ST-UC2.48-01 (TC-UC2.48-01) a cancellation emails the member who asked for the slot', () => {
    quietDay(80).then((date) => {
      bookedSlot(date).then(({ pt, owner, appointmentId }) => {
        newMember().then((waiting) => {
          sendRequest(waiting, date, SLOT, 2).then((req) => {
            expect(req.status).to.eq(201);
            api(owner.email, 'POST', `/pt-appointments/${appointmentId}/cancel`).its('status').should('eq', 200);
            waitForFreedSlotEmail(waiting.email);
            cy.task('serverLog').should('contain', pt.name);
            // The email does not book anything: the request stays Pending and the slot is free to book.
            requestStatus(req.body.data.requestId).should('eq', 'Pending');
            visitAs(waiting.email, '/pages/member/book-pt.html');
            cy.get('#package-left').should('contain', 'sessions left');
            cy.get('#branch-select option[value="2"]').should('exist');
            cy.get('#branch-select').select('2');
            cy.get('#date-input').invoke('val', date).trigger('change');
            cy.get('#slots-meta').should('contain', shown(date));
            cy.get('#slots', { timeout: 20000 }).should('have.attr', 'aria-busy', 'false');
            cy.contains('#slots .pt-slot', new RegExp(`^${startOf(SLOT)}`)).should('not.be.disabled').and('contain', '1 PT available');
          });
        });
      });
    });
  });

  it('ST-UC2.48-02 (TC-UC2.48-02) a new PT work schedule emails the members who asked for its slots', () => {
    quietDay(85).then((date) => {
      newMember().then((waiting) => {
        sendRequest(waiting, date, SLOT, 2).its('status').should('eq', 201);
        newSchedule(date).then((pt) => {
          waitForFreedSlotEmail(waiting.email);
          cy.task('serverLog').should('contain', pt.name);
        });
      });
    });
  });

  it('ST-UC2.48-03 (TC-UC2.48-03) only requests for the branch of the slot or for any branch are emailed', () => {
    quietDay(90).then((date) => {
      newMember().then((branch1) => {
        newMember().then((anyBranch) => {
          newMember().then((branch2) => {
            sendRequest(branch1, date, SLOT, 1).its('status').should('eq', 201);
            sendRequest(anyBranch, date, SLOT).its('status').should('eq', 201);
            sendRequest(branch2, date, SLOT, 2).its('status').should('eq', 201);
            newSchedule(date); // a PT of branch 2
            waitForFreedSlotEmail(branch2.email);
            waitForFreedSlotEmail(anyBranch.email).should('not.include', branch1.email);
          });
        });
      });
    });
  });

  it('ST-UC2.48-04 (TC-UC2.48-04) requests for another day or another time slot are not emailed', () => {
    quietDay(95).then((date) => {
      quietDay(offsetOf(date) + 1).then((otherDay) => {
        newMember().then((otherDate) => {
          newMember().then((otherSlot) => {
            newMember().then((marker) => {
              sendRequest(otherDate, otherDay, SLOT, 2).its('status').should('eq', 201);
              sendRequest(otherSlot, date, 11, 2).its('status').should('eq', 201); // 16:00, afternoon shift
              sendRequest(marker, date, SLOT, 2).its('status').should('eq', 201);
              newSchedule(date); // evening only: 17:00 to 22:00
              waitForFreedSlotEmail(marker.email).then((emails) => {
                expect(emails).to.not.include(otherDate.email);
                expect(emails).to.not.include(otherSlot.email);
              });
            });
          });
        });
      });
    });
  });

  it('ST-UC2.48-05 (TC-UC2.48-05) every waiting member is emailed and the first one to book gets the slot', () => {
    quietDay(100).then((date) => {
      bookedSlot(date).then(({ owner, appointmentId, workScheduleId }) => {
        newMember().then((first) => {
          newMember().then((second) => {
            sendRequest(first, date, SLOT, 2).then((r1) => {
              sendRequest(second, date, SLOT).then((r2) => {
                api(owner.email, 'POST', `/pt-appointments/${appointmentId}/cancel`).its('status').should('eq', 200);
                waitForFreedSlotEmail(first.email);
                waitForFreedSlotEmail(second.email);
                const body = (m) => ({ purchasedPackageId: m.purchasedPackageId, workScheduleId, timeSlotId: SLOT });
                api(first.email, 'POST', '/pt-appointments', body(first)).its('status').should('eq', 201);
                api(second.email, 'POST', '/pt-appointments', body(second)).then((res) => {
                  expect(res.status).to.eq(409);
                  expect(res.body.error.code).to.eq('PT_SLOT_TAKEN');
                });
                requestStatus(r1.body.data.requestId).should('eq', 'Closed');
                requestStatus(r2.body.data.requestId).should('eq', 'Pending');
              });
            });
          });
        });
      });
    });
  });

  it('ST-UC2.48-06 (TC-UC2.48-06) closed requests and slots that have started are not emailed', function () {
    if (new Date().getHours() < 6) this.skip(); // the first slot of today (06:00) has not started yet
    quietDay(105).then((date) => {
      newMember().then((closed) => {
        newMember().then((started) => {
          newMember().then((marker) => {
            sendRequest(closed, date, SLOT, 2).then((res) => {
              api(closed.email, 'POST', `/pt-booking-requests/${res.body.data.requestId}/close`).its('status').should('eq', 200);
            });
            // A Pending request for 06:00 today (started): stored before the slot, as if the member asked earlier.
            sql(
              `INSERT INTO dbo.BOOKING_REQUEST (PurchasedPackageID, TimeSlotID, BranchID, RequestedDate, CreatedAt, Status)
               VALUES (@pp, 1, 2, CAST(GETDATE() AS DATE), DATEADD(DAY, -1, GETDATE()), 'Pending')`,
              { pp: started.purchasedPackageId },
            );
            newSchedule(day(0), 1).then(() => {
              // Queued after the two above: once its email is out, they have been handled.
              sendRequest(marker, date, SLOT, 2).its('status').should('eq', 201);
              newSchedule(date);
              waitForFreedSlotEmail(marker.email).then((emails) => {
                expect(emails).to.not.include(closed.email);
                expect(emails).to.not.include(started.email);
              });
            });
          });
        });
      });
    });
  });
});
