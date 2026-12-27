// UC 2.47 Create a PT booking request when no PT is free; members, Branch Managers and the Admin close requests.
// Requests use days from D+31, where the demo seed and the other specs leave no PT working; requestDay() checks it.
// Source test cases: docs/test/FITLife_S4-06B_Test_Cases.xlsx (TC-UC2.47-xx).
import { PT, COACH, freshCoach, STAFF, BRANCH, SEED_MEMBER, day, shown, startOf, visitAs, api, sql, newMember, newPt, freeSlot, toast, confirmModal, requestDay, retireTestSchedules, sendRequest, requestStatus } from './pt';

const BOOK = '/pages/member/book-pt.html';
const MANAGE = '/pages/management/booking-requests.html';
const SLOT = 15; // 20:00 - 21:00

function openDay(member, branchId, date) {
  visitAs(member.email, BOOK);
  cy.get('#branch-select').select(String(branchId));
  cy.get('#date-input').invoke('val', date).trigger('change');
  cy.get('#slots-meta').should('contain', shown(date));
  cy.get('#slots').should('have.attr', 'aria-busy', 'false');
}

const tile = (timeSlotId) => cy.contains('#slots .pt-slot', new RegExp(`^${startOf(timeSlotId)}`));
const requestRow = (date) => cy.contains('#requests tr', shown(date));

describe('UC 2.47 Create PT booking request', () => {
  before(() => retireTestSchedules());
  freshCoach();

  beforeEach(() => {
    cy.setLanguage('en');
  });

  it('ST-UC2.47-01 (TC-UC2.47-01) the member asks for a slot where no PT is free', () => {
    newMember().then((m) => {
      requestDay(2, SLOT, 31).then((date) => {
        openDay(m, 2, date);
        tile(SLOT).should('be.disabled').and('contain', 'No PT left');
        cy.get('#request-panel').should('be.visible');
        cy.contains('#request-slots button', startOf(SLOT)).click();
        toast(`at ${startOf(SLOT)}. You will get an email when a PT becomes free.`);
        tile(SLOT).should('contain', 'Requested');
        cy.contains('#request-slots button', startOf(SLOT)).should('not.exist');
        requestRow(date).should('contain', BRANCH[2]).and('contain', startOf(SLOT)).and('contain', 'Pending');
        cy.get('#limits').should('contain', '1/1');
        sql(
          `SELECT r.Status AS status, r.BranchID AS branchId, r.TimeSlotID AS timeSlotId FROM dbo.BOOKING_REQUEST r
            WHERE r.PurchasedPackageID = @pp AND r.RequestedDate = @date`,
          { pp: m.purchasedPackageId, date },
        ).should('deep.equal', [{ status: 'Pending', branchId: 2, timeSlotId: SLOT }]);
      });
    });
  });

  it('ST-UC2.47-02 (TC-UC2.47-02) a request for one branch is seen by that branch; a request for any branch by every branch', () => {
    newMember().then((m) => {
      requestDay(1, SLOT, 35).then((date) => {
        sendRequest(m, date, SLOT, 1).then((res) => {
          expect(res.status).to.eq(201);
          expect(res.body.data.branch.branchId).to.eq(1);
          const id = res.body.data.requestId;
          api(STAFF.manager1, 'GET', `/pt-booking-requests?from=${date}&to=${date}&pageSize=100`).its('body.data').should((rows) => expect(rows.map((r) => r.requestId)).to.include(id));
          api(STAFF.manager2, 'GET', `/pt-booking-requests?from=${date}&to=${date}&pageSize=100`).its('body.data').should((rows) => expect(rows.map((r) => r.requestId)).to.not.include(id));
        });
      });
      requestDay(null, SLOT, 42).then((date) => {
        sendRequest(m, date, SLOT).then((res) => {
          expect(res.status).to.eq(201);
          expect(res.body.data.branch).to.be.null;
          const id = res.body.data.requestId;
          [STAFF.manager1, STAFF.manager2].forEach((manager) =>
            api(manager, 'GET', `/pt-booking-requests?from=${date}&to=${date}&pageSize=100`).its('body.data').should((rows) => expect(rows.map((r) => r.requestId)).to.include(id)),
          );
          visitAs(m.email, BOOK);
          requestRow(date).should('contain', 'All branches');
        });
      });
    });
  });

  it('ST-UC2.47-03 (TC-UC2.47-03) no request is taken when a PT is free: the member books instead', () => {
    newMember().then((m) => {
      freeSlot(COACH, 1, 10).then((slot) => {
        sendRequest(m, slot.date, slot.timeSlotId, 2).then((res) => {
          expect(res.status).to.eq(409);
          expect(res.body.error.code).to.eq('PT_SLOT_AVAILABLE');
          expect(res.body.error.message).to.eq('A trainer is free in this time slot: book it instead.');
        });
        openDay(m, 2, slot.date);
        tile(slot.timeSlotId).should('not.be.disabled').and('contain', 'available');
        cy.get('#request-slots').should('not.contain', startOf(slot.timeSlotId));
        sql('SELECT COUNT(*) AS n FROM dbo.BOOKING_REQUEST WHERE PurchasedPackageID = @pp', { pp: m.purchasedPackageId }).its('0.n').should('eq', 0);
      });
    });
  });

  it('ST-UC2.47-04 (TC-UC2.47-04) a duplicate request and a second request on the same day are refused', () => {
    newMember().then((m) => {
      requestDay(2, SLOT, 50).then((date) => {
        sendRequest(m, date, SLOT, 2).its('status').should('eq', 201);
        sendRequest(m, date, SLOT, 2).then((res) => {
          expect(res.status).to.eq(409);
          expect(res.body.error.code).to.eq('DUPLICATE_REQUEST');
        });
        sendRequest(m, date, SLOT - 1, 2).then((res) => {
          expect(res.status).to.eq(409);
          expect(res.body.error.code).to.eq('DAILY_LIMIT_REACHED');
        });
        // The screen says why and disables the other request buttons of the day.
        openDay(m, 2, date);
        cy.get('#limits').should('contain', '1/1');
        cy.get('#summary-alert-text').should('contain', 'The package already has a session or request on this day.');
        cy.get('#request-slots button').should('have.length.greaterThan', 0).each((b) => expect(b).to.be.disabled);
        sql("SELECT COUNT(*) AS n FROM dbo.BOOKING_REQUEST WHERE PurchasedPackageID = @pp AND Status = 'Pending'", { pp: m.purchasedPackageId }).its('0.n').should('eq', 1);
      });
    });
  });

  it('ST-UC2.47-05 (TC-UC2.47-05) an invalid package or a started time slot is refused', () => {
    requestDay(2, SLOT, 55).then((date) => {
      // The seed member has an expired PT package (PP1) and a Gym package (PP4).
      api(SEED_MEMBER.email, 'POST', '/pt-booking-requests', { purchasedPackageId: 1, requestedDate: date, timeSlotId: SLOT, branchId: 2 }).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('PACKAGE_NOT_VALID');
      });
      api(SEED_MEMBER.email, 'POST', '/pt-booking-requests', { purchasedPackageId: 4, requestedDate: date, timeSlotId: SLOT, branchId: 2 }).its('body.error.code').should('eq', 'NOT_A_PT_PACKAGE');
      newMember().then((m) => {
        // Yesterday's slot has started; another member's package is not found.
        sendRequest(m, day(-1), SLOT, 2).then((res) => {
          expect(res.status).to.eq(409);
          expect(res.body.error.code).to.eq('SLOT_ALREADY_STARTED');
        });
        api(m.email, 'POST', '/pt-booking-requests', { purchasedPackageId: 1, requestedDate: date, timeSlotId: SLOT }).its('status').should('eq', 404);
        api(m.email, 'POST', '/pt-booking-requests', { purchasedPackageId: m.purchasedPackageId, requestedDate: date, timeSlotId: 17 }).its('status').should('be.oneOf', [404, 422]);
        api(m.email, 'POST', '/pt-booking-requests', { purchasedPackageId: m.purchasedPackageId, timeSlotId: SLOT }).its('status').should('eq', 422);
      });
    });
  });

  it('ST-UC2.47-06 (TC-UC2.47-06) the member closes their request', () => {
    newMember().then((m) => {
      requestDay(2, SLOT, 60).then((date) => {
        sendRequest(m, date, SLOT, 2).then((res) => {
          const id = res.body.data.requestId;
          visitAs(m.email, BOOK);
          requestRow(date).contains('button', 'Close').click();
          toast('Request closed.');
          requestRow(date).should('contain', 'Closed').contains('button', 'Close').should('not.exist');
          requestStatus(id).should('eq', 'Closed');
          api(m.email, 'POST', `/pt-booking-requests/${id}/close`).then((again) => {
            expect(again.status).to.eq(409);
            expect(again.body.error.code).to.eq('REQUEST_STATE_INVALID');
          });
        });
      });
    });
  });

  it('ST-UC2.47-07 (TC-UC2.47-07) booking the requested slot closes the request', () => {
    newMember().then((m) => {
      requestDay(2, SLOT, 65).then((date) => {
        sendRequest(m, date, SLOT, 2).then((res) => {
          const id = res.body.data.requestId;
          // A new PT of the branch starts working that evening: the slot becomes free.
          newPt({ branchId: 2 }).then((pt) => {
            sql(
              `INSERT INTO dbo.WORK_SCHEDULE (EmployeeID, ShiftID, WorkDate, Status) VALUES (@id, 3, @date, 'Scheduled');
               SELECT CAST(SCOPE_IDENTITY() AS INT) AS ws;`,
              { id: pt.id, date },
            ).then((rows) => {
              api(m.email, 'POST', '/pt-appointments', { purchasedPackageId: m.purchasedPackageId, workScheduleId: rows[0].ws, timeSlotId: SLOT }).its('status').should('eq', 201);
              requestStatus(id).should('eq', 'Closed');
              visitAs(m.email, BOOK);
              requestRow(date).should('contain', 'Closed');
            });
          });
        });
      });
    });
  });

  it('ST-UC2.47-08 (TC-UC2.47-08) the Branch Manager closes selected requests and sees expired ones', () => {
    newMember({ name: 'Yeu cau mo' }).then((open) => {
      newMember({ name: 'Yeu cau het han' }).then((old) => {
        requestDay(1, SLOT, 70).then((date) => {
          sendRequest(open, date, SLOT, 1).then((res) => {
            const id = res.body.data.requestId;
            // A Pending request of yesterday: its slot has started (shown as expired, still stored Pending).
            sql(
              `INSERT INTO dbo.BOOKING_REQUEST (PurchasedPackageID, TimeSlotID, BranchID, RequestedDate, CreatedAt, Status)
               VALUES (@pp, @slot, 1, @date, DATEADD(DAY, -2, GETDATE()), 'Pending'); SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;`,
              { pp: old.purchasedPackageId, slot: SLOT, date: day(-1) },
            ).then((rows) => {
              const expiredId = rows[0].id;
              visitAs(STAFF.manager1, MANAGE);
              cy.contains('#requests tr', old.fullName).should('contain', 'Expired');
              cy.get('#counts').should('not.contain', old.fullName);
              cy.get('#f-to').invoke('val', date).trigger('change');
              cy.contains('#requests tr', open.fullName).should('contain', 'Pending').find('input[type="checkbox"]').check();
              cy.get('#close-selected').should('not.be.disabled').click();
              cy.get('dialog.modal[open]').should('contain', 'Close 1 selected request(s)?');
              confirmModal();
              toast('1 request(s) closed.');
              // The list shows Pending requests by default: the closed one leaves it and is found under "All".
              cy.get('#requests').should('not.contain', open.fullName);
              cy.get('#f-status').select('All');
              cy.contains('#requests tr', open.fullName).should('contain', 'Closed').find('input[type="checkbox"]').should('not.exist');
              requestStatus(id).should('eq', 'Closed');
              requestStatus(expiredId).should('eq', 'Pending');
            });
          });
        });
      });
    });
  });

  it('ST-UC2.47-09 (TC-UC2.47-09) requests are created by members only and stay in the scope of each role', () => {
    newMember().then((m) => {
      requestDay(1, SLOT, 75).then((date) => {
        const body = { purchasedPackageId: m.purchasedPackageId, requestedDate: date, timeSlotId: SLOT, branchId: 1 };
        [COACH.email, STAFF.receptionist1, STAFF.manager1, STAFF.admin].forEach((email) => api(email, 'POST', '/pt-booking-requests', body).its('status').should('eq', 403));
        api(null, 'POST', '/pt-booking-requests', body).its('status').should('eq', 401);
        sendRequest(m, date, SLOT, 1).then((res) => {
          const id = res.body.data.requestId;
          newMember().then((other) => {
            api(other.email, 'GET', '/pt-booking-requests?pageSize=100').its('body.data').should('have.length', 0);
            api(other.email, 'POST', `/pt-booking-requests/${id}/close`).its('status').should('eq', 404);
          });
          api(STAFF.manager2, 'POST', `/pt-booking-requests/${id}/close`).its('status').should('eq', 404);
          api(COACH.email, 'GET', '/pt-booking-requests').its('status').should('eq', 403);
          requestStatus(id).should('eq', 'Pending');
          api(STAFF.admin, 'POST', `/pt-booking-requests/${id}/close`).its('status').should('eq', 200);
          requestStatus(id).should('eq', 'Closed');
        });
      });
    });
  });
});
