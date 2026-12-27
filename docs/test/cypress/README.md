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
npm start *> server.log
```

The output goes to `src/server/server.log` (not committed) instead of the terminal: the specs of UC 2.3 read the password reset link there, because with `SMTP_HOST` empty in `.env` the API writes the link to its log instead of sending an email. The freed-slot specs (`pt-booking/uc248-*`) read the emails there too. Another file: `$env:FITLIFE_SERVER_LOG` in the terminal of Cypress. Specs that do not reset passwords also run with a plain `npm start`.

Then, in `docs/test/cypress`:

```powershell
npm run cy:run                                                        # all specs
npm run cy:run -- --spec "cypress/e2e/accounts-staff-checkin/**"      # one module
npm run cy:run -- --spec cypress/e2e/accounts-staff-checkin/uc22-login.cy.js
npm run cy:open                                                       # the Cypress app
```

With code coverage of the API (S5-14). Stop your own server first: this command starts one itself, on port 3000, and stops it at the end. It takes the same options as `cy:run`. It writes the output of that server to `src/server/server.log` too.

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

The `pt-booking` specs make their own data in `FITLifeDB` through Cypress tasks (`ptSql`, `ptMember`, `newEmployee`, `ptAppointment`, `freeSlot`, `uploadPlan`, `serverLog`). The tasks connect with `src/server/.env`. Each scenario creates a new member, and each spec creates its own PTs (`COACH` at branch 2, `COACH1` at branch 1, named "PT test ..."), finds a free slot at run time and adds a work schedule when the days are full, so the specs run again without a reset. UC 2.47 and 2.48 first cancel the unused work schedules that earlier runs gave the "PT test" PTs from D+31 on, so the request days have no free PT. ST-UC2.48-06 needs a slot of today that has started, so it is skipped before 06:00. After many runs the Group classes screen can hold more than the 100 sessions it lists (defect S5-24-02 in `docs/test/evidence/S5-24/S5-24_Defects.md`), so run on freshly reset data for the report. `pt.js` holds the shared helpers (log in once per run, API calls, slots, requests, freed-slot emails).

### Shared commands (`cypress/support/commands.js`)

| Command | Use |
| --- | --- |
| `cy.loginAs(role)` | Signs in through the API and keeps the session. Roles: `admin`, `branchManager`, `branchManager2` (branch 2), `receptionist`, `pt`, `instructor`, `member` and the other keys of `cypress/fixtures/accounts.json`. Visit your page afterwards. |
| `cy.logout()` | Clicks the log-out button of the portal. |
| `cy.setLanguage('en')` | Language of the next pages of this test. The default is `vi`. |
| `cy.waitForLoading()` | Waits for spinners and table skeletons to disappear. |
| `cy.resetData()` | Runs the data reset without a question. Use it in `before()` only. |
| `cy.apiAs(role, { method, url, body, headers })` | Calls the API as a role of `accounts.json`, to prepare data (`url` without `/api/v1`, for example `/check-ins`). `headers` is optional (for example `Idempotency-Key`). Yields the response and does not fail on an error status. Also accepts `(role, method, path, body)`: that form sends an `Idempotency-Key`, and its first call of a role leaves the current page, so make it before `cy.visit`. |
| `cy.newResetLink(email, action)` | Runs `action()` (a click on the screen or a request), then yields the new reset link of `email` from the server log. |
| `cy.setPasswordByResetLink(email, password)` | Sets the password of an account through "Forgot password". New accounts get a random password, so use it before you log in with one. |
| `cy.newEmployee(password)` | The Admin creates a new Receptionist of branch 1 with its own email and phone, then its password is set. Yields `{ email, fullName }`. Use it when a test changes a password. |
| `cy.newMemberData()` | Yields the profile of a new customer (`fullName`, `phoneNumber`, `nationalId`, `gender`, `dateOfBirth`, `email`) whose email, phone and national ID are not used yet. |
| `cy.newMember(packageId)` | The Receptionist sells a package (default 1 "Gym 3 tháng") to a new customer (cash). Yields the profile of `cy.newMemberData` plus `memberId`, `accountId` and `purchasedPackageId`. Use it when a test changes a member profile or locks an account; its password is random, set one with `cy.setPasswordByResetLink`. |
| `cy.newStaff(values)` | The Admin creates a new employee: by default a Receptionist of branch 1, hired today, base salary 7,000,000. `values` changes any field (for a PT give `sessionCommission`). Yields the employee of the answer. Use it when a test changes, transfers or terminates an employee. |
| `cy.tokenOf(email, password)` | Logs in through the API and yields the access token (one login request). |
| `cy.apiWith(token, { method, url, body })` | Like `cy.apiAs`, with the token of an account the test made. |
| `cy.bookedPtSession()` | A new PT of branch 1 works tomorrow in shift 3; a new member buys package 4 (PT 10 sessions) and books slot 13 (18:00-19:00). Yields `trainer`, `workDate`, `workScheduleId`, `member`, `memberToken`, `purchasedPackageId`, `appointmentId`. Uses 3 login requests. |
| `cy.loginWith(email, password)` | Signs in any account (for example one from `cy.newEmployee`) through the API and opens the session in the browser. Yields `{ accessToken, user }`. |
| `cy.waitForLoginLimit(needed)` | Login, "Forgot password" and reset share 10 requests per minute. Waits for the next minute when fewer than `needed` are left. Call it at the start of a test that sends many of them. |
| `cy.task('sql', text)` | Runs SQL on the test database, for a state that the API cannot create (a session that has ended, points of last year). |
| `cy.task('closeLoyaltyYear')` | Runs the loyalty year job (UC 2.41) once; gives the number of members, or `'failed'`. |
| `cy.task('aiModel', replies)` | Gives the AI assistant a scripted model (UC 2.38); `null` switches it off. Works with `npm run cy:coverage` only: with `cy:run` those tests are skipped. |

Do not lock, terminate or change the password of an account of `accounts.json` that other specs log in with: create your own account, or use `memberToLock` and unlock it in `after()`.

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
