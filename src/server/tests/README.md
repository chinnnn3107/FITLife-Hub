# FITLife – Backend tests

Automated tests of the Express API in `src/server`, written with the built-in Node.js test runner (`node:test`). They complement the manual system tests of the [Test Plan](../../../docs/test/FITLife_Test_Plan_v1.1.docx), whose test cases and reports are in [`docs/test/`](../../../docs/test/).

## 1. Run

From `src/server`, after `npm install`:

```powershell
npm run check       # syntax check of every source file (tests/check-syntax.js)
npm run test:unit   # tests/unit: pure unit tests, no database
npm run test:api    # tests/api: HTTP contract tests with stubbed repositories, no database
npm test            # every *.test.js under tests/, including the root-level API tests that need the database
npm run test:coverage          # everything that needs no database, with coverage (coverage/unit)
npm run test:agent -- <module> # testing agent, see section 4
```

The SQL integration suites are skipped unless they are switched on:

```powershell
$env:SQL_TEST_ENABLED = '1'
npm run test:sql    # tests/integration
```

## 2. What needs a database

| Group | Files | Database |
| --- | --- | --- |
| Unit tests | `tests/unit/*.test.js` (checkout, pricing, inventory, idempotency, permissions, reporting, CORS, freed PT slots, commission, contract values) | None |
| Service tests | `tests/*.service.test.js` (account status, branches, check-in, loyalty, staff, salary, work schedules, time slots, exercises, body measurements, member profile, purchased-package scope) | None: in-memory repositories |
| Route tests | `tests/api.routes.test.js`, `tests/rbac.routes.test.js` | None for the checks made before the database (authentication, roles, validation) |
| HTTP contract tests | `tests/api/*.test.js` (retail, functional flows) | None: repositories are stubbed |
| API tests | `tests/*.api.test.js` (PT booking, group classes, time slots, member profile, body measurements) | The `FITLifeDB` of `.env`, built and seeded with `src/database/run-all.ps1` |
| SQL integration | `tests/integration/s3-15.db.test.js` | The `FITLifeDB` of `.env`; changes are rolled back |
| SQL integration | `tests/integration/fitlife-sql.integration.test.js` (checkout, concurrency, rollback, snapshots, revenue) | Creates its own database `FITLifeRetail_Test_<pid>_<timestamp>` and drops it at the end; the login needs `CREATE DATABASE` |

The API tests create their own rows (work schedules, packages, sessions, a second instructor `instructor.test@fitlife.test`, …) so they can be run again. They do add rows to the database of `.env`: point `DB_NAME` at a separate test database if you want to keep `FITLifeDB` unchanged. No test rebuilds or resets `FITLifeDB`.

## 3. Writing a test

- Put a pure function test in `tests/unit/`, a service test with in-memory repositories next to the others as `<module>.service.test.js`, and an HTTP test as `<module>.api.test.js`.
- Shared helpers (`rejectsWith`, `useFakes` / `restoreFakes`, a fake transaction, SQL error builders) are in `tests/helpers.js`; the SQL integration fixtures are in `tests/integration/fitlife/`.
- Name each test after the rule or use-case step it checks (for example `UC 2.11: rejects a second booking on the same slot`), so a failure can be traced to the Use-Case Specification.
- **A unit test never uses a real database, email server, AI service or API key.** Isolate them like this:

  | Dependency | How to replace it |
  | --- | --- |
  | Database, in a service test | `useFakes(repository, { ... })` on the repositories of the service; `restoreFakes` in `afterEach` |
  | Transaction | `useFakes(unitOfWork, { withTransaction: fakeTransaction })`, before the service is required when it destructures the function |
  | Database, in a repository test | Replace `query` of `src/db/unitOfWork` before the repository is required; check the parameters and the mapping |
  | SQL errors | `dbError(2601)`, then `rejectsWith(promise, 409, 'CODE')` |
  | Email | `useFakes(mailService, { ... })` (`src/modules/identity/mailService.js`) |
  | AI model | `useFakes(assistantLlm, { ... })` (`src/modules/assistant/assistant.llm.js`); `tests/helpers.js` also empties `GEMINI_API_KEY` |
  | Current time | `useFakes(clock, { now: () => at('2026-11-15 18:05') })` |

  `npm run test:coverage` and `npm run test:agent` also replace the database, email and AI settings of `.env` with unusable ones, so a test that forgets a fake fails instead of reaching a real service.
- Never log or assert on passwords or hashes; use the seed accounts (password `abc123`) only in API tests.

## 4. Testing agent (S5-14)

```powershell
npm run test:agent -- booking           # one module; several names or "all" also work
```

For each component of the module that has no file in `tests/generated/<module>/`, the agent asks an AI coding agent for a unit test, runs it and lets the AI repair it once. Then it runs every test of the module that needs no database and writes `coverage/agent/<module>/` (`test-report.csv`, `modules.md`, `index.html`).

- It uses [Claude Code](https://claude.com/claude-code) (`claude`, signed in with `/login`): read-only, and not allowed to read `.env`. Set `AGENT_CMD` for another tool: a command that reads the prompt from stdin and prints the test file.
- **Read a generated test before you commit it.** A test that still fails after the repair is kept and reported as Failed: decide whether the test or the code is wrong. Delete the file to generate it again.
- The source of truth of the table below is [`agent/components.js`](agent/components.js). `npm run test:unit` fails when a file of `src/` is in no module.

| Agent (task) | Module | Components |
| --- | --- | --- |
| S5-18 | `identity` | `identity.controller`, `identity.repository`, `identity.routes`, `identity.schemas`, `identity.service`, `mailService`, `passwordHasher`, `tokenService` |
| S5-18 | `staff` | `staff.controller`, `staff.repository`, `staff.routes`, `staff.service` |
| S5-18 | `workSchedule` | `workSchedule.controller`, `workSchedule.repository`, `workSchedule.routes`, `workSchedule.service` |
| S5-18 | `timeSlot` | `timeSlot.controller`, `timeSlot.repository`, `timeSlot.routes`, `timeSlot.service` |
| S5-18 | `member` | `member.controller`, `member.repository`, `member.routes`, `member.service`, `memberAccess` |
| S5-18 | `checkIn` | `auto-check-out.job`, `check-in.controller`, `check-in.repository`, `check-in.routes`, `check-in.service`, `package-validity` |
| S5-19 | `booking` | `freed-slot-notification.job`, `booking.controller`, `booking.repository`, `booking.routes`, `booking.service`, `freedSlots`, `trainingPlans` |
| S5-20 | `branch` | `branch.controller`, `branch.repository`, `branch.routes`, `branch.service` |
| S5-20 | `loyalty` | `loyalty-cycle.job`, `loyalty.controller`, `loyalty.repository`, `loyalty.routes`, `loyalty.service` |
| S5-20 | `groupClass` | `groupClass.controller`, `groupClass.repository`, `groupClass.routes`, `groupClass.service` |
| S5-20 | `bodyMeasurement` | `bodyMeasurement.controller`, `bodyMeasurement.repository`, `bodyMeasurement.routes`, `bodyMeasurement.service` |
| S5-20 | `exercise` | `exercise.controller`, `exercise.repository`, `exercise.routes`, `exercise.service` |
| S5-21 | `catalogue` | `catalogue.controller`, `catalogue.repository`, `catalogue.routes`, `catalogue.service` |
| S5-21 | `membership` | `membership.controller`, `membership.repository`, `membership.routes`, `membership.service` |
| S5-21 | `catalog` | `catalog.repository`, `catalog.routes`, `catalog.service`, `images` |
| S5-21 | `inventory` | `inventory.repository`, `inventory.routes`, `inventory.service` |
| S5-21 | `sales` | `idempotency`, `lookup.repository`, `lookup.routes`, `pricing`, `sales.repository`, `sales.routes`, `sales.service`, `salesSchemas`, `salesUtils` |
| S5-21 | `reporting` | `analytics.repository`, `reporting.repository`, `reporting.routes`, `reporting.service` |
| S5-21 | `assistant` | `assistant.controller`, `assistant.llm`, `assistant.repository`, `assistant.routes`, `assistant.service` |
| S5-14 | `shared` | `clock`, `dates`, `dbErrors`, `enums`, `errors`, `logger`, `pagination`, `response`, `time` |
| S5-14 | `middleware` | `auth`, `authenticate`, `devAuth`, `errorHandler`, `language`, `requestId`, `security`, `validate` |
| S5-14 | `config` | `env` |
| S5-14 | `app` | `app`, `pool`, `unitOfWork`, `scheduler`, `health.controller`, `health.repository`, `health.routes`, `health.service`, `routes`, `server` |

Older module-level test cases are kept in [`docs/test/FITLife_S3-15_Module_Test_Cases.md`](../../../docs/test/FITLife_S3-15_Module_Test_Cases.md) and [`docs/test/FITLife_S3-18_Module_Test_Cases.md`](../../../docs/test/FITLife_S3-18_Module_Test_Cases.md).
