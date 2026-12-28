# FITLife – Backend (API Application)

Setup and conventions for the Node.js/Express API in `src/server`. The database lives in `src/database`; see [its README](../database/README.md) to create and seed it.

Node.js (**20 or later**) + Express 5, layered as in the Software Architecture Document: **Router → Controller → Service → Repository**. Controllers never run SQL; repositories never contain business rules.

## 1. Run locally

Prerequisites:

- `FITLifeDB` is created and seeded (`src/database/run-all.ps1`, see [src/database/README.md](../database/README.md)).
- SQL Server accepts **SQL Server Authentication** (Mixed Mode) and you have a SQL login (`sa` or `fitlife_app`). **The backend only connects with a SQL login (user + password); Windows Authentication is not supported.** How to enable it: [database README, section 3.1](../database/README.md#31-enable-sql-server-authentication-mixed-mode).
- For a named instance such as `SQLEXPRESS`: TCP/IP enabled and either the SQL Server Browser service running or a fixed port. See [database README, section 3.2](../database/README.md#32-named-instances-sqlexpress-tcpip-browser-or-a-fixed-port).

```bash
cd src/server
npm install
```

Create `.env` from the template. The command depends on the terminal:

| Terminal | Command |
|---|---|
| Windows cmd | `copy .env.example .env` |
| PowerShell | `Copy-Item .env.example .env` |
| Git Bash / macOS / Linux | `cp .env.example .env` |

Edit `.env` (`DB_SERVER`, `DB_INSTANCE` or `DB_PORT`, `DB_USER`, `DB_PASSWORD`, see section 2) and set `JWT_SECRET` to a random value of at least 32 characters (the server does not start without it). Generate one with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Then start the server:

```bash
npm run dev               # auto-restart on change; use `npm start` for a plain run
```

Typical `.env` connection values:

| Your SQL Server | `DB_SERVER` | `DB_INSTANCE` | `DB_PORT` |
|---|---|---|---|
| Default instance (`MSSQLSERVER`) | `localhost` | *(empty)* | `1433` |
| Named instance, SQL Browser running | `localhost` | `SQLEXPRESS`, `MSSQL2025`, ... | *(ignored)* |
| Named instance with a fixed port | `localhost` | *(empty)* | the fixed port, e.g. `1433` |

Check it works: <http://localhost:3000/health> (public, outside `/api/v1`, used by Render) should return `{"status":"ok", ... "database":{"status":"up","name":"FITLifeDB"}}`. If the database is unreachable the endpoint returns HTTP 503 and the server refuses to start.

## 2. Environment variables (`.env`, never committed)

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `3000` | API port |
| `CORS_ORIGINS` | empty | Comma-separated browser origins allowed to call the API (e.g. the frontend dev server) |
| `LOG_LEVEL` | `info` | `debug` for more detail |
| `DB_SERVER` | required | `localhost` or the machine name |
| `DB_INSTANCE` | empty | Named instance, e.g. `MSSQL2025` (needs the SQL Browser service). When set, `DB_PORT` is ignored |
| `DB_PORT` | `1433` | Default instance |
| `DB_NAME` | `FITLifeDB` | |
| `DB_USER` / `DB_PASSWORD` | required | **SQL login only** (database README, 3.1 and 3.3). Windows Authentication is not supported |
| `DB_ENCRYPT` / `DB_TRUST_SERVER_CERT` | `true` / `true` | `true`/`true` for local SQL Server (self-signed certificate). **When deploying to Azure SQL, set `DB_TRUST_SERVER_CERT=false`** so the server certificate is checked; keep `DB_ENCRYPT=true` |
| `DB_POOL_MAX` / `DB_POOL_MIN` | `10` / `0` | Connection pool size |
| `JWT_SECRET` | required | Signs the login and reset tokens. At least 32 random characters; each machine may use its own. Changing it logs everyone out |
| `JWT_EXPIRES_IN` | `8h` | Life of a login token (one working shift, no refresh token) |
| `RESET_TOKEN_EXPIRES_IN` | `30m` | Life of a password reset link (UC 2.3) |
| `CLIENT_URL` | `http://localhost:5500` | Web Client address, used to build the reset link sent by email |
| `BCRYPT_ROUNDS` | `10` | bcrypt cost for new password hashes (existing hashes keep their own cost) |
| `SMTP_HOST` | empty | Mail server for reset emails. **Empty in development: the reset link is written to the server log instead of being sent** |
| `SMTP_PORT` / `SMTP_SECURE` | `587` / `false` | `false` = STARTTLS on 587; `true` only for port 465 |
| `SMTP_USER` / `SMTP_PASSWORD` | empty | SMTP login. For Gmail use an App Password |
| `MAIL_FROM` | `FITLife <no-reply@fitlife.local>` | Sender of the emails |

The server validates these at startup and prints which variable is wrong.

## 3. Folder structure

```
src/server/
├── package.json
├── .env.example
├── tests/                   unit, HTTP and opt-in SQL integration tests
└── src/
    ├── server.js            Starts the pool, the HTTP server and the scheduler; graceful shutdown
    ├── app.js               Express app: middleware order, /health, /api/v1, error handlers
    ├── routes.js            Registers each feature module's router under /api/v1
    ├── config/              env.js (validated settings)
    ├── db/                  pool.js (mssql pool), unitOfWork.js (withTransaction, query)
    ├── middleware/          requestId, language, security (CORS, Helmet, rate limits), validate, errorHandler,
    │                        auth (authenticate, requireRole, assertBranchScope)
    ├── shared/              errors, dbErrors, response, pagination, logger, enums (API <-> database values)
    ├── modules/             one folder per feature module (sections 7, 8 and 10); health/ is the smallest example
    │   ├── health/          health.routes.js / .controller.js / .service.js / .repository.js
    │   └── identity/        /auth endpoints: the four layers + schemas, passwordHasher, tokenService, mailService
    └── jobs/                scheduler.js + auto-check-out, loyalty-cycle, freed-slot-notification (section 7.1)
```

The folder layout follows Figure 28 of the Software Architecture Document. The database scripts are not here: they are the separate `src/database/` folder, next to `src/client/` and `src/server/`.

New feature = new folder in `modules/` with the same four files (`<name>.routes.js`, `.controller.js`, `.service.js`, `.repository.js`), then one line in `routes.js`.

## 4. Conventions (shared by all modules)

- **Base URL:** `/api/v1`. The contract is the *FITLife API Contract Specification* in `docs/analysis and design/`; these helpers implement its conventions.
- **Success:** `{ "data": ..., "meta": ... }` (`shared/response.js`).
- **Error:** `{ "error": { "code", "message", "details"?, "requestId" } }`. Throw the helpers from `shared/errors.js` (`notFound()`, `forbidden()`, `conflict(code, msg)`, ...). `message` is `{ vi, en }` and the handler picks the language from `Accept-Language` (Vietnamese default). Codes are the ones in the contract (`VALIDATION_ERROR`, `DUPLICATE_VALUE`, `PT_SLOT_TAKEN`, ...). Anything unexpected becomes `INTERNAL_ERROR` (500); stack traces and SQL text are only logged, never sent.
- **Status codes:** 400, 401, 403, 404, 409 (business rule / state), 422 (validation), 429, 500, 503, as in the contract.
- **Lists:** `pageQuery` (page, pageSize ≤ 100), `offsetOf`, `buildMeta` in `shared/pagination.js`; `created(res, data, location)` sets the `Location` header.
- **Validation:** `validate({ params, query, body })` with zod schemas (`middleware/validate.js`, errors become `details: [{ field, code, message }]`). Read parsed query values from `req.validatedQuery`.

  ```js
  router.post('/', validate({ body: z.object({ name: z.string().min(1) }) }), controller.create);
  ```
- **SQL:** always parameterised through `query(executor, text, params)` in `db/unitOfWork.js`; never concatenate strings.
- **Transactions:** a service that changes several tables wraps the work in `withTransaction(async (tx) => { ... })` (it may run twice after a deadlock, so no outside side effects inside), passing `tx` to each repository call. Everything commits or rolls back together. Use `{ isolation: 'SERIALIZABLE' }` for booking-style checks.
- **Database errors:** unique violations become `409 DUPLICATE_VALUE`, trigger/FK/CHECK violations `409 BUSINESS_RULE_VIOLATION`, deadlocks are retried once then `503 SERVICE_UNAVAILABLE` (`shared/dbErrors.js`). These are a safety net: services should check the rule first and return the specific contract code (e.g. `PT_SLOT_TAKEN`).
- **Business rules the database cannot enforce** (see the end of `src/database/triggers/03-integrity-triggers.sql`) belong in the **service** layer, for example "no two time slots with the same start and end time".
- The driver is configured with `enableArithAbort: true`, required by the indexed views.

## 5. Security & logging

- `helmet` security headers, CORS limited to `CORS_ORIGINS`, JSON body limit 1 MB, a general rate limit of 300 requests/minute per IP, and `X-Powered-By` disabled.
- Structured logs with `pino` (pretty in development, JSON in production). Every request gets an `X-Request-Id`, which is also returned in error bodies. The `Authorization` header and password fields are redacted.
- Login, password change and password recovery are limited to 10 requests/minute per IP.
- Every `/api/v1` request passes through `attachUser` (`app.js`): with a Bearer token it runs `authenticate` (section 6); without one the request goes on without `req.user`, and `requireRole` then answers `401`. Other modules may use the aliases `authorize` / `allow` (= `requireRole`) and `optionalAuthenticate` (= `attachUser`); `middleware/rbac.js` adds `requireAuth` and `resolveBranchScope` on top of `req.user`.

## 6. Authentication and roles

Endpoints of the identity module (`/api/v1/auth`, API Contract Table 13): `POST /login`, `POST /logout`, `GET /me`, `POST /password/change`, `POST /password/forgot`, `POST /password/reset`.

- **Login:** email + password, checked against the bcrypt hash. Only Active accounts and, for staff, Working employees can log in. The answer holds a JWT (`accessToken`, 8 hours) and the user (`accountId`, `role`, `personId`, `fullName`, `branchId`). The client sends it as `Authorization: Bearer <token>`.
- **Seed accounts:** every account of `06-demo-seed.sql` uses the password `abc123`, for example `nam.nguyen@gmail.com` (Admin), `bao.tran@gmail.com` (Branch Manager), `lan.vo@gmail.com` (Receptionist), `huy.pham@gmail.com` (PT), `chi.huynh@gmail.com` (Instructor), `hung.hoang@gmail.com` (Member). `tung.pham@gmail.com` has left and is rejected.
- **Protecting an endpoint:** add `authenticate`, then `requireRole(...)` with the API role values (`MEMBER`, `RECEPTIONIST`, `PT`, `INSTRUCTOR`, `BRANCH_MANAGER`, `ADMIN`). `req.user` then holds `{ accountId, role, personId, fullName, branchId, branchName }`, read from the database on every request.

  ```js
  const { authenticate, requireRole } = require('../../middleware/auth');
  router.get('/', authenticate, requireRole('BRANCH_MANAGER', 'ADMIN'), controller.list);
  ```
- **Branch scope:** in a service, `assertBranchScope(req.user, branchId)` throws `403 BRANCH_SCOPE_VIOLATION` when a Receptionist or Branch Manager asks for another branch. The Admin has no branch limit.
- **Session revocation:** there is no session table. `authenticate` rejects a token with `401 SESSION_REVOKED` when the account is no longer Active, the employee no longer Working, the role changed, or the password changed (the token carries a fingerprint of the password hash, `pwdFp`). Locking an account or terminating an employee therefore takes effect at the next request.
- **Password recovery:** `forgot` always answers 202 with the same message. For an active account it sends a link `CLIENT_URL/pages/public/reset-password.html#token=...`, valid 30 minutes and usable once. Without `SMTP_HOST` the link appears in the server log.
- **Password rules:** 8 to 72 characters with at least one letter and one digit. Never log or return a password or a hash.

## 7. Modules, scheduled jobs and tests

Every module is mounted under `/api/v1` in `src/routes.js`. Sections 7, 8 and 10 describe them; the full request and response bodies are in the API Contract v1.2.

### Accounts, staff, schedules, members and exercise library (S3-15, S4-01, S4-04)

| Module folder | Endpoints (API Contract v1.2) | Roles | Use cases |
|---|---|---|---|
| `modules/identity/` | `/auth/*` (section 6), `PATCH /accounts/{id}/status` (lock / unlock) | Admin for lock / unlock | UC 2.2 - 2.5, 2.25 |
| `modules/staff/` | `GET/POST /employees`, `GET/PATCH /employees/{id}`, `GET/POST /employees/{id}/branch-assignments`, `POST /employees/{id}/terminate`, `PATCH /employees/{id}/salary`, `GET /salary-report`, `GET /pt-commissions` | Admin writes and reads the salary report; Branch Manager lists the employees of their branch; each staff member reads their own record; PT commissions: the PT (own) and Admin | UC 2.1, 2.25, 2.27 - 2.29, 2.37 |
| `modules/workSchedule/` | `GET/POST /work-shifts`, `PATCH/DELETE /work-shifts/{id}`, `GET/POST /work-schedules`, `POST /work-schedules/{id}/cancel` | Shifts: Admin; work schedules: created and cancelled by the Branch Manager (own branch); read by staff | UC 2.16, 2.26 |
| `modules/timeSlot/` | `POST /time-slots`, `PATCH/DELETE /time-slots/{id}` (`GET /time-slots` is in `booking`) | Admin | UC 2.24 |
| `modules/member/` | `GET/PATCH /members/{id}` (profile) | The Member (own profile), Receptionist, Branch Manager, Admin | UC 2.5 |
| `modules/bodyMeasurement/` | `GET/POST /members/{id}/body-measurements`, `PATCH /members/{id}/body-measurements/{date}` | Receptionist records and corrects; Member (own), Receptionist and PT read | UC 2.50, 2.51 |
| `modules/exercise/` | `GET /exercises`, `GET /exercises/{id}`, `POST /exercises`, `DELETE /exercises/{id}` | Admin writes; Members read | UC 2.52, 2.53 |

### Branches, check-in and loyalty (S3-18, SCRUM-75)

| Module folder | Files | Endpoints (API Contract v1.2) | Use cases |
|---|---|---|---|
| `modules/branch/` | `branch.*` | `GET/POST /branches`, `GET/PATCH /branches/{id}`, `PUT /branches/{id}/amenities`, `GET/POST /amenities`, `PATCH /amenities/{id}` | UC 2.6, 2.23 |
| `modules/membership/` | `check-in.*`, `package-validity.js` | `GET /check-ins/eligibility`, `POST /check-ins`, `POST /check-ins/check-out`, `GET /check-ins`, `GET /branches/{id}/occupancy` | UC 2.20, 2.21, 2.22 |
| `modules/sales/` | `loyalty.*` | `GET/POST /member-tiers`, `PATCH/DELETE /member-tiers/{id}`, `GET /members/{id}/loyalty` | UC 2.8, 2.40, 2.41 |

The module folders follow the components of SAD v1.0 (Membership & Check-in, Sales, Inventory & Loyalty, Branch & Catalogue).
Other modules call a feature only through its **service**:

- `modules/sales/loyalty.service.js` is the tier rule service of the invoice transaction (S3-17): inside the
  checkout `withTransaction`, call `prepareMemberForInvoice(tx, memberId, issuedAt)` before inserting the invoice
  (tier discount, INV-09) and `addInvoicePoints(tx, { memberId, totalAmount, issuedAt })` after it (points and tier
  upgrade, LOY-02/04/05). The year-start rule (LOY-06) is applied first when the member's points year is old.
- `modules/membership/package-validity.js` gives check-in the valid purchased packages of a Member. It reads
  `dbo.fn_PurchasedPackage_State`, the same rule as the check-in trigger and the `membership` service.

### 7.1 Scheduled jobs (`src/jobs/`, node-cron, time zone Asia/Ho_Chi_Minh)

| Job | When | What |
|---|---|---|
| `auto-check-out` (UC 2.21, F1) | every minute, and at start-up | Closes every open check-in whose branch has closed, with the closing time as exit time (`sp_CloseOpenCheckIns`). Branches close at different times that the Admin can change, so one per-minute job replaces one schedule per branch |
| `loyalty-cycle` (UC 2.41, F2) | 1 January 00:05, and at start-up | Tier from last year's points, points to 0, new points year (`sp_ApplyLoyaltyYearStart`). Members already processed are skipped; retried 3 times after a failure |
| `freed-slot-notification` (UC 2.48, REQ-05) | every minute | Emails the Members with a matching Pending booking request when a PT slot is freed (queued by `booking/freedSlots.queueFreedSlot`, section 8) |

Only one running API may have `SCHEDULER_ENABLED=true`.

### 7.2 Tests

```bash
npm run test:unit   # no database
npm test            # every test; the root-level *.api.test.js use the database of .env

npm run test:coverage            # every test that needs no database, with coverage -> coverage/unit/
npm run test:agent -- booking    # testing agent: writes the missing unit tests of a module, runs them, makes the report
```

System test coverage (the API runs with coverage on while Cypress tests it; needs `.env` and the database), from `docs/test/cypress`:

```bash
npm run cy:coverage              # all specs -> src/server/coverage/system/
```

| File in `coverage/unit/`, `coverage/system/` or `coverage/agent/<module>/` | Content |
| --- | --- |
| `index.html` | Coverage of each file, line by line |
| `modules.md` | Statements/lines, functions and branches per module (V8 counts statements as lines) |
| `test-report.csv` (not for `system`) | Component, test file, test case, Passed/Failed: open in Excel and copy into the unit test report (S5-34) |

`coverage/` is not committed. The numbers the module owners start from are in [`docs/test/FITLife_S5-14_Coverage_Baseline.md`](../../docs/test/FITLife_S5-14_Coverage_Baseline.md). The repository has no Python code any more (the assistant runs in the API, `src/modules/assistant`), so `coverage.py` is not used.

Which tests need a database, and how to run the SQL integration suites, is explained in [tests/README.md](tests/README.md). For this module group the service tests cover check-in checks, double check-in, 500 check-ins at peak, check-out, auto check-out, occupancy and scope, tier rules, points and upgrade, and the year-start rule; the earlier test cases are in `docs/test/FITLife_S3-18_Module_Test_Cases.md`.

### 7.3 `DEV_AUTH` (development only, off by default)

Real login exists (section 6), so `DEV_AUTH=false` is the normal setting and the only one allowed in production (the API refuses to start otherwise). For a quick local test without logging in, `DEV_AUTH=true` makes the API accept the caller in an `X-Dev-User` header when no Bearer token is sent:

```bash
curl -H 'X-Dev-User: {"role":"RECEPTIONIST","personId":2,"branchId":1}' "http://localhost:3000/api/v1/check-ins/eligibility?phone=0901234567"
```

Seed data: Receptionist Võ Ngọc Lan = employee 2 at branch 1; Admin = employee 6. The frontend's *Developer preview* mock session sends this header (`js/core/devSession.js`). Role and branch checks (`middleware/rbac.js`) work the same way with either source of `req.user`.

## 8. Modules: packages, PT booking and group classes (S3-16, S4-02)

| Module | Endpoints (API Contract v1.2) | Notes |
|---|---|---|
| `catalogue` | `GET /packages`, `GET /packages/{id}` (public), `POST /packages`, `PATCH /packages/{id}` (ADM) | Package types `GYM`, `GROUP_CLASS`, `PT`, `SPA`. `409 PACKAGE_ALREADY_SOLD` when the duration or the sessions of a sold package change (PKG-03) |
| `membership` | `GET /members/{id or me}/purchased-packages`, `GET /purchased-packages/{id}` | State (`VALID`, `EXPIRED`, `USED_UP`), start date (= invoice date) and end date are derived by `dbo.fn_PurchasedPackage_State`. A PT package has no assigned PT (PKG-07) |
| `booking` (Table 17) | `GET /pt-trainers`, `GET /time-slots`, `GET /purchased-packages/{id}/available-slots`, `GET/PUT /purchased-packages/{id}/training-plan`, `GET .../training-plan/file`, `POST/GET /pt-appointments`, `GET /pt-appointments/{id}`, `POST /pt-appointments/{id}/cancel`, `/absence`, `/complete`, `/rating`, `GET /pt-ratings`, `POST/GET /pt-booking-requests`, `POST /pt-booking-requests/{id}/close` | Codes `PT_SLOT_TAKEN`, `MEMBER_SLOT_OVERLAP`, `NO_SESSIONS_LEFT`, `PACKAGE_NOT_VALID`, `WORK_SCHEDULE_NOT_SCHEDULED`, `SLOT_ALREADY_STARTED`, `WEEKLY_LIMIT_REACHED`, `DAILY_LIMIT_REACHED`, `TRAINING_PLAN_REQUIRED`, `TRAINER_NOT_WORKING`, `CANCEL_WINDOW_PASSED`, `APPOINTMENT_STATE_INVALID`, `APPOINTMENT_NOT_STARTED`, `SESSION_NOT_ENDED`, `NO_SESSION_COMMISSION`, `NOT_COMPLETED`, `ALREADY_RATED`, `PT_SLOT_AVAILABLE`, `DUPLICATE_REQUEST`, `REQUEST_STATE_INVALID`, `NOT_A_PT_PACKAGE`, `PLAN_UPLOAD_NOT_ALLOWED` |
| `groupClass` (Table 25) | `GET/POST /group-class-categories`, `PATCH/DELETE /group-class-categories/{id}`, `POST /group-classes`, `PATCH/DELETE /group-classes/{id}`, `GET/POST /group-sessions`, `GET /group-sessions/{id}`, `POST /group-sessions/{id}/reassign`, `/cancel`, `/complete`, `/registrations`, `/cancel-registration` | Codes `DUPLICATE_VALUE`, `IN_USE`, `INSTRUCTOR_NOT_ELIGIBLE`, `INSTRUCTOR_SLOT_TAKEN`, `SLOT_OUTSIDE_HOURS`, `SLOT_ALREADY_STARTED`, `SESSION_STATE_INVALID`, `SESSION_NOT_ENDED`, `SESSION_FULL`, `PACKAGE_NOT_VALID`, `MEMBER_SLOT_OVERLAP`, `ALREADY_REGISTERED`, `MEMBER_ACCOUNT_DISABLED`, `NOT_REGISTERED`; a capacity above the branch maximum is `422` |

Roles of the group class endpoints: categories and classes are written by the Admin and read by every logged-in user; sessions are created, given to another instructor and cancelled by the Branch Manager (own branch) or the Admin; an Instructor (role `INSTRUCTOR`) reads and completes only their own sessions; a Receptionist reads the sessions of the branch; a member reads the whole timetable (any branch), lists their own registrations with `mine=true`, and registers or cancels with a GroupClass package.

Services other modules call (never their repositories):

- `booking.service.getCommission({ month: 'yyyy-MM', trainerId?, branchId? })` - PT commission view and salary report: one line per completed session with its stored commission and the branch of the session, plus totals by branch.
- `booking/freedSlots.queueFreedSlot({ date, timeSlotId, branchId })` - call it after the commit of any change that frees a PT slot (cancellation, transfer, termination); the job `freed-slot-notification` emails the members with a matching Pending request (REQ-05).

How PT booking stays consistent: `book()` runs one `SERIALIZABLE` transaction, locks the purchased package, checks every rule (including 3 per week and 1 per day, PT-02, REQ-03) and returns the specific code, then inserts the appointment. The trigger `TR_PTAppointment_Rules` takes the session with a conditional update (never below 0 or above `TotalSessions`), and the filtered unique index `UQ_PTAP_Slot` keeps one non-cancelled appointment per work schedule + time slot, so two members booking the same slot at the same moment get one `201` and one `409 PT_SLOT_TAKEN`.

How group registration stays consistent: `register()` runs one `SERIALIZABLE` transaction that locks the `GROUP_SESSION` row (`UPDLOCK, HOLDLOCK`), counts the Registered places and inserts (or re-activates, GRP-11) the registration, so the Registered places never exceed the capacity (GRP-09): two members taking the last place at the same moment get one `201` and one `409 SESSION_FULL`. A member never has a PT appointment and a group session, or two group sessions, on the same date and time slot (`vw_Member_PTSlot`, `vw_Member_GroupSlot`, GRP-10). Cancelling a session cancels its registrations in the trigger `TR_GroupSession_Rules`, and the members are emailed after the commit.

> SQL Server rejects `OUTPUT INSERTED.x` (without `INTO`) on a table that has triggers; read new ids with `SELECT CAST(SCOPE_IDENTITY() AS INT)` instead.

Tests: `npm test` runs `tests/**/*.test.js`; `pt-booking.api.test.js` and `group-class.api.test.js` call the API against the database of `.env` (build and seed it first). They create their own work schedules, packages, sessions and a second instructor (`instructor.test@fitlife.test`), so they can be run again; use a test database (`DB_NAME`) if you do not want these rows in your own FITLifeDB.

## 9. Troubleshooting

When the server cannot start it logs `Cannot start server (check .env and that SQL Server is running)` followed by the error `code` and `message`. Common cases:

| Error in the log | Likely cause | Fix |
|---|---|---|
| `Invalid environment configuration` + a variable name | `.env` missing, or a value is empty or wrong | Create `.env` (section 1) and fill in the variable shown |
| `JWT_SECRET: must have at least 32 characters` | `JWT_SECRET` is empty or too short | Generate one (section 1) and put it in `.env` |
| Every call returns `401 SESSION_REVOKED` after a database rebuild | The token was issued before the rebuild (account data changed) | Log in again |
| `forgot` returns `503 SERVICE_UNAVAILABLE` | `SMTP_HOST` is set but the mail server cannot be reached or the login is wrong | Check the SMTP settings, or leave `SMTP_HOST` empty in development |
| `ETIMEOUT` – `Failed to connect to localhost:1433 in 15000ms` | SQL Server service stopped, TCP/IP disabled, wrong port, or firewall | Start the SQL Server service; enable TCP/IP and check the port (database README, 3.2); check `DB_PORT` |
| `EINSTLOOKUP` – `Port for SQLEXPRESS not found in localhost` | `DB_INSTANCE` is set but the SQL Server Browser service is stopped | Start SQL Server Browser, or give the instance a fixed port and leave `DB_INSTANCE` empty (database README, 3.2) |
| `ESOCKET` – `Could not connect (sequence)` | Nothing is listening on that host/port (TCP/IP disabled or wrong port) | Same as `ETIMEOUT` |
| `ELOGIN` – `Login failed for user 'sa'` | Mixed Mode is off, the password is wrong, the `sa` login is disabled, **or** the database in `DB_NAME` does not exist / the login has no user in it (the Node.js driver reports a missing database as a login failure too) | Run the `sqlcmd` test below: if `-Q` works but `-d FITLifeDB` fails, it is the database (see next row); otherwise enable Mixed Mode and restart the service (database README, 3.1), check `DB_PASSWORD`, enable `sa` |
| `Cannot open database "FITLifeDB" requested by the login` (shown by `sqlcmd` / SSMS) | `FITLifeDB` not created yet, `DB_NAME` spelled differently, or `fitlife_app` has no user in `FITLifeDB` | Run `src/database/run-all.ps1`; keep `DB_NAME=FITLifeDB`; for `fitlife_app` run the `CREATE USER` script (database README, 3.3) |
| `ESOCKET` – `self-signed certificate` | Local SQL Server uses its own certificate | Keep `DB_TRUST_SERVER_CERT=true` locally |
| `EADDRINUSE` | Port 3000 is already used by another program | Stop that program or set another `PORT` |

To test the login outside Node.js, run (named instance: `-S "localhost\SQLEXPRESS"`):

```bash
sqlcmd -S "localhost,1433" -U sa -P "<password>" -C -Q "SELECT name FROM sys.databases"
```

```bash
sqlcmd -S "localhost,1433" -U sa -P "<password>" -C -d FITLifeDB -Q "SELECT COUNT(*) FROM sys.tables"
```

If the first command fails, the problem is the SQL Server settings or the login, not the backend. If only the second fails, the database is missing (it should print `30`).

## 10. Package sales, POS checkout, retail, inventory and reports (S3-17, S4-03)

| Module folder | Main endpoints | Use cases |
|---|---|---|
| `modules/catalog/` | Products, variants, product and package images | UC 2.30 |
| `modules/inventory/` | Branch stock, restock, stock correction, low-stock list | UC 2.30 |
| `modules/sales/` | POS lookups (member, products, packages), `POST /invoices`, invoice list and detail, `POST /purchased-packages/{id}/spa-visits` | UC 2.31, 2.32, 2.54 |
| `modules/reporting/` | `/reports/revenue`, `/reports/best-sellers`, `/reports/top-packages`, `/branches/{id}/daily-revenue`, membership growth, peak hours, PT ratings | UC 2.32 - 2.36 |

### 10.1 Invoice rules

- `totalAmount = subtotal - round(subtotal * tierDiscountPercent / 100) - discountAmount`, in whole VND; **no VAT** (INV-08).
- Points: `floor(totalAmount / 100000)` for a Member. A walk-in buyer gets no discount and no points and cannot buy packages.
- `POST /invoices` needs an `Idempotency-Key` header and `expectedTotalAmount`, with `memberId`, `newMember` or neither (walk-in). The employee and branch come from the logged-in user and their active branch assignment. An identical retry within ten minutes returns the first result (kept in one API process).
- One transaction: optional new Member (`sp_CreateMember`, with a random unknown password; the Member sets a password through password recovery), `sp_CreateInvoice` (purchased packages activated on the invoice date, stock decreased by trigger, points and tier upgrade), then a check of the saved total against `expectedTotalAmount`. Any failure or mismatch rolls everything back. Do not call a second package or loyalty writer for the same sale.
- The response for a new Member holds only `memberId` and `accountId`; no password or hash is returned or logged.

### 10.2 Inventory, Spa visits and reports

- Branch Managers restock and correct stock at their own branch, Admins at every branch; Receptionists only read stock. Roles are checked again against the database inside the transaction.
- A Spa visit uses one session of a valid Spa package (`sp_ConfirmSpaVisit`); a package with no session left is rejected.
- Revenue uses `INVOICE.TotalAmount` after discounts. Best-seller revenue spreads that amount over the invoice lines (rounding remainder on the first line). `GET /reports/top-packages` is Admin-only (`months=6`, `limit=10` by default) and is shown on the Admin dashboard.
- The POS lookup field accepts `FITLIFE:MEMBER:<id>`, `member:<id>` or a Member ID typed or read by a barcode scanner, or an exact phone number. Camera QR scanning is available on the check-in page.

### 10.3 Images and production notes

- Image uploads accept PNG, JPEG and WebP up to 3 MB. In development they are stored in a local folder and served at `/uploads`; in production `IMAGE_UPLOAD_DIR` must point to a persistent folder (the default folder is neither written nor served).
- The API serves `src/client` in every environment, so deploy both folders together. Only a frontend hosted on another origin must be added to `CORS_ORIGINS`.
- A database built before the Spa change needs the current `sp_ConfirmSpaVisit` from `src/database/procedures/05-business-procedures.sql` (run that definition in SSMS), or a rebuild with `run-all.ps1`.

Tests of this part: `npm run test:unit` and `npm run test:api`; the real SQL checkout, concurrency and rollback suite runs with `SQL_TEST_ENABLED=1` (see [tests/README.md](tests/README.md)).
