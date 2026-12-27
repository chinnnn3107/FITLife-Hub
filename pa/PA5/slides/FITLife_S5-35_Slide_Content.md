# S5-35 (SCRUM-135): Slide Content and Speaker Notes, Slides 12-16

Speaker: Truong Gia Hung. Time: 4:00. Previous speaker: Trinh (slide 11). Next speaker: Dat (slide 17).

Updated on 27/12/2026 for the slide deck v1.0. The numbers come from Test Report v1.1 and Automated Testing Report v1.0. The sentences are the same as in the notes of the deck and in the [demo script](FITLife_S5-27_Demo_Script.md) (S5-27).

## 1. Changes from the deck v0.2 to v1.0

All changes in this table are in the deck v1.0. The pictures are in the folder [S5-35](S5-35/).

| Slide | Old text | New text | Why / source |
| --- | --- | --- | --- |
| 12 | Four test levels, and every member tests the use cases they own | Four test levels, from single functions to the whole application | Says what the table shows |
| 12 | 54 use cases, at least 5 test cases each | 54 use cases, 475 test cases, at least 6 each | S4-06A to S4-06D |
| 12 | Node.js 20 or later | Node.js 20 or later (Cypress: 22) | Cypress README |
| 13 | 95.7% of the executed test cases pass, and no high defect is open | All 475 manual test cases pass after the re-tests | S4-06A to S4-06D, status column |
| 13 | Red tag: INTERIM: BUILD 2, 29 NOV | Delete | The re-tests are done |
| 13 | 475: test cases written for 54 use cases | 475: test cases for 54 use cases | Shorter |
| 13 | 416: test cases executed, 398 pass | 93.1%: of the executed cases passed in the first run | 366 of 393 |
| 13 | 42: defects logged, 24 closed | 60: defects found, 55 closed | Test Report v1.1, manual and automated tests |
| 13 | 0: high severity defects open | 5: defects still open, none of high severity | Test Report v1.1 |
| 13 | Old chart | `slide13_chart.png` | New numbers |
| 14 | One command runs the unit tests, one runs the system tests | 2,648 unit tests and 421 system test scenarios | Automated Testing Report v1.0 |
| 14 | An agent writes the tests of a module | An AI agent drafts the tests, a member reviews them | Shows who is responsible |
| 14 | At least 5 scenarios per use case | At least 5 scenarios for each of the 54 use cases | Automated Testing Report v1.0 |
| 15 | Our target is 80% of the statements for unit and system tests | Unit and system tests are both above our 80% target | Automated Testing Report v1.0 |
| 15 | Red tag: INTERIM: BASELINE OF 15 DEC | Delete | The new numbers are in |
| 15 | 43.0% to 99.7%: statements in the booking module after its new unit tests | 93.2%: of the server statements covered by the system tests | Automated Testing Report v1.0, Section 7 |
| 15 | 197 features: to map to system tests; the functional target is 80% | 194 of 197: features have a passing system test (98.5%) | Automated Testing Report v1.0, Section 5 |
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

**Source:** Test Plan v1.2; Test Cases v1.1; `src/server/tests/README.md`; Cypress README.

### Slide 13: Test results (0:45)

**Message line:** All 475 manual test cases pass after the re-tests

| Card | Text |
| --- | --- |
| 475 | test cases for 54 use cases |
| 93.1% | of the executed cases passed in the first run |
| 60 | defects found, 55 closed |
| 5 | defects still open, none of high severity |

![First run and re-test results](S5-35/slide13_chart.png)

**Say:**

> In the first run, three hundred and sixty-six cases passed. That is ninety-three percent of the cases we could execute, below our target of ninety-five. Other cases were blocked, because a page or some test data was missing.
>
> In the whole project we found sixty defects, and seven were high. For example, the password recovery page did not exist. We fixed all seven, and ran every failed, blocked and skipped case again. Now all four hundred and seventy-five cases have passed. Fifty-five defects are closed, and five are still open, but none of them is high.

**Source:** Test Report v1.1. First run: 366 Pass, 27 Fail, 45 Blocked, 37 Not executed; 366 / 393 = 93.1%. After the re-tests: 475 Pass. Defects from manual and automated tests: 60 found (7 High, 27 Medium, 26 Low), 55 closed, 5 open: B050 and B052 (Medium), B048, B049 and B060 (Low).

### Slide 14: Automated testing (0:45)

**Message line:** 2,648 unit tests and 421 system test scenarios

| Unit tests: `npm run test:coverage` | System tests: `npm run cy:coverage` |
| --- | --- |
| An AI agent drafts the tests, a member reviews them | Opens the real pages in a browser |
| They run without a database | At least 5 scenarios for each of the 54 use cases |
| One report: results and coverage | Maps each scenario to a feature |

The script on the right (`uc22-login.cy.js`) does not change.

**Say:**

> For unit tests we built a testing agent. It asks an AI model for the tests, runs them, and writes a report. Then a team member reviews the result. We have more than twenty-six hundred unit tests, and all of them pass.
>
> For system tests, Cypress opens the real pages in a browser. On the right, it types a wrong password and checks the error message. We have four hundred and twenty-one scenarios, and all but three pass.
>
> They also found defects that manual testing missed. For example, a receptionist could not save a correction of a body measurement.

**Source:** Automated Testing Report v1.0, Sections 1.2, 3 and 4: 2,648 unit tests passed, 0 failed; 421 scenarios, 418 passed, 3 failed (ST-UC2.1-01, ST-UC2.10-01 and ST-UC2.24-06; defects B048, B060 and B049, all Low). Example defect: B046.

### Slide 15: Test coverage (0:40)

**Message line:** Unit and system tests are both above our 80% target

| Card | Text |
| --- | --- |
| 93.2% | of the server statements covered by the system tests |
| 194 of 197 | features have a passing system test (98.5%) |

![Unit test coverage on 15 December and now](S5-35/slide15_chart.png)

**Say:**

> Our target is eighty percent. On the fifteenth of December, unit tests covered sixty-five percent of the server statements. Now they cover ninety-nine point six.
>
> In one full run, the system tests cover ninety-three percent, and one hundred and ninety-four of one hundred and ninety-seven features have a passing scenario. The other three need a mail server or a file storage that is down, so we tested them by hand.
>
> High coverage does not prove that there are no defects. It only shows that almost every line ran at least once.

**Source:** Automated Testing Report v1.0, Sections 5 to 7. Unit tests: statements 99.6%, functions 99.5%, branches 98.8%. System tests: statements 93.2%, functions 94.6%, branches 85.3%. Functional coverage: 194 of 197 features. Coverage counts the server code only, not the browser code. Baseline of 15 December: S5-14 Coverage Baseline.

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
4. Open Counter sales in one tab and Front-desk entry in a second tab. For the full tab list of all speakers, see Section 2.2 of the demo script.

**Script:**

| Time | Action | Say |
| --- | --- | --- |
| 0:10 | Show Counter sales | "This is Lan, a receptionist. A member, Hung, wants a personal training package." |
| 0:20 | Type 0901234567, press Enter. Add "PT 1 kèm 1 (10 buổi)" | "I find the member by phone number. Gold members get five percent off: three point eight million dong." |
| 0:15 | Tick "Received … in full", click "Confirm & issue invoice", scroll to the invoice | "The member pays, and I issue the invoice. The invoice, the package and thirty-eight points are saved together, or not at all." |
| 0:15 | Second tab: type 0901234567, press Enter, click "Record check-in" | "Now the member checks in. The system checks the hours, the account and the package. Done." |
| 0:10 | Go to slide 17 | "One visit, and everything is ready. Now Dat will show you our AI features." |

If a step fails, try it once more at most. Then go back to the three pictures on the slide and say the same text.

**Source:** the full flow was run on 26/12 on a fresh demo database: invoice 3.800.000 ₫, points 138 to 176, check-in recorded.

## 3. Likely questions

| Question | Short answer |
| --- | --- |
| Do 475 passes mean there are no defects? | No. They mean that the cases we designed pass. The automated tests found more defects later, and five defects are still open. |
| Which defects are still open? | Five, none high. Two screens load only the first 100 rows. The other three are a date format, the order of two checks, and a message that is shown too early. |
| Which Cypress scenarios fail? | Three of 421, and each one is a known low-severity defect. The API returns a date with a time instead of only the date. Two checks of a work shift run in a different order than the test expects. And "Create session" says "No classes yet." when it is clicked before the list has loaded. |
| Can you trust tests written by AI? | Not without a check. The agent runs each test, and a team member reviews it. A test that still fails is reported, not hidden. |
| How do you unit test without a database? | We replace the repository functions with fakes. The real SQL, triggers and procedures are checked by the integration tests on SQL Server. |
| Why is system coverage lower than unit coverage? | Unit tests can force every error branch with fakes. System tests go through real screens, where some errors are hard to cause. |
| Which features have no automated system test? | Three: the mail server is down for password recovery, the mail server is down for the freed-slot email, and the storage fails for a training plan. We tested them by hand. |
| What happens if two receptionists sell the last item? | Checkout runs in one transaction and checks the stock again before it saves, so the stock cannot go below zero. The second sale is refused. |
| What did you not test? | Load, real phones and tablets, and the coverage of the browser code. |
