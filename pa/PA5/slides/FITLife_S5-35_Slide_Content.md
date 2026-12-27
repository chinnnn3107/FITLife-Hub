# S5-35 (SCRUM-135): Slide Content and Speaker Notes, Slides 12-16

Speaker: Truong Gia Hung. Time: 4:00. Previous speaker: Trinh (slide 11). Next speaker: Dat (slide 17).

Checked on 27/12/2026 against `dev` (4c75c36), the test case sheets S4-06A to S4-06D, the bug reports S4-11A to S4-11D, the feature mapping sheet, and the coverage evidence of S5-23 to S5-26. The draft deck v0.2 used Test Report v1.0, which stops at 29/11.

## 1. Changes for Trinh

Everything that is not in this table stays as it is in the deck v0.2. The pictures are in the folder [S5-35](S5-35/).

| Slide | Old text | New text | Why / source |
| --- | --- | --- | --- |
| 12 | Four test levels, and every member tests the use cases they own | Four test levels, from single functions to the whole application | Says what the table shows |
| 12 | 54 use cases, at least 5 test cases each | 54 use cases, 475 test cases, at least 6 each | S4-06A to S4-06D |
| 12 | Node.js 20 or later | Node.js 20 or later (Cypress: 22) | Cypress README |
| 13 | 95.7% of the executed test cases pass, and no high defect is open | All 475 manual test cases pass after the re-tests | S4-06A to S4-06D, status column |
| 13 | Red tag: INTERIM: BUILD 2, 29 NOV | Delete | The re-tests are done |
| 13 | 475: test cases written for 54 use cases | 475: test cases for 54 use cases | Shorter |
| 13 | 416: test cases executed, 398 pass | 93.1%: of the executed cases passed in the first run | 366 of 393 |
| 13 | 42: defects logged, 24 closed | 47: defects found by manual tests, all closed | S4-11A to S4-11D |
| 13 | 0: high severity defects open | 5: of them were high severity | S4-11A to S4-11D |
| 13 | Old chart | `slide13_chart.png` | New numbers |
| 14 | One command runs the unit tests, one runs the system tests | 2,648 unit tests and 421 system test scenarios | Unit run of 27/12; mapping sheet |
| 14 | An agent writes the tests of a module | An AI agent drafts the tests, a member reviews them | Shows who is responsible |
| 14 | At least 5 scenarios per use case | At least 5 scenarios for each of the 54 use cases | Mapping sheet |
| 15 | Our target is 80% of the statements for unit and system tests | Unit and system tests are both above our 80% target | Coverage evidence |
| 15 | Red tag: INTERIM: BASELINE OF 15 DEC | Delete | The new numbers are in |
| 15 | 43.0% to 99.7%: statements in the booking module after its new unit tests | 82.9% or more: statements covered by system tests in each of the 19 modules | S5-23 to S5-26, see slide 15 |
| 15 | 197 features: to map to system tests; the functional target is 80% | 196 of 199: features have a passing system test (98.5%) | See slide 15 and Section 4 |
| 15 | Old chart | `slide15_chart.png` | Unit test coverage, 15/12 and now |
| 16 | The total includes the tier discount. | Gold member: 5% off, 3.800.000 ₫ to pay. | Demo data |
| 16 | Paid in full, points are added. | Paid in full, 38 points are added. | Demo data |
| 16 | Old pictures | `slide16_1_sell-package.png`, `slide16_2_invoice.png`, `slide16_3_checked-in.png` | English screens, current demo data |

## 2. Content and speaker notes

### Slide 12: Test environment and plan (0:40)

**Message line:** Four test levels, from single functions to the whole application

| Level | What we test | Tools |
| --- | --- | --- |
| Unit | Services, controllers, middleware; no database | node:test, c8, testing agent |
| API and SQL integration | Endpoints, triggers and stored procedures | node:test, SQL Server |
| Manual system | 54 use cases, 475 test cases, at least 6 each | Test case sheets, Jira, Chrome, Edge |
| Automated system | At least 5 scenarios for each use case | Cypress |

**Say:**

> Thank you, Trinh. We tested FITLife Hub on four levels. Unit tests check single functions, without a database. Integration tests check the API, the triggers and the stored procedures on a real SQL Server.
>
> Then we tested the whole system by hand, with four hundred and seventy-five test cases for all fifty-four use cases. Finally, Cypress tests the same use cases automatically. We worked on Windows, with Chrome first and then Edge.

**Source:** Test Plan v1.1; S4-06A to S4-06D; `src/server/tests/README.md`; Cypress README.

### Slide 13: Test results (0:45)

**Message line:** All 475 manual test cases pass after the re-tests

| Card | Text |
| --- | --- |
| 475 | test cases for 54 use cases |
| 93.1% | of the executed cases passed in the first run |
| 47 | defects found by manual tests, all closed |
| 5 | of them were high severity |

![First run and re-test results](S5-35/slide13_chart.png)

**Say:**

> In the first run, three hundred and sixty-six cases passed. That is ninety-three percent of the cases we could execute, below our target of ninety-five. Other cases were blocked, because a page or some test data was missing.
>
> We found forty-seven defects, and five were high. For example, the password recovery page did not exist. We fixed them, and ran every failed, blocked and skipped case again. Now all four hundred and seventy-five cases have passed, and all forty-seven defects are closed.

**Source:** S4-06A to S4-06D: 116 + 100 + 137 + 122 = 475 Pass. First run: 366 Pass, 27 Fail, 45 Blocked, 37 Not executed; 366 / 393 = 93.1%. S4-11A to S4-11D: 15 + 7 + 13 + 12 = 47 Closed (5 High, 22 Medium, 20 Low).

### Slide 14: Automated testing (0:45)

**Message line:** 2,648 unit tests and 421 system test scenarios

| Unit tests: `npm run test:coverage` | System tests: `npm run cy:coverage` |
| --- | --- |
| An AI agent drafts the tests, a member reviews them | Opens the real pages in a browser |
| They run without a database | At least 5 scenarios for each of the 54 use cases |
| One report: results and coverage | Maps each scenario to a feature |

The script on the right (`uc22-login.cy.js`) does not change.

**Say:**

> For unit tests we built a testing agent. We give it one module. It asks an AI model for the tests, runs them, and writes a report. Then a team member reviews the result. We have more than twenty-six hundred unit tests, and all of them pass.
>
> For system tests, Cypress opens the real pages in a browser. On the right is part of our login test: it types a wrong password and checks the error message. We have four hundred and twenty-one scenarios, and all but two pass.
>
> They also found defects that manual testing missed. For example, a receptionist could not save a correction of a body measurement.

**Source:** Unit run of 27/12 on `dev`: 2,648 passed, 0 failed; 2,216 are in `tests/generated`. `FITLife_Feature_Scenario_Mapping.xlsx`: 107 + 91 + 110 + 113 = 421 scenarios, 419 passed, 2 failed (ST-UC2.1-01 and ST-UC2.24-06). Example defect: B046.

### Slide 15: Test coverage (0:40)

**Message line:** Unit and system tests are both above our 80% target

| Card | Text |
| --- | --- |
| 82.9% or more | statements covered by system tests in each of the 19 modules |
| 196 of 199 | features have a passing system test (98.5%) |

![Unit test coverage on 15 December and now](S5-35/slide15_chart.png)

**Say:**

> Our target is eighty percent. On the fifteenth of December, unit tests covered sixty-five percent of the server statements. Now they cover ninety-nine point six.
>
> In the system tests, every module is above eighty percent, and one hundred and ninety-six of one hundred and ninety-nine features have a passing scenario. The other three need a mail server or a file storage that is down, so we tested them by hand.
>
> High coverage does not prove that there are no defects. It only shows that almost every line ran at least once.

**Source:** S5-14 Coverage Baseline; unit run of 27/12: statements 99.6%, functions 99.5%, branches 98.8%. Coverage counts the server code only, not the browser code.

System test statement coverage, from the run of the member who tests the module:

| Run | Modules |
| --- | --- |
| S5-23 | identity 82.9%, workSchedule 92.5%, checkIn 94.6%, staff 95.8%, member 98.8%, timeSlot 100% |
| S5-24 | booking 95.7% |
| S5-25 | loyalty 83.4%, branch 90.1%, groupClass 92.0%, bodyMeasurement 96.5%, exercise 98.0% |
| S5-26 | catalog 88.4%, sales 89.1%, membership 89.4%, inventory 91.8%, assistant 91.9%, catalogue 96.3%, reporting 96.5% |

These are four separate runs. Do not show their totals (58.9% to 69.5%) as the system test coverage: each run tests only a part of the application. One total needs one full run (Automated Testing Report).

### Slide 16: Demo, checkout and check-in (1:10)

**Message line:** no change (A new PT package is sold, paid and ready to use in one visit)

| Step | Text | Picture |
| --- | --- | --- |
| 1. Sell the package | Gold member: 5% off, 3.800.000 ₫ to pay. | `slide16_1_sell-package.png` |
| 2. Issue the invoice | Paid in full, 38 points are added. | `slide16_2_invoice.png` |
| 3. Check the member in | By QR code or phone number. | `slide16_3_checked-in.png` |

![Step 1: sell the package](S5-35/slide16_1_sell-package.png)

![Step 2: issue the invoice](S5-35/slide16_2_invoice.png)

![Step 3: check the member in](S5-35/slide16_3_checked-in.png)

**Before the presentation:**

1. Reset the demo database on the same day, because the dates of the demo data depend on the reset day.
2. Log in as the receptionist `lan.vo@gmail.com` (demo password: `src/database/README.md`, section 7) and switch to EN.
3. Open Front-desk entry, type 0901234567, press Enter and click "Check out now". The demo data starts with this member inside the gym, so without this step the check-in is refused.
4. Open Counter sales in one tab and Front-desk entry in a second tab.

**Script:**

| Time | Action | Say |
| --- | --- | --- |
| 0:10 | Show Counter sales | "This is the screen of Lan, a receptionist. A member, Hung, wants a personal training package." |
| 0:20 | Type 0901234567, press Enter. Add "PT 1 kèm 1 (10 buổi)" | "I find the member by phone number. This is a Gold member, so the system takes five percent off: three point eight million dong." |
| 0:15 | Tick "Received … in full", click "Confirm & issue invoice", scroll to the invoice | "The member pays in full, and I issue the invoice. That gives thirty-eight points. The invoice, the package and the points are saved together, or not at all." |
| 0:15 | Second tab: type 0901234567, press Enter, click "Record check-in" | "Now the member enters the gym. The system checks the opening hours, the account and the package. Check-in done." |
| 0:10 | Go to slide 17 | "One visit, and everything is ready. Now Dat will show you our AI features." |

If a step fails, try it once more at most. Then go back to the three pictures on the slide and say the same text.

**Source:** the full flow was run on 26/12 on a fresh demo database: invoice 3.800.000 ₫, points 138 to 176, check-in recorded.

## 3. Likely questions

| Question | Short answer |
| --- | --- |
| Do 475 passes mean there are no defects? | No. They mean that the cases we designed pass. The automated tests found more defects later. Cases that passed in the first run were not all run again by hand. |
| Are any defects still open? | The 47 defects from manual testing are closed. A few that Cypress found are still open or need a team decision, for example the staff page lists only the first 100 employees. |
| Which Cypress scenarios fail? | Two of 421. In one, the API returns a date with a time instead of only the date. In the other, the test data and the order of the checks do not match, and the team still has to decide which one is right. |
| Can you trust tests written by AI? | Not without a check. The agent runs each test, and a team member reviews it. A test that still fails is reported, not hidden. |
| How do you unit test without a database? | We replace the repository functions with fakes. The real SQL, triggers and procedures are checked by the integration tests on SQL Server. |
| Why is system coverage lower than unit coverage? | Unit tests can force every error branch with fakes. System tests go through real screens, where some errors are hard to cause. |
| Which features have no automated system test? | Three: the mail server is down for password recovery, the mail server is down for the freed-slot email, and the storage fails for a training plan. We tested them by hand. |
| What happens if two receptionists sell the last item? | Checkout runs in one transaction and checks the stock again before it saves, so the stock cannot go below zero. The second sale is refused. |
| What did you not test? | Load and performance, and we recorded no run on a phone or tablet. |

## 4. To confirm

| Item | Who | Detail |
| --- | --- | --- |
| Number of features on slide 15 (question from S5-28) | Dat | The slide uses the 199 flows of UCS v1.3. The mapping sheet has 197 and 194 with a passing scenario. The two missing flows already have passing scenarios: UC 2.38 alternative flow 4 is tested by ST-UC2.38-05 and flow 5 by ST-UC2.38-08. Please add the two rows to the mapping sheet: 196 / 199 = 98.5%. |
| Total system test coverage | Trinh | If the Automated Testing Report uses one full run, put its total on slide 15 in place of "82.9% or more". |
| Open defects on slide 20 | Dat | The draft says that medium and low defects are open. The 47 manual defects are all closed, so please say that a few defects found by the automated tests are open. |
| Test Report v1.0 | Trinh | It stops at 29/11 and still shows 18 open defects. It needs the numbers of slide 13. |
| Order of the demos | Trinh | On slide 11, before the sale, the member of slide 16 (Hoàng Gia Hưng) has no usable PT package. Use Bùi Khánh Vy (7 sessions left) for a PT booking demo. |
