// Helpers of the PT booking specs (S5-24). Not a spec: specPattern runs *.cy.js only.
// The data of a scenario is made with the tasks of scripts/test-data.js; dates are counted from today,
// so the specs run on any day after `npm run db:reset`.

// Accounts of the demo seed (src/database/seed/06-demo-seed.sql). Huy works evenings at branch 2 since D-30,
// Hà mornings at branch 1; both have a work schedule every day from D-7 to D+14.
export const PT = {
  huy: { id: 3, email: 'huy.pham@gmail.com', name: 'Phạm Đức Huy', branchId: 2, slots: [12, 13, 14, 15, 16] },
  ha: { id: 4, email: 'ha.le@gmail.com', name: 'Lê Thu Hà', branchId: 1, slots: [1, 2, 3, 4, 5, 6] },
};
export const STAFF = {
  admin: 'nam.nguyen@gmail.com',
  manager1: 'bao.tran@gmail.com', // Trần Quốc Bảo, branch 1
  manager2: 'minhanh.nguyen@gmail.com', // Nguyễn Minh Anh, branch 2
  receptionist1: 'lan.vo@gmail.com', // Võ Ngọc Lan, branch 1
  receptionist2: 'linh.tran@gmail.com', // Trần Bảo Linh, branch 2
  instructor: 'chi.huynh@gmail.com', // Huỳnh Mai Chi, branch 1, employee 11
};
export const BRANCH = { 1: 'FITLife Thảo Điền', 2: 'FITLife Phú Nhuận' };
export const SEED_MEMBER = { email: 'hung.hoang@gmail.com', memberId: 1 }; // only Gym and expired PT packages

// ---------- dates ('yyyy-MM-dd', local time like the API) ----------

export function day(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Days from today to the date (D+n). */
export function offsetOf(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const now = new Date();
  return Math.round((new Date(y, m - 1, d) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
}

/** Offset of the first Monday after today (1 to 7). A week from it to the next Sunday lies within D+1..D+13. */
export function nextMondayOffset() {
  const weekday = (new Date().getDay() + 6) % 7; // Monday = 0
  return 7 - weekday;
}

/** dd/MM/yyyy, as the screens show a date. */
export const shown = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
export const month = (iso) => iso.slice(0, 7);
export const startOf = (timeSlotId) => `${String(timeSlotId + 5).padStart(2, '0')}:00`; // 16 one-hour slots from 06:00

// ---------- login ----------

/** Logs in once per run (the token is kept by the cypress process) and yields { token, user }. */
export function login(email) {
  return cy.task('tokenGet', email, { log: false }).then((cached) => {
    if (cached) return cached;
    return cy.env(['FITLIFE_PASSWORD']).then(({ FITLIFE_PASSWORD }) => {
      const send = (retry) =>
        cy.request({ method: 'POST', url: '/api/v1/auth/login', body: { email, password: FITLIFE_PASSWORD }, failOnStatusCode: false, log: false }).then((res) => {
          if (res.status === 429 && retry) return cy.wait(61000).then(() => send(false));
          expect(res.status, `login of ${email}`).to.eq(200);
          const data = { token: res.body.data.accessToken, user: res.body.data.user };
          return cy.task('tokenSet', { email, data }, { log: false }).then(() => data);
        });
      return send(true);
    });
  });
}

/** Opens a page signed in as email (the portal reads the session from sessionStorage). */
export function visitAs(email, url) {
  return login(email).then((session) =>
    cy.visit(url, {
      onBeforeLoad(win) {
        win.sessionStorage.setItem('fitlife.session', JSON.stringify(session));
      },
    }),
  );
}

/** Calls the API as email (null = no token). Yields the response; never fails on the status. */
export function api(email, method, url, body) {
  const send = (headers) => cy.request({ method, url: `/api/v1${url}`, body, headers: { 'Accept-Language': 'en', ...headers }, failOnStatusCode: false });
  if (!email) return send({});
  return login(email).then(({ token }) => send({ Authorization: `Bearer ${token}` }));
}

// ---------- data ----------

export const sql = (query, params = {}) => cy.task('sql', { query, params }, { log: false });
export const newMember = (options = {}) => cy.task('ptMember', options);
export const appointment = (options) => cy.task('ptAppointment', options);

/** A new PT of a branch (yields { id, email, name, branchId, slots }); it works the shift of its first slot. */
export const newPt = ({ branchId = 1, commission = 120000, slots = [12, 13, 14, 15, 16] } = {}) =>
  cy.task('newEmployee', { role: 'PT', branchId, commission }).then((pt) => ({ ...pt, slots }));

/**
 * The PTs who teach the sessions of a spec, new PTs created before its tests: COACH of branch 2 working the evening
 * (17:00 to 22:00) with a session commission of 200,000, like PT Huy of the demo seed, and COACH1 of branch 1 working
 * the morning (06:00 to 12:00), like PT Hà. Their days stay free however often the specs ran, which the seed PTs' days
 * do not. Call freshCoach() at the top of a describe().
 */
export const COACH = { branchId: 2, slots: [12, 13, 14, 15, 16] };
export const COACH1 = { branchId: 1, slots: [1, 2, 3, 4, 5, 6] };
export function freshCoach() {
  before(() => {
    newPt({ branchId: 2, commission: 200000 }).then((pt) => Object.assign(COACH, pt, { slots: [12, 13, 14, 15, 16] }));
    newPt({ branchId: 1, slots: [1, 2, 3, 4, 5, 6] }).then((pt) => Object.assign(COACH1, pt));
  });
}

/**
 * Cancels the future work schedules without sessions of the PTs that earlier runs created ("PT test ..."), from
 * offset on, so that the days of the booking requests (D+31 and later) have no free PT again.
 */
export function retireTestSchedules(from = 31) {
  return sql(
    `UPDATE w SET Status = 'Cancelled' FROM dbo.WORK_SCHEDULE w JOIN dbo.EMPLOYEE e ON e.EmployeeID = w.EmployeeID
      WHERE e.FullName LIKE N'PT test %' AND w.Status = 'Scheduled' AND w.WorkDate >= @from
        AND NOT EXISTS (SELECT 1 FROM dbo.PT_APPOINTMENT a WHERE a.WorkScheduleID = w.WorkScheduleID)`,
    { from: day(from) },
  );
}

/**
 * The first free slot of the trainer from date offset to offset (yields { date, timeSlotId, workScheduleId }).
 * Keep the offsets within D+1..D+30: the booking requests (UC 2.47, 2.48) use later days, where no PT works.
 */
export function freeSlot(trainer, from, to) {
  return cy.task('freeSlot', { trainerId: trainer.id, firstSlot: trainer.slots[0], from: day(from), to: day(to) }).then((slot) => {
    expect(slot, `free slot of ${trainer.name} from D+${from} to D+${to}`).to.not.be.null;
    return slot;
  });
}

/**
 * An ended free slot of the trainer from offset to offset (latest first); a work schedule is added when needed.
 * The default looks 25 days back (PT Huy works at branch 2 since D-30), so the specs run again many times.
 */
export function pastSlot(trainer, from = -25, to = -1) {
  return cy.task('freeSlot', { trainerId: trainer.id, firstSlot: trainer.slots[0], from: day(from), to: day(to), past: true }).then((slot) => {
    expect(slot, `ended free slot of ${trainer.name} from D${from} to D${to}`).to.not.be.null;
    return slot;
  });
}

export function appointmentRow(appointmentId) {
  return sql(
    `SELECT a.Status AS status, a.CancelledBy AS cancelledBy, a.CommissionAmount AS commission, a.Rating AS rating, a.Note AS note,
            pp.RemainingSessions AS remaining, pp.PlanURL AS planKey
       FROM dbo.PT_APPOINTMENT a JOIN dbo.PURCHASED_PACKAGE pp ON pp.PurchasedPackageID = a.PurchasedPackageID
      WHERE a.AppointmentID = @id`,
    { id: appointmentId },
  ).then((rows) => rows[0]);
}

export const remaining = (purchasedPackageId) =>
  sql('SELECT RemainingSessions AS n, PlanURL AS planKey FROM dbo.PURCHASED_PACKAGE WHERE PurchasedPackageID = @id', { id: purchasedPackageId }).then((r) => r[0]);

// ---------- screen ----------

export const toast = (text) => cy.contains('.toast', text, { timeout: 10000 });
export const confirmModal = () => cy.get('dialog.modal[open] .modal__footer button[value="confirm"]').click();
export const cancelModal = () => cy.get('dialog.modal[open] .modal__footer button[value="cancel"]').click();

/** The timeline item of a session list (member bookings, staff sessions) that contains text. */
export const item = (text) => cy.contains('li.pt-item', text);

/**
 * Clicks a button of the item that contains text, in one query: the lists render again after a filter changes,
 * and a chained .contains() would keep the old, detached item.
 */
export const clickInItem = (text, label) => cy.contains(`li.pt-item:contains(${JSON.stringify(text)}) button`, label).click();

/** A minimal valid PDF of size bytes (starts with %PDF-), for the upload limit. */
export function pdfOfSize(size) {
  const head = Cypress.Buffer.from('%PDF-1.4\n');
  const body = Cypress.Buffer.alloc(size - head.length, 0x20);
  return Cypress.Buffer.concat([head, body]);
}

// ---------- booking requests (UC 2.47, 2.48) ----------

/**
 * A day from offset to offset where no PT is free in the time slot (at the branch, or anywhere when branchId is null),
 * so that a booking request is allowed. Requests use D+31 and later: the other specs keep their slots before.
 */
export function requestDay(branchId, timeSlotId, from = 31, to = 140) {
  return cy.task('freeSlots', { branchId, from: day(from), to: day(to) }, { log: false }).then((rows) => {
    for (let offset = from; offset <= to; offset += 1) {
      const date = day(offset);
      if (!rows.some((r) => r.date === date && r.timeSlotId === timeSlotId)) return date;
    }
    throw new Error(`No day without a free PT at ${startOf(timeSlotId)} from D+${from} to D+${to}`);
  });
}

/** POST /pt-booking-requests as the member (branchId null: any branch). Yields the response. */
export const sendRequest = (member, date, timeSlotId, branchId = null) =>
  api(member.email, 'POST', '/pt-booking-requests', {
    purchasedPackageId: member.purchasedPackageId,
    requestedDate: date,
    timeSlotId,
    ...(branchId ? { branchId } : {}),
  });

export const requestStatus = (requestId) =>
  sql('SELECT Status AS status FROM dbo.BOOKING_REQUEST WHERE RequestID = @id', { id: requestId }).then((r) => r[0].status);

// ---------- freed-slot emails (UC 2.48) ----------
// Without SMTP_HOST the API logs each freed-slot email (warn "freed PT slot email", field to). The specs read
// the API output from the file FITLIFE_SERVER_LOG (see the README) and look for the member's email address.

const FREED_MAIL = 'freed PT slot email';

/** The addresses of every freed-slot email in the API output so far (yields an array). */
export function freedSlotEmails() {
  return cy.task('serverLog', null, { log: false }).then((log) => {
    expect(log, 'API output file FITLIFE_SERVER_LOG (see the README)').to.be.a('string');
    // One pino-pretty entry starts with "[HH:MM:ss]"; its fields follow on indented lines.
    const entries = log.split(/\n(?=\[\d\d:\d\d:\d\d\])/).filter((e) => e.includes(FREED_MAIL));
    return entries.map((e) => (e.match(/to: "([^"]+)"/) || [])[1]).filter(Boolean);
  });
}

/**
 * Waits for the freed-slot email to the address (the job runs every minute). Every slot queued before it has been
 * sent by then: the queue is sent in order, so a later email is a marker for the slots freed earlier.
 */
export function waitForFreedSlotEmail(email, timeout = 150000) {
  const started = Date.now();
  const check = () =>
    freedSlotEmails().then((emails) => {
      if (emails.includes(email)) return emails;
      if (Date.now() - started > timeout) throw new Error(`No freed-slot email to ${email} within ${timeout / 1000}s`);
      return cy.wait(5000, { log: false }).then(check);
    });
  return check();
}

// ---------- training plans (UC 2.17, 2.49) ----------

/** PUT /purchased-packages/{id}/training-plan as email (null = no token). file: { fixture | size | text, type, name }. */
export function uploadPlan(email, purchasedPackageId, file) {
  const url = `${Cypress.config('baseUrl')}/api/v1/purchased-packages/${purchasedPackageId}/training-plan`;
  const send = (token) => cy.task('uploadPlan', { url, token, ...file }, { log: false });
  if (!email) return send(null);
  return login(email).then(({ token }) => send(token));
}
