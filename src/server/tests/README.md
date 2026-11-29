# FITLife – Backend tests

Automated tests of the Express API in `src/server`, written with the built-in Node.js test runner (`node:test`). They complement the manual system tests of the [Test Plan](../../../docs/test/FITLife_Test_Plan_v1.1.docx), whose test cases and reports are in [`docs/test/`](../../../docs/test/).

## 1. Run

From `src/server`, after `npm install`:

```powershell
npm run check       # syntax check of every source file (tests/check-syntax.js)
npm run test:unit   # tests/unit: pure unit tests, no database
npm run test:api    # tests/api: HTTP contract tests with stubbed repositories, no database
npm test            # every *.test.js under tests/, including the root-level API tests that need the database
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
- Never log or assert on passwords or hashes; use the seed accounts (password `abc123`) only in API tests.

Older module-level test cases are kept in [`docs/test/FITLife_S3-15_Module_Test_Cases.md`](../../../docs/test/FITLife_S3-15_Module_Test_Cases.md) and [`docs/test/FITLife_S3-18_Module_Test_Cases.md`](../../../docs/test/FITLife_S3-18_Module_Test_Cases.md).
