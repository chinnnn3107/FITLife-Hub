# FITLife – System tests (Cypress)

Automated system and UI tests of the running application (PA5 part c.2): at least 5 scenarios per use case, functional coverage at least 80%. Features and scenarios are listed in [`../FITLife_Feature_Scenario_Mapping.xlsx`](../FITLife_Feature_Scenario_Mapping.xlsx).

## 1. Install (once)

Needs Node.js 22, SQL Server and `src/server/.env` (see [`src/server/README.md`](../../../src/server/README.md)).

```powershell
cd src/server
npm install
cd ../../docs/test/cypress
npm install
Copy-Item cypress.env.example.json cypress.env.json
```

Put the demo password ([`src/database/README.md`](../../../src/database/README.md), section 7) in `cypress.env.json`. The file is not committed.

## 2. Reset the data

> **This deletes every row of `FITLifeDB`** and loads the demo data again. Do not use a database you want to keep.

```powershell
npm run db:reset
```

It asks before it deletes. The default is `localhost\SQLEXPRESS` with the Windows login; change it with `$env:FITLIFE_DB_SERVER`, and set `$env:FITLIFE_DB_USER` to use a SQL login. Dates of the demo data are relative to the day of the reset.

## 3. Run

Start the application in one terminal (it serves the frontend at `http://localhost:3000`):

```powershell
cd src/server
npm start
```

The freed-slot specs (`pt-booking/uc248-*`) read the emails the API writes to its output. For them, start the API with its output in a file and give Cypress that file:

```powershell
cd src/server
node src/server.js *> ../../docs/test/cypress/server.log            # terminal 1
$env:FITLIFE_SERVER_LOG = "$PWD/server.log"                          # terminal 2, in docs/test/cypress
```

`npm run cy:coverage` does this by itself. `server.log` is not committed.

Then, in `docs/test/cypress`:

```powershell
npm run cy:run                                                        # all specs
npm run cy:run -- --spec "cypress/e2e/accounts-staff-checkin/**"      # one module
npm run cy:run -- --spec cypress/e2e/accounts-staff-checkin/uc22-login.cy.js
npm run cy:open                                                       # the Cypress app
```

With code coverage of the API (S5-14). Stop your own server first: this command starts one itself, on port 3000, and stops it at the end. It takes the same options as `cy:run`.

```powershell
npm run cy:coverage                                                   # report in src/server/coverage/system
```

If requests time out on a computer with little free memory, close other programs and add `-- --config numTestsKeptInMemory=0`.

## 4. Results

| What | Where |
| --- | --- |
| HTML report (Passed/Failed, screenshots embedded) | `cypress/reports/index.html` |
| Screenshots of failures | `cypress/screenshots/` |

Each run replaces the previous report. Copy it if you need to keep it. Neither folder is committed. A report of the example spec (12/12/2026, 5 passed) is in [`sample-report/index.html`](sample-report/index.html).

## 5. Write a spec

Copy [`uc22-login.cy.js`](cypress/e2e/accounts-staff-checkin/uc22-login.cy.js).

- Folder by module: `accounts-staff-checkin`, `pt-booking`, `branch-loyalty-class-body`, `package-pos-report-ai`.
- One file per use case: `uc<number>-<short-name>.cy.js`, for example `uc220-check-in.cy.js`.
- Each title starts with `ST-UC<number>-<nn>` and names the manual test case: `ST-UC2.20-01 (TC-UC2.20-01) ...`.
- A scenario asserts what the user sees and does not depend on another spec.
- Fill your rows of the mapping sheet (scenario ID, spec file, source test case, result).

### Test data of the PT booking specs (`scripts/test-data.js`, `cypress/e2e/pt-booking/pt.js`)

The `pt-booking` specs make their own data in `FITLifeDB` through Cypress tasks (`sql`, `ptMember`, `newEmployee`, `ptAppointment`, `freeSlot`, `uploadPlan`, `serverLog`). The tasks connect with `src/server/.env`. Each scenario creates a new member, and each spec creates its own PTs (`COACH` at branch 2, `COACH1` at branch 1, named "PT test ..."), finds a free slot at run time and adds a work schedule when the days are full, so the specs run again without a reset. UC 2.47 and 2.48 first cancel the unused work schedules that earlier runs gave the "PT test" PTs from D+31 on, so the request days have no free PT. After many runs the Group classes screen can hold more than the 100 sessions it lists (defect S5-24-02 in `docs/test/evidence/S5-24/S5-24_Defects.md`), so run on freshly reset data for the report. `pt.js` holds the shared helpers (log in once per run, API calls, slots, requests, freed-slot emails).

### Shared commands (`cypress/support/commands.js`)

| Command | Use |
| --- | --- |
| `cy.loginAs(role)` | Signs in through the API and keeps the session. Roles: `admin`, `branchManager`, `receptionist`, `pt`, `instructor`, `member` (`cypress/fixtures/accounts.json`). Visit your page afterwards. |
| `cy.logout()` | Clicks the log-out button of the portal. |
| `cy.setLanguage('en')` | Language of the next pages of this test. The default is `vi`. |
| `cy.waitForLoading()` | Waits for spinners and table skeletons to disappear. |
| `cy.resetData()` | Runs the data reset without a question. Use it in `before()` only. |

`cy.visit` also points the public pages to the real API (`fitlife.apiBaseUrl`).

The API allows **10 logins per minute**. `cy.loginAs` waits when the limit is reached; a spec that logs in through the screen many times must stay under it, or restart the API between runs.

### Selectors

Use an `id` or a `data-` attribute. These have none yet; ask the module owner to add them before you depend on a class:

| Element | Selector used now |
| --- | --- |
| Log-out button (`js/layout/shell.js`) | `.profile + button.iconbtn` |
| Login message box content (`index.html`) | `#login-notice` (id on the container) |
| Field error text | `.field__error` |
