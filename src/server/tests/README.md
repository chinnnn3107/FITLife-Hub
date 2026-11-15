# Retail test evidence

Verified on 15 November 2026, Node.js 24.11.0, Windows.

| Check | Result | Evidence and limits |
| --- | --- | --- |
| JavaScript syntax | Passed | 87 backend, test and frontend JavaScript files parsed using the correct CommonJS/ESM mode |
| Unit and service tests | Passed | 50 tests, 0 failures; includes same-origin module requests, external-origin rejection, VND rounding, VAT, loyalty, branch scope, idempotency and retry state |
| Browser POS smoke check | Passed with fixture API | Real page code: receptionist login, Member QR lookup, package + product cart, preview, payment confirmation guard, one checkout POST, receipt and walk-in restrictions |
| HTTP suite | Blocked by local socket access | Dependencies now load. The suite was attempted, but loopback connections fail with EACCES in this execution environment; the schema-only subtest passes. Do not count this as an HTTP pass. |
| SQL integration and performance | Not run | Opt-in suite is skipped without SQL_TEST_ENABLED=1. No working SQL login / application .env is available; no under-one-second claim has been verified. |
| Git whitespace check | Passed | git diff --check |

The browser fixture used a 1,800,000 VND Gym package and a 150,000 VND product. The page showed subtotal 1,950,000, VAT 156,000, total 2,106,000 and 21 points. Clicking Issue before confirming payment sent no checkout request; confirming payment produced one request and a receipt. This is UI evidence only, not a real SQL checkout.

The transaction adapter in unit tests is intentionally simulated. The real SQL suite independently injects a failing MEMBER update trigger after account/invoice/package/stock writes and checks all counts, stock and points are rolled back. It also tests simultaneous last-stock sales, price snapshots, immutability, direct inventory updates, new-member PT purchases, revenue reconciliation and warmed-pool checkout timing. That suite must pass before declaring SQL atomicity or the performance acceptance criterion verified.

## Commands

Run from src/server after installing the locked dependencies:

```powershell
npm install
npm run check
npm run test:unit
npm run test:api
$env:SQL_TEST_ENABLED = '1'
npm run test:sql
```

For SQL tests, configure DB_SERVER, DB_INSTANCE/DB_PORT, DB_USER and DB_PASSWORD locally in .env. Use a test login permitted to CREATE DATABASE. The suite ignores the application DB_NAME and creates a unique FITLifeRetail_Test_<pid>_<timestamp> database, bootstraps it and removes only that database in cleanup. It never resets FITLifeDB.

Initial npm installation was blocked by ENOTFOUND and missing cached dependencies. Those dependencies are now installed by the user; the remaining automated HTTP limitation is EACCES on loopback connections. Existing dependency versions were preserved. No credentials were written by the agent and no application database migration was executed by the agent.

## Login module loading regression

The user confirmed the real SQL-backed login API succeeds. A browser screenshot then showed native GET form submission with credentials in the URL. Direct middleware reproduction returned 403 for Origin http://localhost:3000 because only separate frontend origins were allowlisted. CORS now permits the request's exact same origin while retaining the allowlist for other origins. Five direct middleware tests pass. The login form uses POST, starts with its submit button disabled until its JavaScript handler attaches, and clears legacy email/password query parameters when the module loads. The HTTP suite includes a regression test for loading the login module graph with a same-origin Origin header; browser confirmation against the user's running server remains pending.
