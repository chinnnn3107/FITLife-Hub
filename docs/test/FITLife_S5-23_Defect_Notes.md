# FITLife S5-23: defects found by the Cypress system tests (to discuss)

Defects found while automating the S4-06A test cases (Jira SCRUM-128, S5-23).
They are **not yet** in `FITLife_Test_Report_v1.0.xlsx` (sheet Bug report) and have no Jira defect yet: the team decides at the meeting first.
The columns below are the columns of the Bug report sheet, so a row can be copied there after the meeting.

## Defect 1: POST /invoices returns the package start date as a UTC time, not as yyyy-MM-dd

| Column | Value |
|---|---|
| Defect ID | B043 (proposed: the last ID in the Bug report is B042; check that nobody used B043 before adding it) |
| Defect Title | POST /invoices returns purchasedPackages.startDate as a UTC timestamp instead of a yyyy-MM-dd date |
| Function ID | UC 2.1 (found by TC-UC2.1-01; the code belongs to the sales module, S5-21) |
| Severity | Low (proposed): the database date is right and the POS screen shows the right day; a client that reads the text as yyyy-MM-dd gets the day before |
| Reported By | Tran Le Thu Hien |
| Date Reported | 20/12/2026 |
| Status | Open (proposed) |

**Steps**

1. Log in as the Receptionist `lan.vo@gmail.com` (branch 1).
2. Open the counter checkout (POS), choose "New customer buying a package" and enter a new customer.
3. Add the package "Gym 3 tháng", tick the payment confirmation and click "Confirm & issue invoice".
4. Read the answer of `POST /api/v1/invoices` (201).

**Expected**: `data.purchasedPackages[0].startDate` is the date of today, `"2026-12-20"`.
API Contract v1.2, Table 4: a Date is "ISO 8601 date, yyyy-MM-dd" (example `2026-11-12`). The example answer of POST /invoices in the contract also has `"startDate": "2026-11-10"`.

**Actual**: `"startDate": "2026-12-19T17:00:00.000Z"`. That is midnight of 20/12/2026 in Vietnam time (+07:00), written in UTC.

**Evidence**: the Cypress test `ST-UC2.1-01 (TC-UC2.1-01)` in
`docs/test/cypress/cypress/e2e/accounts-staff-checkin/uc21-create-account.cy.js` fails with:

```
AssertionError: Timed out retrying after 4000ms: expected '2026-12-19T17:00:00.000Z' to equal '2026-12-20'
```

The other steps of TC-UC2.1-01 pass in the same run: the member, account and package are created, tier Silver, registration date today, points year 2026, and the email logs in as role MEMBER.

**Probable cause** (for whoever fixes it; fix in `src/` only):

- `src/server/src/db/pool.js` sets `useUTC: false`, so the driver turns a SQL `DATE` into a JavaScript `Date` at local midnight.
- `camel()` in `src/server/src/shared/salesUtils.js` copies that `Date` into the answer unchanged, so JSON writes it as a UTC time.
- The member module does not have the problem: `member.repository.js` selects `CONVERT(VARCHAR(10), m.DateOfBirth, 23)`, so `dateOfBirth` and `registeredDate` come out as `yyyy-MM-dd`.

**Not checked**: `endDate` and the other date columns of the invoice detail probably have the same problem. The test checks only `startDate`.

**After the meeting**

1. Add the row to the Bug report sheet of `FITLife_Test_Report_v1.0.xlsx` and create the Jira defect.
2. The owner of the sales module (S5-21) fixes `src/`.
3. Run `uc21-create-account.cy.js` again and update the result of ST-UC2.1-01 in `FITLife_Feature_Scenario_Mapping.xlsx`.

## Finding 2: a shift with a used name and a wrong start time gets 422, the test case expects 409 (to decide: test case or code)

This may be a mistake in the test case data rather than a defect: the team decides first.

| Column | Value |
|---|---|
| Defect ID | B044 (proposed, only if the team says it is a defect) |
| Defect Title | POST /work-shifts checks the slot boundaries before the shift name, so a used name with a wrong start time gives 422 SHIFT_NOT_ON_SLOT_BOUNDARY instead of 409 DUPLICATE_VALUE |
| Function ID | UC 2.24 (found by TC-UC2.24-06, step "Morning 05:00-06:00"; the code belongs to the workSchedule module, S5-18) |
| Severity | Low (proposed): the shift is refused either way, only the error code differs |
| Reported By | Tran Le Thu Hien |
| Date Reported | 20/12/2026 |
| Status | Open (proposed) |

**Steps**

1. As the Admin send `POST /api/v1/work-shifts` with `{ "shiftName": "Ca sáng", "startTime": "05:00", "endTime": "06:00" }` ("Ca sáng" = the seed shift Morning).

**Expected** (TC-UC2.24-06): 409 DUPLICATE_VALUE.

**Actual**: 422 SHIFT_NOT_ON_SLOT_BOUNDARY. No time slot starts or ends at 05:00 (the slots are 06:00-22:00), and
`checkShiftRules` in `src/server/src/modules/workSchedule/workSchedule.service.js` checks the boundaries first, then the name, then the overlap.

**Evidence**: `ST-UC2.24-06 (TC-UC2.24-06)` in `docs/test/cypress/cypress/e2e/accounts-staff-checkin/uc224-time-slots-shifts.cy.js`
fails only on this step (`expected 422 to equal 409`). The other steps of the test pass: Lunch 11:00-13:00 409 SHIFT_OVERLAP,
Early 05:30-06:00 422 SHIFT_NOT_ON_SLOT_BOUNDARY, Late 23:00-22:00 422 VALIDATION_ERROR, and no shift is created.
The manual run of TC-UC2.24-06 has no actual result written (column F is empty).

**To decide at the meeting**

- If the order of the checks is right (UC 2.24 does not say which error comes first): the test case data is wrong.
  S5-01 changes the step to free times on the slot boundaries, for example "Ca sáng 22:00-23:00" once the slot 22:00-23:00
  exists (TC-UC2.24-01), and the Cypress step gets the same data.
- If the name must be checked first: B044 goes to the Bug report and the workSchedule owner (S5-18) changes the order in `src/`.

## Finding 3: the Staff page breaks when there are more than 100 employees

| Column | Value |
|---|---|
| Defect ID | B045 (proposed, if the team calls it a defect and not a known limit) |
| Defect Title | Staff page shows only the first 100 employees and sends one request per employee, so with more than 100 employees new employees are missing and the API answers 429 |
| Function ID | UC 2.25, UC 2.37 (also UC 2.1 and UC 2.27 on the Employee Salary page); client page `management/staff.js` (and `payroll.js`) |
| Severity | Medium (proposed): with more than 100 employees the Admin cannot find, edit, transfer or terminate the newer employees on the page |
| Reported By | Tran Le Thu Hien |
| Date Reported | 21/12/2026 |
| Status | Open (proposed) |

**Steps**

1. Have more than 100 employees (each full Cypress run adds about 30 test employees).
2. Log in as the Admin and open Staff (`pages/management/staff.html`) two or three times within one minute.

**Expected**: every employee is listed (or the list has paging and the search finds every employee); the page works.

**Actual**

- `loadAll` asks `GET /employees?pageSize=100`: employees after the first 100 (ordered by EmployeeID) are not listed, so the newest ones cannot be found or changed.
- `loadHistory` sends `GET /employees/{id}/branch-assignments` once per employee (about 100 requests per page load).
  The general API limit is 300 requests per minute per IP (`src/server/src/middleware/security.js`), so after a few page loads
  every request gets 429 RATE_LIMITED and the history table stays in its loading state.
- Both are marked in the code as known shortcuts (`staff.js` lines 189 and 211); `payroll.js` also loads only 100 employees.

**Evidence**: full Cypress run of 21/12/2026: ST-UC2.1-02, ST-UC2.25-02 and -04 do not find the new employee on the roster;
ST-UC2.25-01, -08, ST-UC2.37-01, -04, -05 wait for the history table forever; then other tests get 429 from the API.
The same tests pass on a database with fewer than 100 employees (runs of 20/12/2026).

**Until it is fixed**: reset the database before a full run, so it has fewer than 100 employees.
