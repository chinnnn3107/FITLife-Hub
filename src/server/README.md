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
    ├── server.js            Starts the pool and HTTP server, graceful shutdown (Scheduler later)
    ├── app.js               Express app: middleware order, /health, /api/v1, error handlers
    ├── routes.js            Registers each feature module's router under /api/v1
    ├── config/              env.js (validated settings)
    ├── db/                  pool.js (mssql pool), unitOfWork.js (withTransaction, query)
    ├── middleware/          requestId, language, security (CORS, Helmet, rate limits), validate, errorHandler,
    │                        auth (authenticate, requireRole, assertBranchScope)
    ├── shared/              errors, dbErrors, response, pagination, logger, enums (API <-> database values)
    ├── modules/             one folder per feature module (identity, membership, booking, sales, staff,
    │   │                    branch, reporting, assistant); health/ is the smallest example
    │   ├── health/          health.routes.js / .controller.js / .service.js / .repository.js
    │   └── identity/        /auth endpoints: the four layers + schemas, passwordHasher, tokenService, mailService
    └── jobs/                Scheduler jobs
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
- **Seed accounts:** every account of `06-demo-seed.sql` uses the password `abc123`, for example `william.hayes@gmail.com` (Admin), `michael.turner@gmail.com` (Branch Manager), `emily.carter@gmail.com` (Receptionist), `james.parker@gmail.com` (PT), `sophia.ramirez@gmail.com` (Instructor), `adam.nelson@gmail.com` (Member). `andrew.collins@gmail.com` has left and is rejected.
- **Protecting an endpoint:** add `authenticate`, then `requireRole(...)` with the API role values (`MEMBER`, `RECEPTIONIST`, `PT`, `INSTRUCTOR`, `BRANCH_MANAGER`, `ADMIN`). `req.user` then holds `{ accountId, role, personId, fullName, branchId, branchName }`, read from the database on every request.

  ```js
  const { authenticate, requireRole } = require('../../middleware/auth');
  router.get('/', authenticate, requireRole('BRANCH_MANAGER', 'ADMIN'), controller.list);
  ```
- **Branch scope:** in a service, `assertBranchScope(req.user, branchId)` throws `403 BRANCH_SCOPE_VIOLATION` when a Receptionist or Branch Manager asks for another branch. The Admin has no branch limit.
- **Session revocation:** there is no session table. `authenticate` rejects a token with `401 SESSION_REVOKED` when the account is no longer Active, the employee no longer Working, the role changed, or the password changed (the token carries a fingerprint of the password hash, `pwdFp`). Locking an account or terminating an employee therefore takes effect at the next request.
- **Password recovery:** `forgot` always answers 202 with the same message. For an active account it sends a link `CLIENT_URL/pages/public/reset-password.html#token=...`, valid 30 minutes and usable once. Without `SMTP_HOST` the link appears in the server log.
- **Password rules:** 8 to 72 characters with at least one letter and one digit. Never log or return a password or a hash.

## 7. Modules, scheduled jobs and tests (S3-18, SCRUM-75)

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
- `modules/membership/package-validity.js` is a temporary adapter for the purchased-package validity check of S3-16;
  replace its body with a call to that service when it is merged.

### 7.1 Scheduled jobs (`src/jobs/`, node-cron, time zone Asia/Ho_Chi_Minh)

| Job | When | What |
|---|---|---|
| `auto-check-out` (UC 2.21, F1) | every minute, and at start-up | Closes every open check-in whose branch has closed, with the closing time as exit time (`sp_CloseOpenCheckIns`). Branches close at different times that the Admin can change, so one per-minute job replaces one schedule per branch |
| `loyalty-cycle` (UC 2.41, F2) | 1 January 00:05, and at start-up | Tier from last year's points, points to 0, new points year (`sp_ApplyLoyaltyYearStart`). Members already processed are skipped; retried 3 times after a failure |

### 7.2 Tests

```bash
npm test          # node:test, no database needed (in-memory repositories + HTTP checks before the database)
```

The tests cover the service rules (check-in checks, double check-in, 500 check-ins at peak, check-out, auto check-out,
occupancy and scope, tier rules, points and upgrade, year-start rule) and the role and validation checks of every new
endpoint. The test cases and results are listed in `docs/test/FITLife_S3-18_Module_Test_Cases.md`.

### 7.3 Calling the API before the authentication task exists (`DEV_AUTH`)

Until the JWT `AuthMiddleware` of S3-15 is merged, start the API with `DEV_AUTH=true` in `.env` and send the caller
in a header (same fields as the JWT claims). Seed data: Receptionist Emily Carter = employee 2 at branch 1; Admin = employee 6.

```bash
curl -H 'X-Dev-User: {"role":"RECEPTIONIST","personId":2,"branchId":1}' "http://localhost:3000/api/v1/check-ins/eligibility?phone=0901234567"
```

The frontend sends this header automatically for a developer mock session (`js/core/devSession.js`).
`middleware/rbac.js` (`requireRole`, branch scope) reads `req.user` and does not change when the real middleware arrives.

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


## Retail checkout

Retail follows API Contract v1.2 and INV-08: totalAmount = subtotal - round(subtotal * tierDiscountPercent / 100) - discountAmount. All amounts are whole VND. No VAT is added. Member points are floor(totalAmount / 100000); walk-in buyers have no discount, no points and cannot buy packages.

### Database compatibility

The four SQL scripts in schema/01, views/04, procedures/05 and seed/06 are restored to the approved SCRUM-68 baseline (44c3adb). The VAT migration is removed. The API works with that existing database: it does not read or write VAT columns and calls sp_CreateInvoice using its original parameters. expectedTotalAmount remains an API field, checked in the Node transaction, not a stored-procedure parameter. Node holds price/tier reads for the transaction and verifies the saved total before commit; a mismatch rolls everything back and requires payment reconfirmation. No change to the approved SQL procedure is required.

If the earlier VAT extension was already installed on a development database, stop the API and restore the approved views/04-derived-views.sql and procedures/05-business-procedures.sql through SSMS before using this version. Do not rebuild the database, rewrite immutable invoices, or drop columns containing historical data. Extra VAT columns can remain unused. Existing invoices keep their originally saved TotalAmount, and reports continue to use that historical total. An old VAT-adding procedure will be rejected by the transaction's final-total check rather than silently charging an extra amount. These notes do not run any database update.

### Local development and production

For an existing v1.2 development database, apply the updated `sp_ConfirmSpaVisit` definition from `src/database/procedures/05-business-procedures.sql` in SSMS before testing Spa visits. Select the definition through its next `GO` in the correct database. This changes the procedure definition only.

- Configure the SQL login, JWT_SECRET and shared Auth/recovery settings in .env, install dependencies with npm install and start with npm start.
- In development, the API serves the frontend at http://localhost:3000 and local uploaded images at /uploads. This is a local convenience, not production frontend hosting.
- In production, the API does not serve the client directory. Host the client separately and allow its origin through CORS_ORIGINS.
- Image uploads accept PNG/JPEG/WebP up to 3 MB. Production requires IMAGE_UPLOAD_DIR to point to a persistent mounted directory, or an external storage adapter. The default ephemeral upload directory is neither accepted for writes nor served in production.
- Demo accounts use password abc123: emily.carter@gmail.com (Receptionist), michael.turner@gmail.com (Branch Manager), william.hayes@gmail.com (Admin).
- A scanner can enter FITLIFE:MEMBER:1, member:1 or a numeric Member ID into the POS lookup field; phone lookup is exact. Camera scanning is not implemented.

### Checkout and integrations

POST /invoices requires Idempotency-Key and expectedTotalAmount, with either memberId, newMember or neither. The issuing employee and branch come from the authenticated identity and active database assignment. Identical retries share the first result for ten minutes in one API process; durable or multi-instance idempotency remains outside this foundation.

The temporary Member/Purchased Package adapters still call sp_CreateMember and sp_CreateInvoice inside one shared SQL transaction. Member creation hashes an unknown random password; the response contains only newMember.memberId and newMember.accountId. No password or hash is returned or intentionally logged. The member sets their password through the shared S3-15 recovery flow; configure its mail delivery and recovery UI separately. Checkout does not send recovery emails itself.

sp_CreateInvoice already creates purchased packages, decreases branch stock through the product-line trigger, adds points and raises the tier. Do not also call S3-16 createForInvoice or a second loyalty writer for the same sale. Replacing the foundation adapter with the shared service must keep every write in the same transaction and remove the corresponding SQL writes, not duplicate them.

### Inventory and reports

Branch Managers can restock and correct inventory at their assigned branch; Admins can do so across branches without a branch assignment. Both roles are rechecked against active database accounts inside the transaction. Receptionists have read-only stock access.

Revenue is computed from INVOICE.TotalAmount after discounts. Best-seller revenue allocates that final amount proportionally across invoice lines and assigns the rounding remainder to the first line. GET /reports/top-packages is Admin-only, with months=6 and limit=10 by default, and ranks packages across all branches by allocated revenue over the rolling period. The Admin dashboard displays that six-month report independently of the main report's date filters.

### Verification

Run npm run check, npm run test:unit and npm run test:api. The SQL integration suite runs only when SQL_TEST_ENABLED=1 and needs a login permitted to CREATE DATABASE; it creates and removes its own uniquely named test database. It never rebuilds FITLifeDB. Real rollback/concurrency checks and the under-one-second HTTP timing gate remain unverified until that suite passes. Current evidence is recorded in tests/README.md.
