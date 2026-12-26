// UC 2.21 Automatic check-out at closing time (S4-06A, TC-UC2.21-01 to 06).
// The job runs every minute inside the API. The spec closes branch 2 (FITLife Phú Nhuận) two minutes from now,
// waits for the job, then gives the branch back its hours 06:00-22:00. While the spec runs both branches open
// 00:00-23:59, so it also runs at night (as in the manual run). Four new members are used:
//   memberA, memberB  checked in at branch 2, still in the gym     -> closed by the job
//   memberC           checked in and out at branch 2               -> exit time kept
//   memberD           checked in at branch 1 (still open)          -> not touched, checked out after the spec
// TC-UC2.21-05 (check-ins left open while the API was stopped) needs an API restart: not automated.
describe('UC 2.21 Automatic check-out at closing time', () => {
  const checkIns = {}; // name -> the answer of POST /check-ins
  const members = {}; // name -> the new member
  let closeTime; // hh:mm
  let checkOutOfC; // exit time recorded by the Receptionist

  function localDate(daysFromToday) {
    const date = new Date();
    date.setDate(date.getDate() + daysFromToday);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  // shortcut: wrong after 23:57 (the time goes past midnight); do not start the spec in the last minutes of the day.
  function twoMinutesFromNow() {
    const date = new Date(Date.now() + 2 * 60 * 1000);
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }

  function setHours(branchId, openTime, newCloseTime) {
    cy.apiAs('admin', { method: 'PATCH', url: `/branches/${branchId}`, body: { openTime, closeTime: newCloseTime } })
      .its('status')
      .should('eq', 200);
  }

  function checkIn(role, name) {
    cy.newMember().then((member) => {
      members[name] = member;
      cy.apiAs(role, { method: 'POST', url: '/check-ins', body: { memberId: member.memberId } }).then((res) => {
        expect(res.status, `check-in of ${name}`).to.eq(201);
        checkIns[name] = res.body.data;
      });
    });
  }

  // The check-in of the member, from the attendance history (GET /check-ins).
  function findCheckIn(name) {
    return cy.apiAs('admin', { url: `/check-ins?memberId=${members[name].memberId}` }).then((res) => {
      expect(res.status).to.eq(200);
      for (const item of res.body.data) {
        if (item.checkInId === checkIns[name].checkInId) {
          return item;
        }
      }
      throw new Error(`check-in ${checkIns[name].checkInId} of ${name} not found`);
    });
  }

  function waitForCheckOut(name, triesLeft) {
    return findCheckIn(name).then((item) => {
      if (item.checkOutTime) {
        return item;
      }
      expect(triesLeft, 'the job closes the check-in within 4 minutes').to.be.greaterThan(0);
      return cy.wait(10000).then(() => waitForCheckOut(name, triesLeft - 1));
    });
  }

  before(() => {
    setHours(1, '00:00', '23:59');
    setHours(2, '00:00', '23:59');
    checkIn('receptionist2', 'memberA');
    checkIn('receptionist2', 'memberB');
    checkIn('receptionist2', 'memberC');
    checkIn('receptionist', 'memberD');
    cy.then(() => {
      const body = { memberId: members.memberC.memberId };
      cy.apiAs('receptionist2', { method: 'POST', url: '/check-ins/check-out', body }).then((res) => {
        expect(res.status, 'check-out of memberC').to.eq(200);
        checkOutOfC = res.body.data.checkOutTime;
      });
    });
    cy.then(() => {
      closeTime = twoMinutesFromNow();
      setHours(2, '00:00', closeTime);
    });
    cy.then(() => waitForCheckOut('memberA', 24));
    setHours(2, '06:00', '22:00');
  });

  after(() => {
    if (members.memberD) {
      cy.apiAs('receptionist', { method: 'POST', url: '/check-ins/check-out', body: { memberId: members.memberD.memberId } });
    }
    setHours(1, '06:00', '22:00');
    setHours(2, '06:00', '22:00');
  });

  it('ST-UC2.21-01 (TC-UC2.21-01) the open check-ins get the closing time as exit time', () => {
    const closedAt = `${localDate(0)}T${closeTime}:00`;
    findCheckIn('memberA').then((item) => {
      expect(item.checkOutTime.startsWith(closedAt), `${item.checkOutTime} is the closing time`).to.eq(true);
      expect(item.status).to.eq('CHECKED_OUT');
    });
    findCheckIn('memberB').then((item) => {
      expect(item.checkOutTime.startsWith(closedAt), `${item.checkOutTime} is the closing time`).to.eq(true);
    });
    cy.apiAs('admin', { url: '/branches/2/occupancy' }).then((res) => {
      expect(res.status).to.eq(200);
      expect(res.body.data.currentCount, 'nobody is in branch 2').to.eq(0);
    });
  });

  it('ST-UC2.21-02 (TC-UC2.21-02) a branch that is still open is not processed', () => {
    findCheckIn('memberD').then((item) => {
      expect(item.branchId).to.eq(1);
      expect(item.checkOutTime).to.eq(null);
      expect(item.status).to.eq('IN_GYM');
    });
  });

  it('ST-UC2.21-03 (TC-UC2.21-03) an exit time recorded by the Receptionist is kept', () => {
    findCheckIn('memberC').then((item) => {
      expect(item.checkOutTime).to.eq(checkOutOfC);
    });
  });

  it('ST-UC2.21-04 (TC-UC2.21-04) with no open check-in the next run changes nothing', () => {
    cy.apiAs('admin', { url: `/check-ins?branchId=2&status=IN_GYM&date=${localDate(0)}` }).then((res) => {
      expect(res.status).to.eq(200);
      expect(res.body.data, 'no open check-in at branch 2').to.have.length(0);
    });
    findCheckIn('memberA').then((before) => {
      cy.wait(61000); // the job runs again
      findCheckIn('memberA').then((after) => {
        expect(after.checkOutTime).to.eq(before.checkOutTime);
      });
    });
    findCheckIn('memberC').then((item) => {
      expect(item.checkOutTime).to.eq(checkOutOfC);
    });
  });

  it('ST-UC2.21-06 (TC-UC2.21-06) the job has no endpoint and makes no duplicate rows', () => {
    cy.apiAs('admin', { method: 'POST', url: '/check-ins/auto-check-out' }).then((res) => {
      expect(res.status).to.eq(404);
      expect(res.body.error.code).to.eq('NOT_FOUND');
    });
    cy.apiAs('admin', { url: `/check-ins?memberId=${members.memberA.memberId}` }).then((res) => {
      expect(res.body.data, 'one check-in of memberA').to.have.length(1);
    });
  });
});
