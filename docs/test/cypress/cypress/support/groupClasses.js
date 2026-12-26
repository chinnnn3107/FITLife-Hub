// Test data of the group class specs (UC 2.42 to 2.46). Each test uses its own day, because the demo seed has one instructor.
const INSTRUCTOR = 11; // Huỳnh Mai Chi, branch 1
export const VINYASA = 2; // Vinyasa Flow buổi tối, 18:00 in two days with Hương registered

/** The time slot that starts at this hour. */
export const slotAt = (hour) => hour - 5;

/** Creates a Scheduled session at branch 1, "offset" days from today; gives its ID. */
export const createSession = (sessionDate, hour, capacity = 20, groupClassId = VINYASA) =>
  cy.apiAs('admin', 'POST', '/group-sessions', { groupClassId, sessionDate, timeSlotId: slotAt(hour), instructorId: INSTRUCTOR, capacity })
    .then(({ status, body }) => {
      expect(status, 'session created').to.eq(201);
      return body.data.groupSessionId;
    });

/** A Scheduled session "ago" days before today: the API refuses to create one in the past. Gives its ID. */
export const pastSession = (ago, hour, groupClassId = VINYASA) =>
  cy.task('sql', `INSERT INTO dbo.GROUP_SESSION (SessionDate, GroupClassID, EmployeeID, TimeSlotID, Capacity, Status)
    VALUES (DATEADD(DAY, -${ago}, CAST(GETDATE() AS DATE)), ${groupClassId}, ${INSTRUCTOR}, ${slotAt(hour)}, 20, 'Scheduled');
    SELECT MAX(GroupSessionID) AS id FROM dbo.GROUP_SESSION`).then(([{ id }]) => id);

/** Registers Hương (member 2, package 5) for a past session, as if she had done it the day before that session. */
export const registerInThePast = (sessionId, ago) =>
  cy.task('sql', `DECLARE @at DATETIME = DATEADD(DAY, -${ago + 1}, GETDATE());
    EXEC dbo.sp_RegisterGroupSession @MemberID = 2, @GroupSessionID = ${sessionId}, @PurchasedPackageID = 5, @Now = @at`);

export const session = (id, role = 'admin') => cy.apiAs(role, 'GET', `/group-sessions/${id}`).its('body.data');

/** Sells the group class package to a member; gives the ID of the purchase. */
export const buyGroupPackage = (memberId) => {
  const sale = { memberId, discountAmount: 0, lines: [{ type: 'PACKAGE', packageId: 3 }] };
  return cy.apiAs('receptionist', 'POST', '/invoices/preview', sale)
    .then(({ body }) => cy.apiAs('receptionist', 'POST', '/invoices', { ...sale, paymentMethod: 'CASH', expectedTotalAmount: body.data.totalAmount }))
    .then(({ status }) => {
      expect(status, 'package sold').to.eq(201);
      return cy.apiAs('receptionist', 'GET', `/members/${memberId}/purchased-packages?packageType=GROUP_CLASS`);
    })
    .then(({ body }) => body.data[0].purchasedPackageId);
};
