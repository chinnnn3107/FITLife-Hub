# FITLife – S3-15 Module Test Cases and Results

**Task:** S3-15 Accounts, RBAC, staff, Instructor, work schedules, salary, check-in, exercise library and PT training plan
**Scope:** UC 2.1, 2.2, 2.4, 2.5, 2.10 (Instructor role), 2.16, 2.20 – 2.22, 2.24 – 2.29, 2.37, 2.49, 2.52, 2.53 (API Contract Specification v1.2, Tables 13, 14, 18, 19, 26)
**Date:** 24/11/2026 · **Reviewer:** Trinh

## 1. How the tests are run

```bash
cd src/server
npm install
npm run check   # syntax of every JavaScript file
node --test --test-concurrency=1 tests/staff.service.test.js tests/work-schedule.service.test.js tests/salary.service.test.js tests/exercise.service.test.js tests/account-status.service.test.js tests/rbac.routes.test.js tests/api.routes.test.js
```

| Level | File | What it checks | Needs SQL Server |
|---|---|---|---|
| Service (unit) | `tests/staff.service.test.js` | Create, read, change, transfer and terminate employees; one Branch Manager per branch; Instructor | No |
| Service (unit) | `tests/work-schedule.service.test.js` | Work shifts (boundaries, overlap, in use) and work schedules (scope, conflicts, hours, cancel) | No |
| Service (unit) | `tests/salary.service.test.js` | Base salary and session commission, PT commission, monthly salary report | No |
| Service (unit) | `tests/exercise.service.test.js` | Exercise library rules (unique name, filters, delete) | No |
| Service (unit) | `tests/account-status.service.test.js` | Lock and unlock accounts | No |
| HTTP (API) | `tests/rbac.routes.test.js`, `tests/api.routes.test.js` | Roles (401 / 403) and validation (422) of every endpoint, through Express, stopping before the database | No |
| Database (integration) | `tests/integration/s3-15.db.test.js`, Section 3 | SQL of the repositories, procedures and triggers against `FITLifeDB` with the demo seed, rolled back | Yes |
| Screens | Section 4 | The pages of the UI/UX Prototype against the running API | Yes |

The repositories are replaced by small fake functions (`useFakes` in `tests/helpers.js`), so the service tests need no database.
The database rules themselves (triggers, unique indexes, procedures) are checked in Section 3.

## 2. Results – 24/11/2026, Node.js 24, Windows

**S3-15 tests: 103 tests, 103 passed, 0 failed** (about 12 seconds). The other tests that need no database
(check-in, branch, loyalty, purchased packages, retail unit tests) still pass: **119 tests, 119 passed**.
Syntax check: 172 files passed.

### 2.1 Employees, transfer and termination (UC 2.1, 2.10 Instructor, 2.25, 2.37) – `tests/staff.service.test.js`

| ID | Test case | Result |
|---|---|---|
| TC-EMP-01 | The Admin creates a Receptionist with an account and a first branch assignment | Pass |
| TC-EMP-02 | The Admin creates an Instructor (UC 2.10) | Pass |
| TC-EMP-03 | A second Branch Manager for a branch is refused and the current manager is shown (409, BRA-03) | Pass |
| TC-EMP-04 | An email used by another account is refused (409 DUPLICATE_VALUE, ACC-01) | Pass |
| TC-EMP-05 | An unknown branch is 404 | Pass |
| TC-EMP-06 | The first password is random and only its hash is stored | Pass |
| TC-EMP-07 | The database trigger 50010 also becomes BRANCH_ALREADY_HAS_MANAGER | Pass |
| TC-EMP-08 | The Branch Manager lists only the employees of their branch | Pass |
| TC-EMP-09 | The Branch Manager asking for another branch gets 403 BRANCH_SCOPE_VIOLATION | Pass |
| TC-EMP-10 | The Branch Manager does not see base salaries or session commissions | Pass |
| TC-EMP-11 | Only the Admin can filter on a missing salary | Pass |
| TC-EMP-12 | A Receptionist reads their own profile with "me", without salary | Pass |
| TC-EMP-13 | A Receptionist reading another employee gets 404 | Pass |
| TC-EMP-14 | The Branch Manager reading an employee of another branch gets 404 | Pass |
| TC-EMP-15 | A Receptionist cannot become Branch Manager of a branch that has one (409, BRA-03) | Pass |
| TC-EMP-16 | A Receptionist who becomes a PT needs a session commission (422, EMP-02) | Pass |
| TC-EMP-17 | A Receptionist becomes a PT with a session commission | Pass |
| TC-EMP-18 | A PT who becomes a Receptionist loses the session commission (EMP-02) | Pass |
| TC-EMP-19 | The Admin cannot change their own role (409) | Pass |
| TC-EMP-20 | A phone number used by another employee is refused (409 DUPLICATE_VALUE, ACC-05) | Pass |
| TC-EMP-21 | A PT is transferred: new assignment, cancelled schedules and appointments, returned sessions | Pass |
| TC-EMP-22 | A transfer to the same branch is refused (409 ASSIGNMENT_OVERLAP) | Pass |
| TC-EMP-23 | A transfer date in the past is refused (422) | Pass |
| TC-EMP-24 | An Instructor with upcoming group sessions cannot be transferred (409, GRP-06) | Pass |
| TC-EMP-25 | An employee who has left cannot be transferred (409 EMPLOYEE_LEFT, EMP-05) | Pass |
| TC-EMP-26 | A PT is terminated: status Left, account Disabled, assignment ended, sessions returned | Pass |
| TC-EMP-27 | An employee who is already terminated is refused (409 ALREADY_TERMINATED) | Pass |
| TC-EMP-28 | An Instructor with upcoming group sessions cannot be terminated (409, GRP-06) | Pass |
| TC-EMP-29 | A termination date in the past is refused (422) | Pass |
| TC-EMP-30 | A termination date on the first day of the current assignment is refused (422) | Pass |
| TC-EMP-31 | The Admin cannot terminate their own employment (409) | Pass |

### 2.2 Work shifts and work schedules (UC 2.16, 2.24, 2.26) – `tests/work-schedule.service.test.js`

| ID | Test case | Result |
|---|---|---|
| TC-WS-01 | The Admin creates a shift whose times are time-slot boundaries | Pass |
| TC-WS-02 | A shift that does not start or end on a time-slot boundary is refused (422, ASG-02) | Pass |
| TC-WS-03 | A shift that overlaps another shift is refused (409 SHIFT_OVERLAP, ASG-02) | Pass |
| TC-WS-04 | A used shift name is refused (409 DUPLICATE_VALUE) | Pass |
| TC-WS-05 | A shift used by a work schedule cannot be changed (409 IN_USE) | Pass |
| TC-WS-06 | A new start time after the current end time is refused (422) | Pass |
| TC-WS-07 | A shift used by a work schedule cannot be deleted (409 IN_USE) | Pass |
| TC-WS-08 | An unused shift is deleted | Pass |
| TC-WS-09 | A Receptionist sees only their own work schedules (UC 2.16) | Pass |
| TC-WS-10 | A PT asking for the schedules of another employee gets 403 | Pass |
| TC-WS-11 | The Branch Manager sees the schedules of their own branch | Pass |
| TC-WS-12 | The Branch Manager schedules a Receptionist in two shifts of one day | Pass |
| TC-WS-13 | A new PT schedule sends every time slot of the shift to the freed-slot job (REQ-05) | Pass |
| TC-WS-14 | An Instructor cannot get a work schedule (422 EMPLOYEE_NOT_SCHEDULABLE, GRP-03) | Pass |
| TC-WS-15 | The same shift twice on one day is refused (409 SCHEDULE_CONFLICT, ASG-03) | Pass |
| TC-WS-16 | A shift outside the opening hours of the branch is refused (409 SHIFT_OUTSIDE_HOURS) | Pass |
| TC-WS-17 | An employee with no branch assignment on the day is refused (409 NO_BRANCH_ASSIGNMENT) | Pass |
| TC-WS-18 | The Branch Manager cannot schedule an employee of another branch (403) | Pass |
| TC-WS-19 | An employee who has left cannot get a work schedule (409 EMPLOYEE_LEFT, EMP-05) | Pass |
| TC-WS-20 | The database trigger 50034 also becomes EMPLOYEE_NOT_SCHEDULABLE | Pass |
| TC-WS-21 | Cancelling a schedule cancels its Booked appointments and returns their sessions | Pass |
| TC-WS-22 | A cancelled schedule cannot be cancelled again (409 SCHEDULE_STATE_INVALID) | Pass |
| TC-WS-23 | The Branch Manager cannot cancel a schedule of another branch (403) | Pass |

### 2.3 Salary, PT commission and salary report (UC 2.27, 2.28, 2.29) – `tests/salary.service.test.js`

| ID | Test case | Result |
|---|---|---|
| TC-SAL-01 | The Admin sets the base salary and the session commission of a PT | Pass |
| TC-SAL-02 | A session commission for an employee who is not a PT is refused (422, alt. flow 2) | Pass |
| TC-SAL-03 | Changing only the base salary keeps the session commission | Pass |
| TC-SAL-04 | The salary of an employee who has left cannot change (409 EMPLOYEE_LEFT) | Pass |
| TC-SAL-05 | An unknown employee is 404 | Pass |
| TC-SAL-06 | Gross pay = base salary + PT commission, with the commission of each branch (SAL-04) | Pass |
| TC-SAL-07 | An employee without PT sessions gets the base salary as gross pay | Pass |
| TC-SAL-08 | An employee without a base salary is marked for the Admin (alt. flow 1) | Pass |
| TC-SAL-09 | The month and the branch are passed on to the employee list | Pass |
| TC-SAL-10 | A month without employees gives an empty report (alt. flow 2) | Pass |
| TC-SAL-11 | A PT reads their own commission of a month | Pass |
| TC-SAL-12 | A PT asking for the commission of another PT gets 403 | Pass |
| TC-SAL-13 | The Admin reads the commission of any PT | Pass |

### 2.4 Exercise library (UC 2.52, 2.53) – `tests/exercise.service.test.js`

| ID | Test case | Result |
|---|---|---|
| TC-EXE-01 | The Admin adds an exercise | Pass |
| TC-EXE-02 | A name that is already used is refused (409 DUPLICATE_VALUE, EXE-01) | Pass |
| TC-EXE-03 | Changing only the level keeps the other fields | Pass |
| TC-EXE-04 | Renaming an exercise to the name of another one is refused (409) | Pass |
| TC-EXE-05 | An exercise may keep its own name | Pass |
| TC-EXE-06 | Description null removes the description | Pass |
| TC-EXE-07 | The Admin removes an exercise | Pass |
| TC-EXE-08 | An unknown exercise is 404 | Pass |
| TC-EXE-09 | The list filters by category and level and searches by name (database values) | Pass |
| TC-EXE-10 | A member opens one exercise and reads its description | Pass |

### 2.5 Account lock and unlock (UC 2.5, 2.25) – `tests/account-status.service.test.js`

| ID | Test case | Result |
|---|---|---|
| TC-ACC-01 | The Admin locks a member account; the member can no longer use the API | Pass |
| TC-ACC-02 | A locked account of a working employee can be unlocked | Pass |
| TC-ACC-03 | The account of an employee who has left cannot be unlocked (409, EMP-04) | Pass |
| TC-ACC-04 | An unknown account is 404 | Pass |
| TC-ACC-05 | An Admin cannot lock their own account (409) | Pass |

### 2.6 Roles with a login token (RBAC, training plan access) – `tests/rbac.routes.test.js`

| ID | Test case | Result |
|---|---|---|
| TC-RBAC-01a | A route that lists BRANCH_MANAGER also lets the Admin in | Pass |
| TC-RBAC-01b | A route that lists BRANCH_MANAGER refuses the Receptionist (403) | Pass |
| TC-RBAC-01c | The Admin gets only the rights of the Branch Manager, not of other roles (403) | Pass |
| TC-RBAC-02a | The Branch Manager cannot read a training plan (403) | Pass |
| TC-RBAC-02b | The Branch Manager cannot download a training plan file (403) | Pass |
| TC-RBAC-03a | The list of the Branch Manager has only the packages sold at their branch | Pass |
| TC-RBAC-03b | The Branch Manager gets 404 for a package sold at another branch | Pass |
| TC-RBAC-03c | The Branch Manager reads a package sold at their branch | Pass |
| TC-RBAC-04 | The list of the Admin has the packages of every branch | Pass |

### 2.7 Roles and validation of every endpoint (401 / 403 / 422) – `tests/api.routes.test.js`

| ID | Test case | Result |
|---|---|---|
| TC-API-01 | Admin endpoints need a login (401) and the ADMIN role (403) | Pass |
| TC-API-02 | Branch fields are validated (422): times, capacity, phone | Pass |
| TC-API-03 | Check-in endpoints: only the Receptionist, memberId or phone required | Pass |
| TC-API-04 | Tier fields are validated (discount 0-100, points >= 0) | Pass |
| TC-API-05 | A broken X-Dev-User header is 400 | Pass |
| TC-API-06 | Lock / unlock an account: Admin only, status ACTIVE or DISABLED | Pass |
| TC-API-07 | Employees: only the Admin creates, changes, transfers and terminates (UC 2.1, 2.25, 2.37) | Pass |
| TC-API-08 | Employee fields are validated (422): phone, email, date, PT commission | Pass |
| TC-API-09 | Work shifts: every employee reads, only the Admin writes (UC 2.24) | Pass |
| TC-API-10 | Work schedules: the Branch Manager and the Admin write; no Instructor or Member (UC 2.16, 2.26) | Pass |
| TC-API-11 | Salary and salary report: Admin only; base salary above 0, commission 0 or more (UC 2.27, 2.29) | Pass |
| TC-API-12 | Exercise library: Members browse, only the Admin changes, visitors cannot see it (UC 2.52, 2.53) | Pass |

## 3. Database checks (FITLifeDB with the demo seed, every change rolled back)

Each check ran the real service or repository inside one SQL transaction that was rolled back at the end;
the row counts were compared before and after to make sure nothing was kept.

The main checks are also an automatic test, `tests/integration/s3-15.db.test.js`, skipped unless
`SQL_TEST_ENABLED=1` (every change rolled back):

```powershell
$env:SQL_TEST_ENABLED = '1'; npm run test:sql
```

Result on 24/11/2026: **14 tests, 14 passed** (DB-01 to DB-14: employee list, create, second Branch Manager,
role change copied to the account, transfer, termination, Instructor schedule refused by trigger 50034,
overlapping shift, two shifts on one day, cancel returns the session, Andrew 8,680,000, salary update,
duplicate exercise name, Yoga filter). After the run the database held no test row.


| Area | Check | Result |
|---|---|---|
| Employees | List, search, "me", 404 for another employee, branch history of James (Thu Duc from 01/10/2026, District 1 before) | Pass |
| Employees | Create a Receptionist and an Instructor (`sp_CreateEmployee`); second Branch Manager at District 1 refused with "Michael Turner"; used email refused | Pass |
| Employees | Receptionist becomes PT: the account role follows (trigger `TR_Employee_Rules`) | Pass |
| Employees | Transfer James to District 1 (`sp_TransferEmployee`), second transfer refused (`ASSIGNMENT_OVERLAP`) | Pass |
| Employees | Terminate Olivia from today (`sp_EmployeeLeave`): status Left, account Disabled, schedules and Booked sessions cancelled; again refused (`ALREADY_TERMINATED`); own account refused | Pass |
| Instructor | Work schedule for an Instructor refused by the database (trigger 50034) | Pass |
| Work shifts | Overlap, off the slot boundaries, duplicate name, change or delete a used shift: all refused | Pass |
| Work schedules | Two shifts for Emily; same shift again refused; Instructor, Branch Manager, other branch (403), employee who left, date before hire: refused | Pass |
| Work schedules | New PT schedule queues its 5 time slots for the freed-slot job; cancelling a schedule with a Booked session returns the session (RemainingSessions 7 → 8) | Pass |
| Salary report | February: James 10,000,000 + 4 × 200,000 = 10,800,000; October: Andrew 8,500,000 + 180,000 = 8,680,000; both equal `fn_Employee_MonthlyGrossPay` | Pass |
| Salary | Set James's salary; commission for a Receptionist refused (422); employee who left refused | Pass |
| Exercises | Filters (Yoga, Beginner, "press"), duplicate name in another case refused, add / rename / clear description / delete | Pass |
| Seed | Section 11 of `06-demo-seed.sql` (work schedules of the next 14 days) accepted by every trigger | Pass |

## 4. Screen checks (browser, against the running API)

| Screen | Check | Result |
|---|---|---|
| Nhân sự (`management/staff.html`) | Counts, search, row actions, branch history card; terminate dialog shows the active assignment, upcoming schedules and PT sessions; second Branch Manager refused; Branch Manager redirected | Pass |
| Ca làm & lịch làm việc (`management/schedule.html`) | Shifts card, week view with shift pills, day view with "Hủy lịch", assign dialog with shift check boxes | Pass |
| Lương & hoa hồng (`management/payroll.html`) | Counts, salary table, PT commission of a month with branch totals, report with total row (Andrew 8,680,000 in October) | Pass |
| Thư viện bài tập (`management/exercises.html`, `member/exercises.html`) | Admin counts and table; member filters, no-match text, detail dialog | Pass |
| Lịch làm việc (`staff/schedule.html`) | PT and Receptionist week and day views, numbers of the week, PT sessions of the day | Pass |
| Roles | Login dev panel lists the 6 roles; Instructor menu has no work schedule | Pass |

## 5. Acceptance criteria of S3-15

| Criterion | Evidence |
|---|---|
| Each role logs in and reaches only its own portal; Disabled and terminated accounts are rejected | TC-ACC-01 – 05, TC-RBAC-01, TC-API-06, Section 4 (roles) |
| Only the Admin creates employee accounts; a branch has at most one Branch Manager | TC-EMP-01 – 07, TC-API-07, Section 3 |
| An Instructor account can be created and assigned, and cannot be given a work schedule | TC-EMP-02, TC-WS-14, TC-WS-20, Section 3 (trigger 50034) |
| A Receptionist checks a Member in and out; Disabled, no valid package, closed branch and duplicate check-in are rejected | TC-CHK-01 – 17 in `FITLife_S3-18_Module_Test_Cases.md` |
| Exercises can be created and listed by the roles of the Use-Case Specification | TC-EXE-01 – 10, TC-API-12 |
| Only a PT who taught the package (or whose assessment session has started) uploads the plan; only a PDF of at most 10 MB; others cannot download it | Training plan API of S3-16 (`pt-booking.api.test.js`), TC-RBAC-02a/b |
| The salary report shows base salary + PT commission = gross pay | TC-SAL-06 – 08, Section 3 (salary report) |

## 6. Limits

- The service tests use fake repositories; the SQL is checked by `tests/integration/s3-15.db.test.js` (Section 3), which needs SQL Server and the demo seed.
- The counts returned by a transfer, a termination or a schedule cancel are read just before the change: a booking at that exact moment could make them one too small (the data itself stays correct).
- The suites `pt-booking.api.test.js`, `group-class.api.test.js` and `api/retail.test.js` write demo rows into the database of `.env`; they were not run for this report.
