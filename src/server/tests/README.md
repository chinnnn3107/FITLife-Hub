# Retail verification

The reviewed implementation follows INV-08 without VAT. New-member responses contain account/member identifiers only. Stock writes allow Branch Manager and Admin, with branch scoping enforced for managers.

## Current results

| Check | Result | Limit |
| --- | --- | --- |
| JavaScript syntax | Passed: 136 files | Includes frontend dictionaries repaired after merge |
| Retail unit tests | Passed: 60 tests | Transaction adapters and repositories are simulated |
| Existing Branch, Check-in and Loyalty service tests | Passed: 46 tests | No real SQL connection is used |
| HTTP suite | Blocked: missing nodemailer | Merged Auth dependencies need npm install; not counted as passed |
| Real SQL and timing | Not run | Requires SQL_TEST_ENABLED=1 and CREATE DATABASE permission |
| Browser UI after this correction | Not rerun | Previous VAT-era fixture checks do not verify this version |

Unit coverage includes no-tax invoice totals and rounding, point boundaries, duplicate-request handling, unchanged data after injected failures, password/hash exclusion from new-member responses, rollback when the database total differs, Admin stock writes without an assignment, manager branch boundaries, inactive accounts and rolling six-month reporting.

The SQL suite bootstraps the approved schema without VAT columns and calls the original sp_CreateInvoice signature. It checks successful checkout, real rollback after an injected loyalty failure, simultaneous last-stock sales, immutable prices, new-member PT package creation, inventory correction and invoice/revenue reconciliation. It also measures full HTTP invoice creation with a warmed pool. No timing result or real-database atomicity claim is made until that suite runs successfully.

## Run

From src/server:

```powershell
npm install
npm run check
npm run test:unit
npm run test:api
$env:SQL_TEST_ENABLED = '1'
npm run test:sql
```

The last suite uses a unique FITLifeRetail_Test_<pid>_<timestamp> database and removes only the database it created. It does not reset FITLifeDB. The shared root-level pt-booking.api.test.js separately targets the configured FITLifeDB and adds demo rows; run that broader suite only against an intended test database.

No application database update, credentials change or commit was performed as part of this correction. See the backend README if the earlier VAT extension was already installed locally.
