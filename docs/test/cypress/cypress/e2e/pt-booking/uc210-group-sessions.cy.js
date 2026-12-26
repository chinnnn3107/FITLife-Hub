// UC 2.10 Manage group sessions: the Branch Manager (or the Admin) creates, reassigns, cancels and completes them.
// Each scenario takes a date and time slot (D+2 to D+30) where no group session exists yet.
// Source test cases: docs/test/FITLife_S4-06B_Test_Cases.xlsx (TC-UC2.10-xx).
import { PT, STAFF, day, shown, startOf, visitAs, api, sql, toast, confirmModal } from './pt';

const PAGE = '/pages/management/group-classes.html';
const CHI = { id: 11, name: 'Huỳnh Mai Chi' }; // Instructor of branch 1 in the demo seed
const YOGA = 1; // group class "Hatha Yoga buổi sáng"
const GROUP_MEMBER = { memberId: 2, purchasedPackageId: 5 }; // seed member with a GroupClass package

// A date and time slot (06:00 to 21:00) without any group session, cancelled ones included (the list shows them
// too), from D+from on.
function freeGroupSlot(from = 2) {
  return sql(
    `SELECT CONVERT(CHAR(10), SessionDate, 23) AS date, TimeSlotID AS slot FROM dbo.GROUP_SESSION
      WHERE SessionDate BETWEEN @from AND @to`,
    { from: day(from), to: day(30) },
  ).then((taken) => {
    for (let offset = from; offset <= 30; offset += 1) {
      for (let slot = 2; slot <= 15; slot += 1) {
        if (!taken.some((t) => t.date === day(offset) && t.slot === slot)) return { date: day(offset), slot };
      }
    }
    throw new Error('No free date and time slot for a group session');
  });
}

const createBody = (s, instructorId = CHI.id, capacity = 20) => ({ groupClassId: YOGA, sessionDate: s.date, timeSlotId: s.slot, instructorId, capacity });

// Creates a session through the API as the Branch Manager of branch 1 (yields its id).
function created(s, instructorId = CHI.id) {
  return api(STAFF.manager1, 'POST', '/group-sessions', createBody(s, instructorId)).then((res) => {
    expect(res.status, JSON.stringify(res.body)).to.eq(201);
    return res.body.data.groupSessionId;
  });
}

const sessionRow = (s) => cy.get('#sessions tbody tr').filter(`:contains("${shown(s.date)}")`).filter(`:contains("${startOf(s.slot)} –")`);
const sessionStatus = (id) => sql('SELECT Status AS status, EmployeeID AS instructorId, Capacity AS capacity FROM dbo.GROUP_SESSION WHERE GroupSessionID = @id', { id }).then((r) => r[0]);
const newInstructor = () => cy.task('newEmployee', { role: 'Instructor', branchId: 1, name: 'Instructor test' });

describe('UC 2.10 Manage group sessions', () => {
  beforeEach(() => {
    cy.setLanguage('en');
  });

  it('ST-UC2.10-01 (TC-UC2.10-01) the Branch Manager creates a group session', () => {
    freeGroupSlot().then((s) => {
      visitAs(STAFF.manager1, PAGE);
      cy.get('#new-session').click();
      cy.get('dialog.modal[open]').within(() => {
        cy.get('[name="groupClassId"]').select(String(YOGA));
        cy.get('[name="sessionDate"]').invoke('val', s.date);
        cy.get('[name="timeSlotId"]').select(String(s.slot));
        cy.get('[name="instructorId"]').select(String(CHI.id));
        cy.get('[name="capacity"]').clear().type('20');
      });
      confirmModal();
      toast('Session created (Scheduled).');
      sessionRow(s).should('have.length', 1).and('contain', CHI.name).and('contain', '0 / 20').and('contain', 'Scheduled');
      sql(
        `SELECT Status AS status, Capacity AS capacity, EmployeeID AS instructorId FROM dbo.GROUP_SESSION
          WHERE SessionDate = @date AND TimeSlotID = @slot AND Status <> 'Cancelled'`,
        { date: s.date, slot: s.slot },
      ).should('deep.equal', [{ status: 'Scheduled', capacity: 20, instructorId: CHI.id }]);
    });
  });

  it('ST-UC2.10-02 (TC-UC2.10-02) a PT, an employee who left or an unknown employee cannot teach a group session', () => {
    freeGroupSlot().then((s) => {
      api(STAFF.manager1, 'POST', '/group-sessions', createBody(s, PT.ha.id)).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('INSTRUCTOR_NOT_ELIGIBLE');
      });
      api(STAFF.manager1, 'POST', '/group-sessions', createBody(s, 8)).its('body.error.code').should('eq', 'INSTRUCTOR_NOT_ELIGIBLE'); // Tùng left
      api(STAFF.manager1, 'POST', '/group-sessions', createBody(s, 999999)).its('status').should('be.oneOf', [404, 409]);
      sql("SELECT COUNT(*) AS n FROM dbo.GROUP_SESSION WHERE SessionDate = @date AND TimeSlotID = @slot AND Status <> 'Cancelled'", { date: s.date, slot: s.slot }).its('0.n').should('eq', 0);
    });
  });

  it('ST-UC2.10-03 (TC-UC2.10-03) an instructor teaches one session per date and time slot', () => {
    freeGroupSlot().then((s) => {
      created(s).then(() => {
        api(STAFF.manager1, 'POST', '/group-sessions', { ...createBody(s), groupClassId: 2 }).then((res) => {
          expect(res.status).to.eq(409);
          expect(res.body.error.code).to.eq('INSTRUCTOR_SLOT_TAKEN');
          expect(res.body.error.message).to.eq('The instructor already teaches in this time slot.');
        });
        sql("SELECT COUNT(*) AS n FROM dbo.GROUP_SESSION WHERE SessionDate = @date AND TimeSlotID = @slot AND Status <> 'Cancelled'", { date: s.date, slot: s.slot }).its('0.n').should('eq', 1);
      });
    });
  });

  it('ST-UC2.10-04 (TC-UC2.10-04) a started time slot and a capacity outside 1 to the branch maximum are refused', () => {
    freeGroupSlot().then((s) => {
      api(STAFF.manager1, 'POST', '/group-sessions', { ...createBody(s), sessionDate: day(-1) }).then((res) => {
        expect(res.status).to.eq(409);
        expect(res.body.error.code).to.eq('SLOT_ALREADY_STARTED');
      });
      sql('SELECT MaxCapacity AS max FROM dbo.BRANCH WHERE BranchID = 1').its('0.max').then((max) => {
        [0, -1, max + 1].forEach((capacity) => {
          api(STAFF.manager1, 'POST', '/group-sessions', createBody(s, CHI.id, capacity)).then((res) => {
            expect(res.status, `capacity ${capacity}`).to.eq(422);
            expect(res.body.error.code).to.eq('VALIDATION_ERROR');
          });
        });
        // The branch maximum itself is accepted.
        api(STAFF.manager1, 'POST', '/group-sessions', createBody(s, CHI.id, max)).then((res) => {
          expect(res.status).to.eq(201);
          sessionStatus(res.body.data.groupSessionId).its('capacity').should('eq', max);
        });
      });
    });
  });

  it('ST-UC2.10-05 (TC-UC2.10-05) the session is given to another instructor and keeps its registrations', () => {
    newInstructor().then((other) => {
      freeGroupSlot().then((s) => {
        created(s, other.id).then((id) => {
          sql('EXEC dbo.sp_RegisterGroupSession @MemberID = @m, @GroupSessionID = @id, @PurchasedPackageID = @pp', { m: GROUP_MEMBER.memberId, id, pp: GROUP_MEMBER.purchasedPackageId });
          visitAs(STAFF.manager1, PAGE);
          sessionRow(s).should('contain', other.name).contains('button', 'Reassign').click();
          cy.get('dialog.modal[open]').should('contain', other.name).find('[name="instructorId"]').select(String(CHI.id));
          confirmModal();
          toast(`Session given to ${CHI.name}.`);
          sessionRow(s).should('contain', CHI.name).and('contain', '1 / 20');
          sessionStatus(id).its('instructorId').should('eq', CHI.id);
          sql("SELECT COUNT(*) AS n FROM dbo.GROUP_PARTICIPATION WHERE GroupSessionID = @id AND Status <> 'Cancelled'", { id }).its('0.n').should('eq', 1);
          // The first instructor gets another class in that slot: giving the session back to them is refused.
          api(STAFF.manager1, 'POST', '/group-sessions', { ...createBody(s, other.id), groupClassId: 2 }).its('status').should('eq', 201);
          api(STAFF.manager1, 'POST', `/group-sessions/${id}/reassign`, { instructorId: other.id }).its('body.error.code').should('eq', 'INSTRUCTOR_SLOT_TAKEN');
        });
      });
    });
  });

  it('ST-UC2.10-06 (TC-UC2.10-06) cancelling a session cancels its registrations', () => {
    freeGroupSlot().then((s) => {
      created(s).then((id) => {
        sql('EXEC dbo.sp_RegisterGroupSession @MemberID = @m, @GroupSessionID = @id, @PurchasedPackageID = @pp', { m: GROUP_MEMBER.memberId, id, pp: GROUP_MEMBER.purchasedPackageId });
        visitAs(STAFF.manager1, PAGE);
        sessionRow(s).contains('button', 'Cancel session').click();
        cy.get('dialog.modal[open]').should('contain', '1 member registrations become “Cancelled”');
        confirmModal();
        toast('Session and registrations cancelled.');
        sessionRow(s).should('contain', 'Cancelled').find('button').should('not.exist');
        sessionStatus(id).its('status').should('eq', 'Cancelled');
        sql('SELECT Status AS status FROM dbo.GROUP_PARTICIPATION WHERE GroupSessionID = @id', { id }).should('deep.equal', [{ status: 'Cancelled' }]);
      });
    });
  });

  it('ST-UC2.10-07 (TC-UC2.10-07) a session that is not Scheduled, or has not ended, cannot be changed that way', () => {
    freeGroupSlot().then((s) => {
      created(s).then((id) => {
        api(STAFF.manager1, 'POST', `/group-sessions/${id}/complete`).then((res) => {
          expect(res.status).to.eq(409);
          expect(res.body.error.code).to.eq('SESSION_NOT_ENDED');
        });
        api(STAFF.manager1, 'POST', `/group-sessions/${id}/cancel`).its('status').should('eq', 200);
        api(STAFF.manager1, 'POST', `/group-sessions/${id}/cancel`).its('body.error.code').should('eq', 'SESSION_STATE_INVALID');
        api(STAFF.manager1, 'POST', `/group-sessions/${id}/reassign`, { instructorId: CHI.id }).its('body.error.code').should('eq', 'SESSION_STATE_INVALID');
      });
    });
    // Seed session 1 was completed five days ago: no action is offered.
    api(STAFF.manager1, 'POST', '/group-sessions/1/cancel').its('body.error.code').should('eq', 'SESSION_STATE_INVALID');
    sessionStatus(1).its('status').should('eq', 'Completed');
  });

  it('ST-UC2.10-08 (TC-UC2.10-08) other branches and other roles cannot manage the session', () => {
    freeGroupSlot().then((s) => {
      created(s).then((id) => {
        api(STAFF.manager2, 'POST', `/group-sessions/${id}/cancel`).its('status').should('eq', 403);
        api(STAFF.manager2, 'POST', `/group-sessions/${id}/reassign`, { instructorId: CHI.id }).its('status').should('eq', 403);
        api(STAFF.manager2, 'GET', '/group-sessions?branchId=1').its('status').should('eq', 403);
        // An instructor of another branch is not eligible for the Branch Manager's own branch.
        api(STAFF.manager2, 'POST', '/group-sessions', createBody({ date: s.date, slot: s.slot + 1 })).its('body.error.code').should('eq', 'INSTRUCTOR_NOT_ELIGIBLE');
        cy.task('ptMember', {}).then((m) => api(m.email, 'POST', '/group-sessions', createBody(s)).its('status').should('eq', 403));
        [STAFF.instructor, STAFF.receptionist1, PT.huy.email].forEach((email) => {
          api(email, 'POST', '/group-sessions', createBody(s)).its('status').should('eq', 403);
          api(email, 'POST', `/group-sessions/${id}/cancel`).its('status').should('eq', 403);
        });
        api(null, 'POST', `/group-sessions/${id}/cancel`).its('status').should('eq', 401);
        sessionStatus(id).its('status').should('eq', 'Scheduled');
        // The Admin manages every branch.
        api(STAFF.admin, 'POST', `/group-sessions/${id}/cancel`).its('status').should('eq', 200);
      });
    });
  });
});
