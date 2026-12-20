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

### Shared commands (`cypress/support/commands.js`)

| Command | Use |
| --- | --- |
| `cy.loginAs(role)` | Signs in through the API and keeps the session. Roles: `admin`, `branchManager`, `receptionist`, `pt`, `instructor`, `member` and the other keys of `cypress/fixtures/accounts.json`. Visit your page afterwards. |
| `cy.apiAs(role, method, path, body)` | Calls the API with the session of that role, to create test data or to check a permission. The first call of a role leaves the current page, so make it before `cy.visit`. |
| `cy.logout()` | Clicks the log-out button of the portal. |
| `cy.setLanguage('en')` | Language of the next pages of this test. The default is `vi`. |
| `cy.waitForLoading()` | Waits for spinners and table skeletons to disappear. |
| `cy.resetData()` | Runs the data reset without a question. Use it in `before()` only. |
| `cy.task('sql', text)` | Runs SQL on the test database, for a state that the API cannot create (a session that has ended, points of last year). |
| `cy.task('closeLoyaltyYear')` | Runs the loyalty year job (UC 2.41) once; gives the number of members, or `'failed'`. |
| `cy.task('aiModel', replies)` | Gives the AI assistant a scripted model (UC 2.38); `null` switches it off. Works with `npm run cy:coverage` only: with `cy:run` those tests are skipped. |

`cypress/support/values.js` has the money and date formats of the screens, `cypress/support/groupClasses.js` the test data of the group class specs. The API allows 300 requests a minute, so a test may wait at its end until the limit is free again.

`cy.visit` also points the public pages to the real API (`fitlife.apiBaseUrl`).

The API allows **10 logins per minute**. `cy.loginAs` waits when the limit is reached; a spec that logs in through the screen many times must stay under it, or restart the API between runs.

### Selectors

Use an `id` or a `data-` attribute. These have none yet; ask the module owner to add them before you depend on a class:

| Element | Selector used now |
| --- | --- |
| Log-out button (`js/layout/shell.js`) | `.profile + button.iconbtn` |
| Login message box content (`index.html`) | `#login-notice` (id on the container) |
| Field error text | `.field__error` |
