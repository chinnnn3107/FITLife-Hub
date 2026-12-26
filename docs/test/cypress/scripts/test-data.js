// Test data of the system tests, made in the database before a scenario drives the screen (cy.task in cypress.config.js).
// It uses the stored procedures of src/database/procedures with a @Now in the past, as the demo seed does, so the
// triggers and procedures check the data and compute the remaining sessions and commissions themselves.
// The connection is the one of the API: src/server/.env (FITLIFE_SERVER_ENV names another file).
//
//   sql({ query, params })        runs one query, returns the rows
//   ptMember({ name, plan, issuedDaysAgo, remainingSessions })
//                                 a new member with a new PT package (10 sessions)
//   newEmployee({ role, branchId, commission, name })
//                                 a new working employee of a branch (PT: with a session commission)
//   ptAppointment({ purchasedPackageId, trainerId, date, timeSlotId, outcome, note, rating, cancelledBy })
//                                 one appointment; the work schedule of the trainer is created when it is missing
//   freeSlots({ trainerId, from, to, branchId })
//                                 free slots of the trainers from date to date (vw_PT_FreeSlot), soonest first
//   serverLog()                   the text the API wrote to FITLIFE_SERVER_LOG (see README.md)
//   uploadPlan({ url, token, fixture | size | text, type, name }) -> { status, body }
//   tokenGet(email) / tokenSet({ email, data }) / tokenClear()
//                                 login tokens kept for the whole run (the API allows 10 logins per minute)
const fs = require('node:fs');
const path = require('node:path');
const { randomInt } = require('node:crypto');

const SERVER = path.resolve(__dirname, '../../../../src/server');
const mssql = require(path.join(SERVER, 'node_modules/mssql'));
const dotenv = require(path.join(SERVER, 'node_modules/dotenv'));

const SHIFT_OF_SLOT = (timeSlotId) => (timeSlotId <= 6 ? 1 : timeSlotId <= 11 ? 2 : 3); // 06-12, 12-17, 17-22
const PT_PACKAGE = 4; // "PT 1 kèm 1 (10 buổi)" of the demo seed
const SOLD_BY = { branchId: 1, employeeId: 2 }; // Võ Ngọc Lan, receptionist of branch 1

let pool = null;

function connectionConfig() {
  const file = process.env.FITLIFE_SERVER_ENV || path.join(SERVER, '.env');
  const env = dotenv.parse(fs.readFileSync(file));
  return {
    server: env.DB_SERVER,
    port: env.DB_INSTANCE ? undefined : Number(env.DB_PORT || 1433),
    database: env.DB_NAME || 'FITLifeDB',
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    options: {
      instanceName: env.DB_INSTANCE || undefined,
      encrypt: env.DB_ENCRYPT !== 'false',
      trustServerCertificate: env.DB_TRUST_SERVER_CERT !== 'false',
    },
  };
}

async function run(query, params = {}) {
  if (!pool) pool = await new mssql.ConnectionPool(connectionConfig()).connect();
  const request = pool.request();
  for (const [name, value] of Object.entries(params)) request.input(name, value);
  const result = await request.query(query);
  return result.recordset || [];
}

const digits = (n) => Array.from({ length: n }, () => randomInt(10)).join('');

// A new member with one PT package bought issuedDaysAgo days ago at 09:00 (the package is valid from that day).
async function ptMember({ name = 'Hội viên test', plan = true, issuedDaysAgo = 30, remainingSessions } = {}) {
  const tag = `${Date.now().toString(36)}${digits(3)}`;
  const email = `st.${tag}@fitlife.test`;
  const fullName = `${name} ${tag.slice(-5).toUpperCase()}`;
  const [row] = await run(
    `DECLARE @hash VARCHAR(255) = (SELECT PasswordHash FROM dbo.ACCOUNT WHERE Email = 'hung.hoang@gmail.com');
     DECLARE @at DATETIME = DATEADD(DAY, -@days, CAST(CAST(GETDATE() AS DATE) AS DATETIME)) + '09:00';
     DECLARE @registered DATE = CAST(@at AS DATE), @member INT, @invoice INT;
     EXEC dbo.sp_CreateMember @Email = @email, @PasswordHash = @hash, @FullName = @fullName, @PhoneNumber = @phone,
          @NationalID = @nationalId, @Gender = 'Female', @DateOfBirth = '2000-01-15', @RegisteredDate = @registered,
          @MemberID = @member OUTPUT;
     DECLARE @packages NVARCHAR(100) = N'[{"packageId":' + CAST(@package AS NVARCHAR(10)) + N'}]';
     EXEC dbo.sp_CreateInvoice @BranchID = @branchId, @EmployeeID = @employeeId, @MemberID = @member, @PaymentMethod = 'Cash',
          @Packages = @packages, @IssuedAt = @at, @InvoiceID = @invoice OUTPUT;
     SELECT @member AS memberId, pp.PurchasedPackageID AS purchasedPackageId
       FROM dbo.PURCHASED_PACKAGE pp WHERE pp.InvoiceID = @invoice;`,
    {
      days: issuedDaysAgo,
      email,
      fullName,
      phone: `09${digits(8)}`,
      nationalId: `079${digits(9)}`,
      package: PT_PACKAGE,
      branchId: SOLD_BY.branchId,
      employeeId: SOLD_BY.employeeId,
    },
  );
  if (plan) {
    await run('UPDATE dbo.PURCHASED_PACKAGE SET PlanURL = @key WHERE PurchasedPackageID = @id', {
      key: `plans/cypress-${row.purchasedPackageId}.pdf`,
      id: row.purchasedPackageId,
    });
  }
  if (remainingSessions !== undefined) {
    await run('UPDATE dbo.PURCHASED_PACKAGE SET RemainingSessions = @n WHERE PurchasedPackageID = @id', {
      n: remainingSessions,
      id: row.purchasedPackageId,
    });
  }
  return { email, fullName, memberId: row.memberId, purchasedPackageId: row.purchasedPackageId };
}

// A new working employee (PT, Instructor...) of a branch since 60 days, with the demo password.
async function newEmployee({ role = 'PT', branchId = 1, commission = 120000, name = 'PT test' } = {}) {
  const tag = `${Date.now().toString(36)}${digits(3)}`;
  const email = `st.${role.toLowerCase()}.${tag}@fitlife.test`;
  const fullName = `${name} ${tag.slice(-5).toUpperCase()}`;
  const [row] = await run(
    `DECLARE @hash VARCHAR(255) = (SELECT PasswordHash FROM dbo.ACCOUNT WHERE Email = 'hung.hoang@gmail.com');
     DECLARE @hired DATE = DATEADD(DAY, -60, CAST(GETDATE() AS DATE)), @id INT;
     EXEC dbo.sp_CreateEmployee @Email = @email, @PasswordHash = @hash, @FullName = @fullName, @PhoneNumber = @phone,
          @Role = @role, @BaseSalary = 8000000, @SessionCommission = @commission, @HireDate = @hired, @BranchID = @branchId,
          @EmployeeID = @id OUTPUT;
     SELECT @id AS id;`,
    { email, fullName, phone: `08${digits(8)}`, role, commission: role === 'PT' ? commission : null, branchId },
  );
  return { id: row.id, email, name: fullName, branchId };
}

// The Scheduled work schedule of the trainer on the date whose shift holds the slot; created when missing.
async function scheduleFor(trainerId, date, timeSlotId) {
  const shiftId = SHIFT_OF_SLOT(timeSlotId);
  const find = () =>
    run(
      `SELECT TOP (1) WorkScheduleID AS id FROM dbo.WORK_SCHEDULE
        WHERE EmployeeID = @trainerId AND WorkDate = @date AND ShiftID = @shiftId AND Status = 'Scheduled'`,
      { trainerId, date, shiftId },
    );
  let rows = await find();
  if (!rows.length) {
    await run(`INSERT INTO dbo.WORK_SCHEDULE (EmployeeID, ShiftID, WorkDate, Status) VALUES (@trainerId, @shiftId, @date, 'Scheduled')`, {
      trainerId,
      shiftId,
      date,
    });
    rows = await find();
  }
  return rows[0].id;
}

// One appointment of the package with the trainer on the date and slot (date 'yyyy-MM-dd').
// It is booked one day before the slot (or now when that is later); outcome: Booked | Completed | Cancelled | NoShow.
async function ptAppointment({ purchasedPackageId, trainerId, date, timeSlotId, outcome = 'Booked', note = null, rating = null, cancelledBy = 'Member' }) {
  const workScheduleId = await scheduleFor(trainerId, date, timeSlotId);
  const [row] = await run(
    `DECLARE @start DATETIME = CAST(CAST(@date AS DATE) AS DATETIME) + (SELECT CAST(StartTime AS DATETIME) FROM dbo.TIME_SLOT WHERE TimeSlotID = @slot);
     DECLARE @bookedAt DATETIME = DATEADD(DAY, -1, @start);
     IF @bookedAt < DATEADD(MINUTE, -1, GETDATE()) AND @start > GETDATE() SET @bookedAt = DATEADD(MINUTE, -1, GETDATE());
     DECLARE @member INT = (SELECT MemberID FROM dbo.vw_PurchasedPackage WHERE PurchasedPackageID = @package);
     DECLARE @id INT, @at DATETIME;
     EXEC dbo.sp_BookPTAppointment @MemberID = @member, @PurchasedPackageID = @package, @WorkScheduleID = @ws,
          @TimeSlotID = @slot, @Now = @bookedAt, @AppointmentID = @id OUTPUT;
     IF @outcome = 'Completed'
     BEGIN
         SET @at = DATEADD(MINUTE, 65, @start);
         DECLARE @plan VARCHAR(255) = (SELECT CASE WHEN PlanURL IS NULL THEN 'plans/cypress-' + CAST(@package AS VARCHAR(10)) + '.pdf' END
                                         FROM dbo.PURCHASED_PACKAGE WHERE PurchasedPackageID = @package);
         EXEC dbo.sp_CompletePTAppointment @AppointmentID = @id, @TrainerID = @trainer, @Note = @note, @PlanURL = @plan, @Now = @at;
         IF @rating IS NOT NULL EXEC dbo.sp_RatePTAppointment @AppointmentID = @id, @MemberID = @member, @Rating = @rating;
     END
     IF @outcome = 'Cancelled'
     BEGIN
         SET @at = DATEADD(HOUR, -2, @start);
         IF @at < @bookedAt SET @at = @bookedAt;
         EXEC dbo.sp_CancelPTAppointment @AppointmentID = @id, @CancelledBy = @cancelledBy, @Now = @at;
     END
     IF @outcome = 'NoShow'
     BEGIN
         SET @at = DATEADD(MINUTE, 10, @start);
         EXEC dbo.sp_MarkPTNoShow @AppointmentID = @id, @Now = @at;
     END
     SELECT @id AS appointmentId;`,
    { date, slot: timeSlotId, package: purchasedPackageId, ws: workScheduleId, trainer: trainerId, outcome, note, rating, cancelledBy },
  );
  return { appointmentId: row.appointmentId, workScheduleId, date, timeSlotId };
}

// Free slots of the working PTs between two dates (inclusive), starting at least 2 hours from now
// (past: ended at least 5 minutes ago, latest first).
async function freeSlots({ trainerId = null, branchId = null, from, to, past = false }) {
  const when = past ? 'DATEADD(HOUR, 1, f.StartsAt) < DATEADD(MINUTE, -5, GETDATE())' : 'f.StartsAt > DATEADD(HOUR, 2, GETDATE())';
  const order = past ? 'f.WorkDate DESC, f.StartTime DESC' : 'f.WorkDate, f.StartTime';
  return run(
    `SELECT CONVERT(CHAR(10), f.WorkDate, 23) AS date, f.TimeSlotID AS timeSlotId, f.WorkScheduleID AS workScheduleId,
            f.TrainerID AS trainerId, f.BranchID AS branchId, CONVERT(CHAR(5), f.StartTime, 108) AS startTime
       FROM dbo.vw_PT_FreeSlot f
      WHERE f.WorkDate BETWEEN @from AND @to AND ${when}
        AND (@trainerId IS NULL OR f.TrainerID = @trainerId) AND (@branchId IS NULL OR f.BranchID = @branchId)
      ORDER BY ${order}, f.TrainerID`,
    { from, to, trainerId, branchId },
  );
}

const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// The first free slot of the trainer from date to date. When the days are full, the trainer gets a new work
// schedule: first of the shift of firstSlot, then of the other shifts, so the specs can run again without a reset.
// past: an ended slot, latest day first (the trainer must be assigned to a branch on that day).
async function freeSlot({ trainerId, firstSlot, from, to, past = false }) {
  const shifts = [SHIFT_OF_SLOT(firstSlot), 1, 2, 3].filter((s, i, all) => all.indexOf(s) === i);
  const days = [];
  for (let date = from; date <= to; date = addDays(date, 1)) days.push(date);
  if (past) days.reverse();
  for (const shiftId of [null, ...shifts]) {
    for (const date of days) {
      if (shiftId) {
        await run(
          `IF NOT EXISTS (SELECT 1 FROM dbo.WORK_SCHEDULE WHERE EmployeeID = @trainerId AND WorkDate = @date AND ShiftID = @shiftId AND Status = 'Scheduled')
             INSERT INTO dbo.WORK_SCHEDULE (EmployeeID, ShiftID, WorkDate, Status) VALUES (@trainerId, @shiftId, @date, 'Scheduled')`,
          { trainerId, date, shiftId },
        );
      }
      const [slot] = await freeSlots({ trainerId, from: date, to: date, past });
      if (slot) return slot;
    }
  }
  return null;
}

// The API output (pino-pretty writes colours: they are removed).
function serverLog() {
  const file = process.env.FITLIFE_SERVER_LOG;
  if (!file || !fs.existsSync(file)) return null; // the spec says the file is missing
  return fs.readFileSync(file, 'utf8').replace(/\x1b\[[0-9;]*m/g, ''); // eslint-disable-line no-control-regex
}

const tokens = new Map();

// PUT a training plan as multipart/form-data (field "file"), which cy.request cannot send as binary.
// The file: fixture (path under cypress/fixtures), or size bytes of a PDF (starts with "%PDF-"), or text.
async function uploadPlan({ url, token, fixture, size, text, type = 'application/pdf', name = 'plan.pdf' }) {
  let bytes;
  if (fixture) bytes = fs.readFileSync(path.join(__dirname, '..', 'cypress', 'fixtures', fixture));
  else if (size) bytes = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(size - 9, 0x20)]);
  else bytes = Buffer.from(text || '');
  const form = new FormData();
  form.append('file', new Blob([bytes], { type }), name);
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'Accept-Language': 'en', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: form,
  });
  const body = await res.text();
  let json = null;
  try {
    json = JSON.parse(body);
  } catch {
    json = null;
  }
  return { status: res.status, body: json };
}

module.exports = {
  tasks: {
    sql: ({ query, params }) => run(query, params),
    ptMember,
    newEmployee,
    ptAppointment,
    freeSlots,
    freeSlot,
    serverLog,
    uploadPlan,
    tokenGet: (email) => tokens.get(email) || null,
    tokenSet: ({ email, data }) => {
      tokens.set(email, data);
      return null;
    },
    tokenClear: () => {
      tokens.clear();
      return null;
    },
  },
};
