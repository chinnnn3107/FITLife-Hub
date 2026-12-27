# PA5 – Task Descriptions (Sprints 5–6)

> Revised on 05/12/2026 from the official PA5 document (`PA5-24C01`).
> **Presentation:** 29/12/2026, 8:00 (tentative).
> **Submission deadline:** 27/12/2026, 23:00 (moved up from 31/12 by the lecturer).
> **Total:** 170 points.
> **Sprint:** tasks due by 13/12 stay in Sprint 5 (30/11 – 13/12); later tasks go to a proposed Sprint 6 (14/12 – 29/12). Common fields:
> **Type** Task
> **Status** To Do. Dates are dd/mm/yyyy.
> Jira: S5-01 = SCRUM-110, S5-02 = SCRUM-111, S5-03 = SCRUM-113, S5-04 = SCRUM-114, S5-05 = SCRUM-112, S5-06 = SCRUM-115, S5-07 = SCRUM-119, S5-08 = SCRUM-120, S5-09 = SCRUM-121, S5-10 = SCRUM-122, S5-11 = SCRUM-124, S5-12 = SCRUM-123, S5-13 = SCRUM-125, S5-15 = SCRUM-138, S5-16 = SCRUM-139, S5-17 = SCRUM-144, S5-22 = SCRUM-132, S5-23 = SCRUM-128, S5-24 = SCRUM-129, S5-25 = SCRUM-130, S5-26 = SCRUM-131, S5-27 = SCRUM-137, S5-28 = SCRUM-133, S5-29 = SCRUM-134, S5-30 = SCRUM-136, S5-31 = SCRUM-141, S5-33 = SCRUM-140, S5-34 = SCRUM-135, S5-36 = SCRUM-142, S5-40 = SCRUM-145, S5-42 = SCRUM-143.
> **Created on Jira (07/12/2026):** S5-14 = SCRUM-147, S5-18 = SCRUM-148, S5-19 = SCRUM-149, S5-20 = SCRUM-150, S5-21 = SCRUM-151, S5-32 = SCRUM-152, S5-35 = SCRUM-155, S5-37 = SCRUM-154, S5-38 = SCRUM-156, S5-39 = SCRUM-157, S5-41 = SCRUM-153. Summaries, dates, and rank on Jira follow the S5 numbers (07/12/2026); tasks due after 13/12 are in Sprint 6.
> **Reassigned on 11/12/2026:** Gia Hưng is in hospital. S5-04 is finished and merged and stays under Hưng; Hưng's tasks due before 25/12 are shared between Trinh (S5-06, S5-33), Hiền (S5-11, S5-21, S5-31) and Đạt (S5-25). The Week 9 and Week 10 reports (S5-12, S5-17) move from Hiền to Đạt. Hưng keeps the work from 25/12 on: S5-34, the reviews of S5-35 and S5-36, and Hưng's share of S5-41 and S5-42. Jira was updated on 12/12/2026, except the later move of S5-12 and S5-17 to Đạt.
> **Final exams 21/12 – 25/12:** no task is scheduled on these days.
> The website and the AI assistant keep Vietnamese as the default language, with English as an option. Documents, slides, and the talk are in English.

## Official requirements

| Part                              | Points | Requirement                                                                                                                                                           | Tasks                                               |
| --------------------------------- | :----: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| a. Implementation                 |   –    | All features implemented before testing; graded in the presentation                                                                                                   | S5-01 to S5-05, S5-07, S5-09                        |
| b. Test design, execution, report |   15   | At least 3 test cases per implemented use case; execute all; test report and summary sheet                                                                            | S5-01 to S5-04, S5-36                               |
| c. Automated testing              |   30   | Unit testing agents with one command; at least 5 system scenarios per use case; functional coverage and statement coverage (unit and system) at least 80%; one report | S5-06, S5-14, S5-18 to S5-21, S5-23 to S5-26, S5-33 |
| d. Execution and tracking         |   20   | Follow the plan and track the work                                                                                                                                    | Jira, all tasks                                     |
| e. Weekly reports                 |   5    | Reports up to the presentation                                                                                                                                        | S5-12, S5-17, S5-32, S5-37, S5-39                   |
| f. Presentation and oral exam     |  100   | 15 minutes + up to 10 minutes Q&A, 15–20 slides, each member at least 2 minutes; individual answers 40 points                                                         | S5-22, S5-27 to S5-31, S5-34, S5-35, S5-41, S5-42   |

## Removed tasks

The official document does not ask for an AI model evaluation. Delete or close on Jira: SCRUM-116 (Build the AI Evaluation Dataset), SCRUM-126 (Run the AI Model Experiments), SCRUM-127 (Write the ML Model Evaluation Document).

## Overview

Rows are ordered by due date. IDs are numbered by due date.

| ID    | Summary                                                                                         | Epic  | Assignee              | Priority | Start |  Due  | Est. (h) | Sprint |
| ----- | ----------------------------------------------------------------------------------------------- | ----- | --------------------- | -------- | :---: | :---: | :------: | :----: |
| S5-01 | Fix Defects: Accounts, Staff & Check-in                                                         | EP-01 | Hiền Trần Lê Thu      | High     | 30/11 | 01/12 |    6     |   5    |
| S5-02 | Fix Defects: PT Booking, Group Sessions & Training Plan                                         | EP-02 | Trinh Nguyễn Thị Ngọc | High     | 30/11 | 01/12 |    2     |   5    |
| S5-03 | Fix Defects: Packages, POS & Revenue                                                            | EP-04 | Dat Pham              | High     | 30/11 | 01/12 |    10    |   5    |
| S5-04 | Fix Defects: Branches, Loyalty, Group Classes & Body Measurement                                | EP-03 | Gia Hưng              | High     | 30/11 | 01/12 |    8     |   5    |
| S5-05 | AI Assistant Backend: Endpoints & Member Data                                                   | EP-06 | Dat Pham              | Highest  | 30/11 | 02/12 |    7     |   5    |
| S5-06 | Set Up the Shared Cypress Project                                                               | EP-07 | Trinh Nguyễn Thị Ngọc | High     | 30/11 | 03/12 |    3     |   5    |
| S5-07 | AI Assistant: LLM Integration, Guardrails & Fallback                                            | EP-06 | Dat Pham              | Highest  | 02/12 | 04/12 |    7     |   5    |
| S5-08 | Review the UI & Update the Frontend                                                             | EP-07 | Trinh Nguyễn Thị Ngọc | High     | 02/12 | 04/12 |    6     |   5    |
| S5-09 | Connect the Chat UI to the Real AI API                                                          | EP-06 | Dat Pham              | High     | 04/12 | 05/12 |    4     |   5    |
| S5-10 | Prepare Vietnamese Demo Seed Data                                                               | EP-07 | Hiền Trần Lê Thu      | High     | 03/12 | 06/12 |    5     |   5    |
| S5-11 | Review the Demo Screens in Vietnamese & English                                                 | EP-07 | Hiền Trần Lê Thu | High     | 03/12 | 06/12 |    4     |   5    |
| S5-12 | Prepare the Week 9 Weekly Report                                                                | EP-08 | Dat Pham      | Medium   | 05/12 | 06/12 |    2     |   5    |
| S5-13 | Prepare the Demo Environment                                                                    | EP-02 | Trinh Nguyễn Thị Ngọc | Highest  | 03/12 | 08/12 |    4     |   5    |
| S5-14 | Set Up the Unit Testing Agent & Code Coverage                                                   | EP-07 | Dat Pham              | Highest  | 07/12 | 09/12 |    8     |   5    |
| S5-15 | Update the Vision, Use-Case Specification & Database Design                                     | EP-08 | Hiền Trần Lê Thu      | Medium   | 07/12 | 11/12 |    4     |   5    |
| S5-16 | Update the SDP, SAD & API Contract                                                              | EP-08 | Trinh Nguyễn Thị Ngọc | Medium   | 10/12 | 11/12 |    5     |   5    |
| S5-17 | Prepare the Week 10 Weekly Report                                                               | EP-08 | Dat Pham      | Medium   | 12/12 | 13/12 |    2     |   5    |
| S5-18 | Unit Tests with the Testing Agent: Accounts, Staff & Check-in                                   | EP-01 | Hiền Trần Lê Thu      | High     | 09/12 | 15/12 |    8     |   6    |
| S5-19 | Unit Tests with the Testing Agent: PT Booking, Group Sessions & Training Plan                   | EP-02 | Trinh Nguyễn Thị Ngọc | High     | 09/12 | 15/12 |    8     |   6    |
| S5-20 | Unit Tests with the Testing Agent: Packages, POS, Revenue & AI Assistant                        | EP-04 | Dat Pham              | High     | 09/12 | 15/12 |    8     |   6    |
| S5-21 | Unit Tests with the Testing Agent: Branches, Loyalty, Group Classes & Body Measurement          | EP-03 | Hiền Trần Lê Thu      | High     | 09/12 | 15/12 |    8     |   6    |
| S5-22 | Prepare the Slide Template                                                                      | EP-08 | Trinh Nguyễn Thị Ngọc | High     | 14/12 | 16/12 |    2     |   6    |
| S5-23 | Automate Cypress Test Cases: Accounts, Staff & Check-in (14 use cases)                          | EP-07 | Hiền Trần Lê Thu      | High     | 07/12 | 18/12 |    28    |   6    |
| S5-24 | Automate Cypress Test Cases: PT Booking, Group Sessions & Training Plan (13 use cases)          | EP-07 | Trinh Nguyễn Thị Ngọc | High     | 07/12 | 18/12 |    26    |   6    |
| S5-25 | Automate Cypress Test Cases: Branches, Loyalty, Group Classes & Body Measurement (14 use cases) | EP-07 | Dat Pham              | High     | 07/12 | 18/12 |    28    |   6    |
| S5-26 | Automate Cypress Test Cases: Packages, POS, Revenue & AI Assistant (13 use cases)               | EP-07 | Dat Pham              | High     | 07/12 | 18/12 |    26    |   6    |
| S5-27 | Write the Demo Script & Record a Backup Video                                                   | EP-08 | Hiền Trần Lê Thu      | High     | 16/12 | 18/12 |    4     |   6    |
| S5-28 | Presentation Part: Problem Statement, Product Position, Users/Market, Use-Case Model & NFR      | EP-08 | Hiền Trần Lê Thu      | High     | 17/12 | 20/12 |    4     |   6    |
| S5-29 | Presentation Part: Team Structure, Architecture & Technologies                                  | EP-08 | Trinh Nguyễn Thị Ngọc | High     | 17/12 | 20/12 |    4     |   6    |
| S5-30 | Presentation Part: AI Features, AI Demo & Conclusion                                            | EP-08 | Dat Pham              | High     | 17/12 | 20/12 |    4     |   6    |
| S5-31 | Prepare the Q&A Question Bank                                                                   | EP-08 | Hiền Trần Lê Thu      | Medium   | 17/12 | 20/12 |    4     |   6    |
| S5-32 | Prepare the Week 11 Weekly Report                                                               | EP-08 | Hiền Trần Lê Thu      | Medium   | 19/12 | 20/12 |    2     |   6    |
| S5-33 | Write the Automated Testing Report (Unit, System & Coverage)                                    | EP-07 | Trinh Nguyễn Thị Ngọc | High     | 19/12 | 20/12 |    8     |   6    |
| S5-34 | Presentation Part: Software Testing, Checkout & Check-in Demo                                   | EP-08 | Gia Hưng              | High     | 26/12 | 26/12 |    4     |   6    |
| S5-35 | Merge the Slides                                                                                | EP-08 | Trinh Nguyễn Thị Ngọc | High     | 26/12 | 26/12 |    2     |   6    |
| S5-36 | Update the Test Plan & Consolidate the Test Report                                              | EP-07 | Trinh Nguyễn Thị Ngọc | Medium   | 25/12 | 27/12 |    5     |   6    |
| S5-37 | Prepare the Week 12 Weekly Report                                                               | EP-08 | Hiền Trần Lê Thu      | Medium   | 26/12 | 27/12 |    2     |   6    |
| S5-38 | Publish Release sprint-6                                                                        | EP-08 | Trinh Nguyễn Thị Ngọc | Highest  | 27/12 | 27/12 |    2     |   6    |
| S5-39 | Prepare the Week 13 Weekly Report                                                               | EP-08 | Hiền Trần Lê Thu      | Medium   | 27/12 | 27/12 |    2     |   6    |
| S5-40 | Package & Submit PA5                                                                            | EP-08 | Trinh Nguyễn Thị Ngọc | Highest  | 27/12 | 27/12 |    4     |   6    |
| S5-41 | Prepare for the Oral Exam: Cross-Module Walkthroughs                                            | EP-08 | Trinh Nguyễn Thị Ngọc | High     | 28/12 | 28/12 |    8     |   6    |
| S5-42 | Rehearse the Presentation                                                                       | EP-08 | Trinh Nguyễn Thị Ngọc | High     | 28/12 | 28/12 |    12    |   6    |

**Estimated hours of the open tasks** (as of 11/12; S5-41 and S5-42 split between the four members): Hiền Trần Lê Thu 78, Trinh Nguyễn Thị Ngọc 80, Dat Pham 84, Gia Hưng 9. Tasks already Done or In Review are not counted.

---

### S5-01: Fix Defects: Accounts, Staff & Check-in

| Field      | Value                                   |
| ---------- | --------------------------------------- |
| Epic       | EP-01: Accounts & Membership (SCRUM-21) |
| Assignee   | Hiền Trần Lê Thu                        |
| Priority   | High                                    |
| Start date | 30/11/2026                              |
| Due date   | 01/12/2026                              |
| Estimate   | 6 h                                     |

#### Description

Fix the defects found in S4-11A and the integration issues of the Accounts, Staff & Check-in modules before the code freeze on 07/12. Part of this work was done in Sprint 4: PR #84 (password recovery, change password, and staff Members screens, defects B001-B009) is merged into `dev`, so only the retest and the remaining issues are left. This task also finishes the manual test execution of PA5 part (b) for UC 2.1-2.5, 2.16, 2.20, 2.21, 2.24-2.27, 2.29, 2.37 (S4-06A); Sprint 4 result: 93 Pass, 6 Fail, 16 Blocked, 1 Not executed.

#### Tasks

- Pull the latest `dev` and rebuild the database with `src/database/run-all.ps1`.
- Retest B001-B009 on the merged build and record the result in the S4-11A test report.
- List the other open defects from S4-11A and the integration issue log, with severity and linked test case.
- Fix High severity and demo-path defects first (login, check-in, member lookup), then Medium.
- Add or update a test for each fixed defect.
- Update the status in Jira and in the test sheet.
- List the cases that are Blocked, Not executed, or Failed in the S4-06A sheet and the cases whose steps changed after the fixes.
- Execute them on the fixed build and retest the fixed defects; keep the valid Sprint 4 results of the other cases.
- Fill Actual Result, Status (Passed/Failed), Tester, and Date Tested for every case, and log a defect for each Failed case.

#### Acceptance Criteria

- B001-B009 are retested and closed, or reopened with evidence.
- No open High severity defect.
- Each remaining defect has a severity and is listed as a known limitation.
- `npm test` passes.
- No test case of these use cases is Blocked or Not executed; every Failed case has a defect.

#### Deliverables / Evidence

- Bug-fix source code, updated defect list, retest screenshots.
- Git commit / pull request.

#### Dependencies

- S4-11A test report, PR #84.

#### Collaborators

- Other module owners - Cross-module defects.

#### Reviewer

- **Trinh** - PM

### S5-02: Fix Defects: PT Booking, Group Sessions & Training Plan

| Field      | Value                                     |
| ---------- | ----------------------------------------- |
| Epic       | EP-02: PT Booking & Scheduling (SCRUM-22) |
| Assignee   | Trinh Nguyễn Thị Ngọc                     |
| Priority   | High                                      |
| Start date | 30/11/2026                                |
| Due date   | 01/12/2026                                |
| Estimate   | 2 h                                       |

#### Description

Fix the integration issues and regressions of the PT Booking, Group Sessions & Training Plan modules before the code freeze on 07/12. Part of this work was done in Sprint 4: all defects of the S4-11B report are already Closed. This task also finishes the manual test execution of PA5 part (b) for UC 2.10-2.15, 2.17-2.19, 2.28, 2.47-2.49 (S4-06B); Sprint 4 result: all 100 executed cases Pass.

#### Tasks

- Pull the latest `dev` and rebuild the database with `src/database/run-all.ps1`.
- Run the regression of the main flows: book, cancel, record absence, complete, rate (UC 2.11-2.18).
- Check the PT rules again: 3 sessions or requests per week, 1 per day, no double booking of a slot.
- Check booking requests, freed-slot emails (UC 2.47, 2.48), group session registration, and training plan upload (10 MB PDF limit).
- Check the effect of other modules (check-in, checkout of a PT package, account lock) on booking.
- Fix new issues, add or update a test for each, and log them in Jira.
- Retest the cases affected by the fixes in the S4-06B sheet and update their results; no case may be left without a result.

#### Acceptance Criteria

- The regression list is executed and recorded.
- No open High severity defect.
- Remaining issues have a severity and are listed as known limitations.
- `npm test` passes.

#### Deliverables / Evidence

- Regression result list, bug-fix source code.
- Git commit / pull request.

#### Dependencies

- S4-11B test report.

#### Collaborators

- Other module owners - Cross-module defects.

#### Reviewer

- **Hưng** - QA

### S5-03: Fix Defects: Packages, POS & Revenue

| Field      | Value                               |
| ---------- | ----------------------------------- |
| Epic       | EP-04: Finance & Loyalty (SCRUM-24) |
| Assignee   | Dat Pham                            |
| Priority   | High                                |
| Start date | 30/11/2026                          |
| Due date   | 01/12/2026                          |
| Estimate   | 10 h                                |

#### Description

Fix the defects found in S4-11C and the integration issues of the Packages, POS & Revenue modules before the code freeze on 07/12. Part of this work was done in Sprint 4. The number of defects depends on the S4-11C report; re-estimate after it. This task also finishes the manual test execution of PA5 part (b) for UC 2.7-2.9, 2.30-2.36, 2.38, 2.39, 2.54 (S4-06C); Sprint 4 result: 80 Pass, 8 Fail, 14 Blocked, 35 Not executed.

#### Tasks

- Take the failed and blocked test cases of S4-11C and list them with severity.
- Fix the checkout first (UC 2.31): stock decrease, insufficient stock, price change, rollback, loyalty points, and package activation.
- Fix package and product management, inventory, invoices, revenue, and report screens (UC 2.9, 2.30, 2.32-2.36, 2.54).
- Check that the Receptionist sees only the data of their own branch.
- Add or update a test for each fixed defect; run `npm run test:sql` for the checkout.
- Retest and update the status in Jira and the test sheet.
- List the cases that are Blocked, Not executed, or Failed in the S4-06C sheet and the cases whose steps changed after the fixes.
- Execute them on the fixed build and retest the fixed defects; keep the valid Sprint 4 results of the other cases.
- Fill Actual Result, Status (Passed/Failed), Tester, and Date Tested for every case, and log a defect for each Failed case.

#### Acceptance Criteria

- No open High severity defect.
- The counter sale of a PT package works from start to end (demo path).
- Each remaining defect has a severity and is listed as a known limitation.
- `npm test` passes.
- No test case of these use cases is Blocked or Not executed; every Failed case has a defect.

#### Deliverables / Evidence

- Bug-fix source code, updated defect list, retest screenshots.
- Git commit / pull request.

#### Dependencies

- S4-11C test report.

#### Collaborators

- Other module owners - Cross-module defects.

#### Reviewer

- **Hiền** - BA

### S5-04: Fix Defects: Branches, Loyalty, Group Classes & Body Measurement

| Field      | Value                                    |
| ---------- | ---------------------------------------- |
| Epic       | EP-03: Frontdesk & Facilities (SCRUM-23) |
| Assignee   | Gia Hưng                                 |
| Priority   | High                                     |
| Start date | 30/11/2026                               |
| Due date   | 01/12/2026                               |
| Estimate   | 8 h                                      |

#### Description

Fix the defects found in S4-11D and the integration issues of the Branches, Loyalty, Group Classes & Body Measurement modules before the code freeze on 07/12. Part of this work was done in Sprint 4. The number of defects depends on the S4-11D report; re-estimate after it. This task also finishes the manual test execution of PA5 part (b) for UC 2.6, 2.22, 2.23, 2.40-2.46, 2.50-2.53 (S4-06D); Sprint 4 result: 96 Pass, 11 Fail, 14 Blocked, 1 Not executed.

#### Tasks

- Take the failed and blocked test cases of S4-11D and list them with severity.
- Fix branches, amenities, and occupancy (UC 2.6, 2.22, 2.23).
- Fix member tiers and the year closing (UC 2.40, 2.41), including the tier upgrade after an invoice.
- Fix group classes and registrations (UC 2.42-2.46), body measurements and exercise library (UC 2.50-2.53).
- Add or update a test for each fixed defect.
- Retest and update the status in Jira and the test sheet.
- List the cases that are Blocked, Not executed, or Failed in the S4-06D sheet and the cases whose steps changed after the fixes.
- Execute them on the fixed build and retest the fixed defects; keep the valid Sprint 4 results of the other cases.
- Fill Actual Result, Status (Passed/Failed), Tester, and Date Tested for every case, and log a defect for each Failed case.

#### Acceptance Criteria

- No open High severity defect.
- Role and branch scope are correct on the fixed screens.
- Each remaining defect has a severity and is listed as a known limitation.
- `npm test` passes.
- No test case of these use cases is Blocked or Not executed; every Failed case has a defect.

#### Deliverables / Evidence

- Bug-fix source code, updated defect list, retest screenshots.
- Git commit / pull request.

#### Dependencies

- S4-11D test report.

#### Collaborators

- Other module owners - Cross-module defects.

#### Reviewer

- **Trinh** - PM

### S5-05: AI Assistant Backend: Endpoints & Member Data

| Field      | Value                          |
| ---------- | ------------------------------ |
| Epic       | EP-06: AI Assistant (SCRUM-26) |
| Assignee   | Dat Pham                       |
| Priority   | Highest                        |
| Start date | 30/11/2026                     |
| Due date   | 02/12/2026                     |
| Estimate   | 7 h                            |

#### Description

Move the AI assistant (UC 2.38 Ask AI FAQ assistant, UC 2.39 Get personalized member info) from the Python fallback demo (`src/server/assistant`, mock data) into the Express backend, with real authentication and SQL Server data, following API Contract Specification v1.2. The LLM itself is added in S5-07.

#### Tasks

- Create the module `src/server/src/modules/assistant` (routes, controller, service, repository) and mount it in `src/routes.js`.
- Add `POST /ai/chat` (role MEMBER): body `message` (1-500 characters, not blank), `language` (`vi`/`en`), optional `conversationId`; response `conversationId`, `answer`, `mode`, `sources`, `isRefused`, `suggestedScreen`.
- Add `DELETE /ai/conversations/{conversationId}` (own conversation only, 204; 404 for another member's).
- Port the three read-only tools of `domain.py` to SQL Server queries: FaqSearchTool (approved entries of `knowledge-base.json`), ClubInfoTool (branches, hours, packages, products, tiers), MyMembershipTool (own purchased packages, PT quota, points, tier, appointments).
- Take the member identity from the JWT only; return 422 for identity overrides or unknown fields.
- Keep the keyword matching of the demo as the FALLBACK mode and keep a short-lived conversation history.
- Add a per-account rate limit (429 with Retry-After) and the standard error envelope.
- Add API tests in `src/server/tests` (success, validation, 401, 403, other member's data, rate limit).

#### Acceptance Criteria

- Both endpoints work on `FITLifeDB` for a logged-in Member; the 8 suggested questions of the chat widget get answers from real data.
- A Member can never read another Member's data; other roles get 403.
- The assistant performs no write operation on business data.
- `npm test` and `npm run check` pass.

#### Deliverables / Evidence

- AI module source code and tests.
- Sample request and response screenshots.
- Git commit / pull request.

#### Dependencies

- S4-17 Prompt & Guardrail Document, API Contract v1.2, existing assistant demo and its TESTING.md.

#### Collaborators

- **Trinh** - Backend integration and security.
- **Hiền** - Member and package data.

#### Reviewer

- **Trinh** - PM

### S5-06: Set Up the Shared Cypress Project

| Field      | Value                                           |
| ---------- | ----------------------------------------------- |
| Epic       | EP-07: Shared UI & Quality Assurance (SCRUM-27) |
| Assignee   | Trinh Nguyễn Thị Ngọc                           |
| Priority   | High                                            |
| Start date | 30/11/2026                                      |
| Due date   | 03/12/2026                                      |
| Estimate   | 3 h                                             |

#### Description

Create the shared Cypress project in `docs/test/cypress` that all system tests use (PA5 part c.2: at least 5 scenarios per use case, 54 use cases; functional coverage at least 80%). No spec file is committed to the repository yet (the local folder only keeps screenshot folders of an earlier trial with UC 2.2, 2.4, 2.5, 2.11, and 2.20), so the project starts from this task. It blocks S5-23 to S5-26.

#### Tasks

- **Project:** add `package.json` (Cypress, code coverage and report packages), `cypress.config.js` (base URL `http://localhost:3000`), and keep `node_modules`, screenshots, videos, and reports in `.gitignore`.
- **Folders:** one folder per module under `cypress/e2e` (`accounts-staff-checkin`, `pt-booking`, `branch-loyalty-class-body`, `package-pos-report-ai`), one spec file per use case, named `uc<number>-<short-name>.cy.js` (for example `uc220-check-in.cy.js`).
- **Scenario naming:** each `it()` title starts with `ST-UC<number>-<nn>` and notes the source manual test case, for example `ST-UC2.20-01 (TC-UC2.20-01) Receptionist checks a member in`.
- **Shared commands** in `cypress/support`: `loginAs(role)`, `logout()`, `setLanguage(lang)`, `waitForLoading()`, and `resetData()`. `loginAs` also sets `fitlife.apiBaseUrl` to `/api/v1` in localStorage so public pages call the real API.
- **Test accounts:** one fixture with a seeded account per role (Admin, Branch Manager, Receptionist, PT, Instructor, Member). Read the password from an environment variable or an untracked `cypress.env.json`.
- **Data reset:** one script that rebuilds the database (`src/database/run-all.ps1`) and loads the test data, so every run starts from the same state.
- **Selectors:** prefer `id` or `data-` attributes; list the missing ones and ask module owners to add them.
- **Mapping sheet:** create `docs/test/FITLife_Feature_Scenario_Mapping.xlsx` with columns Feature ID, Use case, Feature name, Owner, Scenario ID, Spec file, Source test case, Result. Pre-fill all features of the 54 use cases from the Use-Case Specification.
- **Report:** add an HTML (mochawesome) or JUnit reporter, and the npm scripts `cy:open`, `cy:run`, and `cy:run -- --spec <folder>`.
- **README:** `docs/test/cypress/README.md` with install, data reset, run all, run one module, and where the report and screenshots are saved.
- **Example:** write one complete spec (UC 2.2 login, 5 scenarios) as the model for the other members.

#### Acceptance Criteria

- After cloning, a member follows the README and runs the example spec with one command.
- The 5 scenarios of the example spec pass twice in a row after a data reset.
- A run produces a report with Passed/Failed and screenshots of failures.
- The mapping sheet lists every feature, so the total used for functional coverage is fixed.

#### Deliverables / Evidence

- Cypress project, README, example spec, mapping sheet, sample report.
- Git commit / pull request.

#### Dependencies

- Running application (`src/server/README.md`).

#### Collaborators

- All members.

#### Reviewer

- **Đạt** - Developer

### S5-07: AI Assistant: LLM Integration, Guardrails & Fallback

| Field      | Value                          |
| ---------- | ------------------------------ |
| Epic       | EP-06: AI Assistant (SCRUM-26) |
| Assignee   | Dat Pham                       |
| Priority   | Highest                        |
| Start date | 02/12/2026                     |
| Due date   | 04/12/2026                     |
| Estimate   | 7 h                            |

#### Description

Connect the AI endpoint to the chosen LLM (Gemini as proposed in the SAD) with the prompts and guardrails of S4-17, and fall back safely when the LLM is unavailable.

#### Tasks

- Add the LLM client behind an interface so another model can be compared; read the API key and model name from `.env` and add them to `.env.example`.
- Expose the three read-only tools to the model through function calling; the server adds the member ID, never the model.
- Apply the system prompt: answer only from FITLife data, Vietnamese by default, refuse out-of-scope and change requests.
- Input guardrails: prompt injection, requests about other members, requests to change data (point to the right screen).
- Output guardrails: no personal data of others, no invented prices or schedules; an answer without source data is replaced by the fallback message.
- Use a timeout (10 seconds) and switch to FALLBACK on timeout, quota, or provider errors.
- Log mode, latency, and token usage (no message content or personal data).
- Add tests with a mocked provider (success, timeout, error, refusal).

#### Acceptance Criteria

- `mode` is LLM when the provider works and FALLBACK when it does not.
- Out-of-scope and unsafe questions return `isRefused` = true.
- No API key is committed.
- Tests pass without a real API key.

#### Deliverables / Evidence

- LLM integration source code and tests.
- Updated assistant README with setup steps.
- Git commit / pull request.

#### Dependencies

- S5-05, S4-17, LLM API key.

#### Collaborators

- **Hiền** - Test questions in Vietnamese and English.

#### Reviewer

- **Trinh** - PM

### S5-08: Review the UI & Update the Frontend

| Field      | Value                                           |
| ---------- | ----------------------------------------------- |
| Epic       | EP-07: Shared UI & Quality Assurance (SCRUM-27) |
| Assignee   | Trinh Nguyễn Thị Ngọc                           |
| Priority   | High                                            |
| Start date | 02/12/2026                                      |
| Due date   | 04/12/2026                                      |
| Estimate   | 6 h                                             |

#### Description

Review the screens of all portals (public, member, staff, management) against the final UI design and update the frontend so they are consistent. The language check of the demo screens stays in S5-11.

#### Tasks

- Walk through every menu item of `js/layout/navConfig.js` for each role.
- Compare each screen with the UI Design Document v1.1 and the UI/UX prototype.
- Check layout, spacing, shared components (table, modal, toast, badge), form validation messages, and empty, loading and error states.
- Check desktop (1440px) and mobile (390px) widths.
- Keep an issue list: screen, role, problem, severity, owner, status.
- Fix shared components and screen layout; send module logic problems to the owners.
- Take before and after screenshots of the main fixes.

#### Acceptance Criteria

- Every screen in the menus has been reviewed.
- No broken layout or console error on the demo screens.
- The listed problems are fixed or logged with an owner.
- Existing tests pass.

#### Deliverables / Evidence

- UI issue list, frontend changes, screenshots.
- Git commit / pull request.

#### Dependencies

- UI Design Document v1.1, S5-01 to S5-04.

#### Collaborators

- Module owners - Their screens.

#### Reviewer

- **Hiền** - BA

### S5-09: Connect the Chat UI to the Real AI API

| Field      | Value                          |
| ---------- | ------------------------------ |
| Epic       | EP-06: AI Assistant (SCRUM-26) |
| Assignee   | Dat Pham                       |
| Priority   | High                           |
| Start date | 04/12/2026                     |
| Due date   | 05/12/2026                     |
| Estimate   | 4 h                            |

#### Description

Connect the shared chat widget and the member assistant page to the real AI endpoints.

#### Tasks

- Use the real API in `js/components/chatWidget.js` and `js/pages/member/assistant.js`; keep the mock answer only for the developer preview.
- Send `message`, `language` (current UI language), and `conversationId`.
- Show the answer, mode (AI or fallback), sources, refusal, and a link to the suggested screen.
- Handle loading, disabled send button, 422, 429 (wait message), 503, and network errors.
- Support starting a new conversation and deleting it.
- Add the texts to both `vi.js` and `en.js`; check 390px and desktop widths.

#### Acceptance Criteria

- A Member can ask the suggested questions and gets answers from real data.
- Errors never leave the widget stuck or blank.
- No `[i18n] missing` warning in the console.

#### Deliverables / Evidence

- Chat UI source code and screenshots (answer, refusal, error).
- Git commit / pull request.

#### Dependencies

- S5-05, S5-07.

#### Collaborators

- **Hưng** - Shared UI consistency.

#### Reviewer

- **Hưng** - UI/UX Lead

### S5-10: Prepare Vietnamese Demo Seed Data

| Field      | Value                                           |
| ---------- | ----------------------------------------------- |
| Epic       | EP-07: Shared UI & Quality Assurance (SCRUM-27) |
| Assignee   | Hiền Trần Lê Thu                                |
| Priority   | High                                            |
| Start date | 03/12/2026                                      |
| Due date   | 06/12/2026                                      |
| Estimate   | 5 h                                             |

#### Description

Prepare one seed data set in Vietnamese, matching the default language of the website, used by the demo, the manual test execution, and the Cypress tests. The database work of the project (this seed data and the database design in S5-15) belongs to Hiền once the database is final.

Scope: only the FITLife database in `src/database` and the data this project needs; nothing from another course is used, copied, or submitted here.

#### Tasks

- Move the final database content into the project: check that `src/database` (tables, constraints, views, stored procedures) is complete and matches the application.
- Extend `src/database/seed/06-demo-seed.sql`, running the business data through the stored procedures.
- Create branches, amenities, time slots, work shifts, packages of every type (Gym, Group class, PT, Spa), products with stock, and member tiers with Vietnamese names.
- Create at least one account per role and Members with valid, expired, used-up, and not-yet-started packages.
- Add dates relative to the run date, so schedules and packages are still valid on the presentation day.
- Add history data (check-ins, invoices, PT sessions, ratings) so dashboards and reports are not empty.
- Make `run-all.ps1` the single reset command and list the test accounts in the database README.

#### Acceptance Criteria

- The reset script runs on an empty database without errors and can be run again.
- All main screens show meaningful Vietnamese data.
- The demo scenario has its accounts and data ready.

#### Deliverables / Evidence

- Seed and reset scripts, list of test accounts.
- Git commit / pull request.

#### Dependencies

- Database scripts v1.2.

#### Collaborators

- All module owners - Data needs of their modules.

#### Reviewer

- **Trinh** - PM

### S5-11: Review the Demo Screens in Vietnamese & English

| Field      | Value                                           |
| ---------- | ----------------------------------------------- |
| Epic       | EP-07: Shared UI & Quality Assurance (SCRUM-27) |
| Assignee   | Hiền Trần Lê Thu                           |
| Priority   | High                                            |
| Start date | 03/12/2026                                      |
| Due date   | 06/12/2026                                      |
| Estimate   | 4 h                                             |

#### Description

The website keeps Vietnamese as the default language (`DEFAULT_LANG = 'vi'`), with English as an option. Review the screens shown in the demo in both languages.

#### Tasks

- List the demo screens: login, counter sale, member home, PT booking, AI assistant, revenue dashboard, check-in.
- Walk through them in Vietnamese and in English with the demo seed data.
- Find untranslated, mixed-language, or cut-off text, including server error messages and emails.
- Fix missing keys in `js/i18n` (no `[i18n] missing` warning in the console).
- Check text contrast (WCAG) following the Sprint 3 feedback, and 390px and desktop widths.
- Fix problems or assign them to module owners.

#### Acceptance Criteria

- A new visitor sees the website in Vietnamese and can switch to English.
- No mixed-language or unreadable text on the demo screens.
- Screenshots of each demo screen in both languages are saved.

#### Deliverables / Evidence

- Issue list, UI fixes, screenshots.
- Git commit / pull request.

#### Dependencies

- S5-01 to S5-04, S5-09.

#### Collaborators

- All module owners.

#### Reviewer

- **Trinh** - PM

### S5-12: Prepare the Week 9 Weekly Report

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Dat Pham                                     |
| Priority   | Medium                                               |
| Start date | 05/12/2026                                           |
| Due date   | 06/12/2026                                           |
| Estimate   | 2 h                                                  |

#### Description

Prepare the Week 9 Weekly Report (30/11 - 06/12) on the first week of Sprint 5.

#### Tasks

- Collect updates and evidence (Jira, Git commits, pull requests) from all members.
- Achievements: list the tasks of the week with due date, responsibility, and % complete; a task due in a later week is In Progress.
- Issues and impacts: at least the open risks (AI integration, defects, automation workload) with follow-up and owner.
- Next week's goals: the tasks starting or continuing in Week 10.
- Use the course template and the format of the previous reports.
- Save it in `docs/management/weekly_reports`.

#### Acceptance Criteria

- All members' contributions are documented.
- Task names, dates, and status match Jira.
- The Project Manager reviews the report.

#### Deliverables / Evidence

- Week 9 Weekly Report.
- Git commit / pull request.

#### Dependencies

- Sprint 5 Jira board and Git history.

#### Collaborators

- FITLife Team

#### Reviewer

- **Trinh** - PM

### S5-13: Prepare the Demo Environment

| Field      | Value                                     |
| ---------- | ----------------------------------------- |
| Epic       | EP-02: PT Booking & Scheduling (SCRUM-22) |
| Assignee   | Trinh Nguyễn Thị Ngọc                     |
| Priority   | Highest                                   |
| Start date | 03/12/2026                                |
| Due date   | 08/12/2026                                |
| Estimate   | 4 h                                       |

#### Description

Provide a stable environment for the demo, the rehearsals, and the presentation. The release is published in a separate task near the submission.

#### Tasks

- Decide between cloud deployment and a local demo machine, and record the reason.
- Set up the application, database, seed data, SMTP (or log output), and LLM key; check `/health`.
- Prepare a backup: a second machine or a local copy that can run without the cloud.
- After the code freeze on 07/12, run `npm test`, `npm run check`, and the demo scenario end to end.
- Update the README: requirements, install and run steps, environment variables, and test accounts.

#### Acceptance Criteria

- The demo scenario runs from start to end on the chosen environment.
- Another member can install and run it from the README.

#### Deliverables / Evidence

- Demo environment, updated README.

#### Dependencies

- S5-02, S5-05, S5-01, S5-03, S5-04, S5-07, S5-09, S5-10, S5-11.

#### Collaborators

- **Đạt** - AI configuration.

#### Reviewer

- **Hiền** - BA

### S5-14: Set Up the Unit Testing Agent & Code Coverage

| Field      | Value                                           |
| ---------- | ----------------------------------------------- |
| Epic       | EP-07: Shared UI & Quality Assurance (SCRUM-27) |
| Assignee   | Dat Pham                                        |
| Priority   | Highest                                         |
| Start date | 07/12/2026                                      |
| Due date   | 09/12/2026                                      |
| Estimate   | 8 h                                             |

#### Description

Build the shared base for PA5 parts (c.1) and (c.3): the testing agent, one test command, and coverage for unit and system tests. It blocks S5-18 to S5-21.

#### Tasks

- **Main components:** list the main components of the system (services, controllers, business logic, data access, utilities, AI assistant), and which testing agent and owner covers each one (S5-18 to S5-21). Every main component is covered.
- **Testing agent** (script under `src/server/tests/agent/`, may call an AI coding agent or a test generation tool): given a module name, it generates unit tests for its components, runs them, and writes a report without manual steps.
- **Agent report:** component, test file, test case name, Passed/Failed, in a format that can be copied into the report of S5-33.
- **Mocking rules:** isolate the database, email, and the AI service; reuse `tests/helpers.js` (`useFakes`, fake transaction, SQL error builders). Document the rules in `tests/README.md`.
- **One command** (for example `npm run test:coverage`): runs all unit, service, and stubbed API tests, including the Python tests of the AI assistant, without a database and prints coverage.
- **Coverage tool:** `c8` for the Node.js server (statement/line, function, branch) with HTML output; `coverage.py` with branch coverage for the Python assistant.
- **System test coverage:** one npm script that starts the server under `c8` while Cypress runs; make the server shut down cleanly so the data is written. Save it in a different folder from the unit coverage.
- **Baseline:** run the existing tests, record the three numbers per module, and send them to each module owner.
- **Shared code:** cover `src/shared`, `src/middleware`, and `src/config`, which belong to no single module.
- Document all commands in `src/server/README.md`.
- Ask the lecturer whether coverage must include the client JavaScript.

#### Acceptance Criteria

- One command generates or runs all unit tests (Node.js and Python) and produces the report.
- Every main component is assigned to a testing agent.
- Unit and system coverage reports are in separate folders.
- Unit tests need no real database, email server, or API key.
- Every module owner has the baseline numbers of their modules.

#### Deliverables / Evidence

- Agent script, npm scripts, README section, baseline coverage reports.
- Git commit / pull request.

#### Dependencies

- S5-07, existing tests in `src/server/tests`.

#### Collaborators

- **Trinh** - System test run with coverage.

#### Reviewer

- **Trinh** - PM

### S5-15: Update the Vision, Use-Case Specification & Database Design

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Hiền Trần Lê Thu                                     |
| Priority   | Medium                                               |
| Start date | 07/12/2026                                           |
| Due date   | 11/12/2026                                           |
| Estimate   | 4 h                                                  |

#### Description

Bring the requirement and database design documents in line with the final product.

#### Tasks

- Vision: scope, features, target users, default language (Vietnamese), AI assistant status, and the features not delivered with reasons.
- Use-Case Specification: compare the flows with the application and correct differences, including UC 2.38 and 2.39.
- Database design: compare tables, keys, constraints, views, and procedures with `src/database` (the project's own database only; Hiền owns it together with the seed data of S5-10).
- Use the same names, numbers, and document versions across the three documents.
- Update the revision histories.

#### Acceptance Criteria

- The documents match the final product.
- Every difference found is corrected or listed as a limitation.

#### Deliverables / Evidence

- Revised documents.
- Git commit / pull request.

#### Dependencies

- S5-13.

#### Collaborators

- All members.

#### Reviewer

- **Trinh** - PM

### S5-16: Update the SDP, SAD & API Contract

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Trinh Nguyễn Thị Ngọc                                |
| Priority   | Medium                                               |
| Start date | 10/12/2026                                           |
| Due date   | 11/12/2026                                           |
| Estimate   | 5 h                                                  |

#### Description

Bring the project plan and design documents in line with the final implementation, including the AI module.

#### Tasks

- SAD: architecture and class diagrams with the assistant module, deployment diagram with the demo environment, and folder structure.
- SDP: actual progress of Sprints 4 and 5, scope changes, responsibilities, and risks.
- API Contract: compare every endpoint, role, request, response, and error code with the code.
- Use the same document versions in all cross-references.
- Update the revision histories.

#### Acceptance Criteria

- The documents match the final product.
- No endpoint of the application is missing from the API Contract.

#### Deliverables / Evidence

- Revised documents.
- Git commit / pull request.

#### Dependencies

- S5-13.

#### Collaborators

- Module owners.

#### Reviewer

- **Đạt** - Developer

### S5-17: Prepare the Week 10 Weekly Report

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Dat Pham                                     |
| Priority   | Medium                                               |
| Start date | 12/12/2026                                           |
| Due date   | 13/12/2026                                           |
| Estimate   | 2 h                                                  |

#### Description

Prepare the Week 10 Weekly Report (07/12 - 13/12).

#### Tasks

- Collect updates and evidence (Jira, Git commits, pull requests) from all members.
- Achievements: list the tasks of the week with due date, responsibility, and % complete.
- Issues and impacts: open risks (system test workload, coverage target) with follow-up and owner.
- Next week's goals: the tasks starting or continuing in Week 11.
- Use the course template and the format of the previous reports.
- Save it in `docs/management/weekly_reports`.

#### Acceptance Criteria

- All members' contributions are documented.
- Task names, dates, and status match Jira.
- The Project Manager reviews the report.

#### Deliverables / Evidence

- Week 10 Weekly Report.
- Git commit / pull request.

#### Dependencies

- Sprint 5 Jira board and Git history.

#### Collaborators

- FITLife Team

#### Reviewer

- **Trinh** - PM

### S5-18: Unit Tests with the Testing Agent: Accounts, Staff & Check-in

| Field      | Value                                   |
| ---------- | --------------------------------------- |
| Epic       | EP-01: Accounts & Membership (SCRUM-21) |
| Assignee   | Hiền Trần Lê Thu                        |
| Priority   | High                                    |
| Start date | 09/12/2026                              |
| Due date   | 15/12/2026                              |
| Estimate   | 8 h                                     |

#### Description

Use the testing agent of S5-14 to unit test these modules in `src/server/src/modules`: `identity`, `staff`, `workSchedule`, `member`, the check-in part of `membership` (`check-in.*`), and `jobs/auto-check-out.job.js`. Hand-written tests already exist in `src/server/tests`; start from the coverage baseline of S5-14 and work on what is below 80%.

#### Tasks

- Read the baseline and list the files below 80% statement coverage.
- Run the agent on the services, controllers, business logic, data access, and utilities that are not covered yet.
- Review every generated test: remove duplicates, correct wrong assertions, and check that each test has a real assertion on the expected output.
- For each main function cover a normal case, boundary values (BVA), and error or exception cases, with mocks for the database and external services.
- **Priority cases:**
  - Login, locked or terminated account, password reset link expiry, password rules.
  - Account creation: duplicate email or phone, missing fields, one Branch Manager per branch.
  - Check-in/check-out: expired package, double check-in, auto check-out at closing time.
  - Work schedule overlap, salary and PT commission calculation, employee termination.
- Name each test after the rule or use-case step it checks (for example `UC 2.11: rejects a second booking on the same slot`). Put service tests in `src/server/tests/<module>.service.test.js` and pure function tests in `tests/unit/`.
- Record each application fault in `docs/test/FITLife_Test_Report_v1.0.xlsx` (sheet `Bug report`) and create a Jira defect.
- Send the S5-33 owner (Trinh) the agent report (component, test case name, script, Passed/Failed) and the coverage report of your modules.

#### Acceptance Criteria

- All tests pass with the single command, or each failure has a defect.
- Statement/line coverage of every listed module is at least 80%; function and branch coverage are recorded.
- Tests run without a database.

#### Deliverables / Evidence

- Unit test files, agent report, coverage report (HTML and screenshot).
- Git commit / pull request.

#### Dependencies

- S5-14.

#### Collaborators

- **Đạt** - Testing agent.

#### Reviewer

- **Trinh**

### S5-19: Unit Tests with the Testing Agent: PT Booking, Group Sessions & Training Plan

| Field      | Value                                     |
| ---------- | ----------------------------------------- |
| Epic       | EP-02: PT Booking & Scheduling (SCRUM-22) |
| Assignee   | Trinh Nguyễn Thị Ngọc                     |
| Priority   | High                                      |
| Start date | 09/12/2026                                |
| Due date   | 15/12/2026                                |
| Estimate   | 8 h                                       |

#### Description

Use the testing agent of S5-14 to unit test these modules in `src/server/src/modules`: `booking`, `timeSlot`, and `jobs/freed-slot-notification.job.js`. Hand-written tests already exist in `src/server/tests`; start from the coverage baseline of S5-14 and work on what is below 80%.

#### Tasks

- Read the baseline and list the files below 80% statement coverage.
- Run the agent on the services, controllers, business logic, data access, and utilities that are not covered yet.
- Review every generated test: remove duplicates, correct wrong assertions, and check that each test has a real assertion on the expected output.
- For each main function cover a normal case, boundary values (BVA), and error or exception cases, with mocks for the database and external services.
- **Priority cases:**
  - Booking: no remaining PT sessions, slot already taken, past date, cancel deadline (refund of one session), no-show.
  - Session completion, feedback and rating limits, commission of a completed session.
  - Booking request create and close, freed slot notification.
  - Training plan upload: file type, size limit, access permission.
- Name each test after the rule or use-case step it checks (for example `UC 2.11: rejects a second booking on the same slot`). Put service tests in `src/server/tests/<module>.service.test.js` and pure function tests in `tests/unit/`.
- Record each application fault in `docs/test/FITLife_Test_Report_v1.0.xlsx` (sheet `Bug report`) and create a Jira defect.
- Send the S5-33 owner (Trinh) the agent report (component, test case name, script, Passed/Failed) and the coverage report of your modules.

#### Acceptance Criteria

- All tests pass with the single command, or each failure has a defect.
- Statement/line coverage of every listed module is at least 80%; function and branch coverage are recorded.
- Tests run without a database.

#### Deliverables / Evidence

- Unit test files, agent report, coverage report (HTML and screenshot).
- Git commit / pull request.

#### Dependencies

- S5-14.

#### Collaborators

- **Đạt** - Testing agent.

#### Reviewer

- **Hiền**

### S5-20: Unit Tests with the Testing Agent: Packages, POS, Revenue & AI Assistant

| Field      | Value                               |
| ---------- | ----------------------------------- |
| Epic       | EP-04: Finance & Loyalty (SCRUM-24) |
| Assignee   | Dat Pham                            |
| Priority   | High                                |
| Start date | 09/12/2026                          |
| Due date   | 15/12/2026                          |
| Estimate   | 8 h                                 |

#### Description

Use the testing agent of S5-14 to unit test these modules in `src/server/src/modules`: `catalog`, `catalogue`, `membership` (except check-in), `sales` (except loyalty), `inventory`, `reporting`, and the Python assistant in `src/server/assistant`. Hand-written tests already exist in `src/server/tests`; start from the coverage baseline of S5-14 and work on what is below 80%.

#### Tasks

- Read the baseline and list the files below 80% statement coverage.
- Run the agent on the services, controllers, business logic, data access, and utilities that are not covered yet.
- Review every generated test: remove duplicates, correct wrong assertions, and check that each test has a real assertion on the expected output.
- For each main function cover a normal case, boundary values (BVA), and error or exception cases, with mocks for the database and external services.
- **Priority cases:**
  - Checkout: totals, tier discount, insufficient stock, price changed, repeated request (idempotency).
  - Package validity states (not started, valid, expired, used up) and Spa visit confirmation.
  - Reports: empty period, branch and date filters, permissions.
  - AI assistant: refusal of out-of-scope questions, member data only for the owner, fallback when the LLM fails, rate limit.
- Name each test after the rule or use-case step it checks (for example `UC 2.11: rejects a second booking on the same slot`). Put service tests in `src/server/tests/<module>.service.test.js` and pure function tests in `tests/unit/`.
- Record each application fault in `docs/test/FITLife_Test_Report_v1.0.xlsx` (sheet `Bug report`) and create a Jira defect.
- Send the S5-33 owner (Trinh) the agent report (component, test case name, script, Passed/Failed) and the coverage report of your modules.

#### Acceptance Criteria

- All tests pass with the single command, or each failure has a defect.
- Statement/line coverage of every listed module is at least 80%; function and branch coverage are recorded.
- Tests run without a database.

#### Deliverables / Evidence

- Unit test files, agent report, coverage report (HTML and screenshot).
- Git commit / pull request.

#### Dependencies

- S5-14.

#### Collaborators

- **Đạt** - Testing agent.

#### Reviewer

- **Hiền**

### S5-21: Unit Tests with the Testing Agent: Branches, Loyalty, Group Classes & Body Measurement

| Field      | Value                                    |
| ---------- | ---------------------------------------- |
| Epic       | EP-03: Frontdesk & Facilities (SCRUM-23) |
| Assignee   | Hiền Trần Lê Thu                         |
| Priority   | High                                     |
| Start date | 09/12/2026                               |
| Due date   | 15/12/2026                               |
| Estimate   | 8 h                                      |

#### Description

Use the testing agent of S5-14 to unit test these modules in `src/server/src/modules`: `branch`, `groupClass`, `bodyMeasurement`, `exercise`, `health`, the loyalty files of `sales` (`loyalty.*`), and `jobs/loyalty-cycle.job.js`. Hand-written tests already exist in `src/server/tests`; start from the coverage baseline of S5-14 and work on what is below 80%.

#### Tasks

- Read the baseline and list the files below 80% statement coverage.
- Run the agent on the services, controllers, business logic, data access, and utilities that are not covered yet.
- Review every generated test: remove duplicates, correct wrong assertions, and check that each test has a real assertion on the expected output.
- For each main function cover a normal case, boundary values (BVA), and error or exception cases, with mocks for the database and external services.
- **Priority cases:**
  - Branch create and edit: duplicate name, opening hours, amenities.
  - Member tiers: point thresholds at the boundary, yearly loyalty closing.
  - Group session registration: full class, duplicate registration, cancel after the deadline, completion.
  - Body measurement values out of range, history access permission, exercise library validation.
- Name each test after the rule or use-case step it checks (for example `UC 2.11: rejects a second booking on the same slot`). Put service tests in `src/server/tests/<module>.service.test.js` and pure function tests in `tests/unit/`.
- Record each application fault in `docs/test/FITLife_Test_Report_v1.0.xlsx` (sheet `Bug report`) and create a Jira defect.
- Send the S5-33 owner (Trinh) the agent report (component, test case name, script, Passed/Failed) and the coverage report of your modules.

#### Acceptance Criteria

- All tests pass with the single command, or each failure has a defect.
- Statement/line coverage of every listed module is at least 80%; function and branch coverage are recorded.
- Tests run without a database.

#### Deliverables / Evidence

- Unit test files, agent report, coverage report (HTML and screenshot).
- Git commit / pull request.

#### Dependencies

- S5-14.

#### Collaborators

- **Đạt** - Testing agent.

#### Reviewer

- **Đạt**

### S5-22: Prepare the Slide Template

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Trinh Nguyễn Thị Ngọc                                |
| Priority   | High                                                 |
| Start date | 14/12/2026                                           |
| Due date   | 16/12/2026                                           |
| Estimate   | 2 h                                                  |

#### Description

Prepare the shared theme and structure of 15-20 English slides.

#### Tasks

- Create the theme: fonts, colours, title and content layouts, page numbers, team and project name.
- Write the outline with speaker, slide count, and time per part (Hiền 6 slides, Trinh 5, Hưng 5, Đạt 4): 15 minutes in total, at least 2 minutes each.
- Cover every required item: problem and product position, users and market, team, use-case model and NFR, architecture and technologies, software testing (environments, test plan, results, automated testing), demo.
- Share the template by 16/12.

#### Acceptance Criteria

- The outline has 15-20 slides and covers every required item.
- Every member has the template and knows their slides and time.

#### Deliverables / Evidence

- Slide template and outline.

#### Dependencies

- Official PA5 requirements.

#### Collaborators

- All members.

#### Reviewer

- **Hiền** - BA

### S5-23: Automate Cypress Test Cases: Accounts, Staff & Check-in (14 use cases)

| Field      | Value                                           |
| ---------- | ----------------------------------------------- |
| Epic       | EP-07: Shared UI & Quality Assurance (SCRUM-27) |
| Assignee   | Hiền Trần Lê Thu                                |
| Priority   | High                                            |
| Start date | 07/12/2026                                      |
| Due date   | 18/12/2026                                      |
| Estimate   | 28 h                                            |

#### Description

Write and run Cypress specs for 14 use cases in `docs/test/cypress/cypress/e2e/accounts-staff-checkin`, based on the manual test cases of S4-06A (`docs/test/FITLife_S4-06A_Test_Cases.xlsx`). At least 70 scenarios in total.

| Use case | Name | Manual test cases | Min. scenarios |
| --- | --- | :---: | :---: |
| UC 2.1 | Create a new Member/Staff account | 9 | 5 |
| UC 2.2 | Log in & access role portal | 12 | 5 |
| UC 2.3 | Recover password | 7 | 5 |
| UC 2.4 | Change password | 6 | 5 |
| UC 2.5 | Manage member profile | 8 | 5 |
| UC 2.16 | View my working schedule | 7 | 5 |
| UC 2.20 | Process member check-in/check-out | 14 | 5 |
| UC 2.21 | Auto check-out at closing time | 6 | 5 |
| UC 2.24 | Manage work shifts & time slots | 9 | 5 |
| UC 2.25 | Manage employee profiles & branch assignments | 9 | 5 |
| UC 2.26 | Assign & manage employee working schedules | 8 | 5 |
| UC 2.27 | Update base salary & PT session commission | 7 | 5 |
| UC 2.29 | View monthly salary & PT commission report | 7 | 5 |
| UC 2.37 | Terminate employee employment | 7 | 5 |

#### Tasks

- For each use case, pick at least 5 scenarios from the manual test cases: the main success flow, at least one alternative flow, at least one validation or error case, one boundary value, and one permission case where the use case has one.
- Write one spec file per use case with the shared commands of S5-06; title each scenario `ST-UC<number>-<nn>` with the source test case ID.
- Each scenario drives the screen and asserts the visible result (message, table row, status, total), not only that the page loads.
- Each scenario creates the data it needs or relies on the reset seed data, and does not depend on another spec having run first.
- Start with the demo flows (UC 2.2, 2.20).
- UC 2.3: with `SMTP_HOST` empty, take the reset link from the server log.
- UC 2.21: the auto check-out job runs every minute and at start-up; check the exit time on screen or in the database.
- Fill the rows of your use cases in `docs/test/FITLife_Feature_Scenario_Mapping.xlsx` (scenario ID, spec file, result).
- Run on freshly reset data, export the report, and keep screenshots of failures.
- Record each application failure in `docs/test/FITLife_Test_Report_v1.0.xlsx` (sheet `Bug report`) and create a Jira defect. Do not weaken an assertion to make a test pass.
- Run your specs once with the coverage server of S5-14, check the statement coverage of your modules, add scenarios until it is at least 80%, and send the report, mapping rows, and coverage to the S5-33 owner (Trinh).

#### Acceptance Criteria

- All 14 use cases have at least 5 scenarios (at least 70 scenarios).
- The specs run again after a data reset without manual steps.
- Every feature of these use cases is mapped to a scenario, or the reason is noted.
- Each Failed result has a defect or an explanation.
- Statement coverage of your modules under the system tests is at least 80%.

#### Deliverables / Evidence

- Cypress specs, execution report, screenshots, updated mapping sheet.
- Git commit / pull request.

#### Dependencies

- S5-06, S5-10, S5-14, S4-06A.

#### Collaborators

- **Trinh** - QA and Cypress setup.

#### Reviewer

- **Trinh** - PM

### S5-24: Automate Cypress Test Cases: PT Booking, Group Sessions & Training Plan (13 use cases)

| Field      | Value                                           |
| ---------- | ----------------------------------------------- |
| Epic       | EP-07: Shared UI & Quality Assurance (SCRUM-27) |
| Assignee   | Trinh Nguyễn Thị Ngọc                           |
| Priority   | High                                            |
| Start date | 07/12/2026                                      |
| Due date   | 18/12/2026                                      |
| Estimate   | 26 h                                            |

#### Description

Write and run Cypress specs for 13 use cases in `docs/test/cypress/cypress/e2e/pt-booking`, based on the manual test cases of S4-06B (`docs/test/FITLife_S4-06B_Test_Cases.xlsx`). At least 65 scenarios in total.

| Use case | Name | Manual test cases | Min. scenarios |
| --- | --- | :---: | :---: |
| UC 2.10 | Manage group sessions | 8 | 5 |
| UC 2.11 | Book PT session | 13 | 5 |
| UC 2.12 | Cancel PT booking | 9 | 5 |
| UC 2.13 | Record PT session absence | 6 | 5 |
| UC 2.14 | View member PT booking history | 7 | 5 |
| UC 2.15 | View assigned PT sessions | 6 | 5 |
| UC 2.17 | Confirm PT session completion | 8 | 5 |
| UC 2.18 | Submit PT session feedback | 7 | 5 |
| UC 2.19 | View PT ratings | 6 | 5 |
| UC 2.28 | View PT commissions | 6 | 5 |
| UC 2.47 | Create or close PT booking request | 9 | 5 |
| UC 2.48 | Notify members of a freed PT slot | 7 | 5 |
| UC 2.49 | Upload PT training plan | 8 | 5 |

#### Tasks

- For each use case, pick at least 5 scenarios from the manual test cases: the main success flow, at least one alternative flow, at least one validation or error case, one boundary value, and one permission case where the use case has one.
- Write one spec file per use case with the shared commands of S5-06; title each scenario `ST-UC<number>-<nn>` with the source test case ID.
- Each scenario drives the screen and asserts the visible result (message, table row, status, total), not only that the page loads.
- Each scenario creates the data it needs or relies on the reset seed data, and does not depend on another spec having run first.
- Start with the demo flow (UC 2.11).
- Choose dates and time slots from the data at run time, so the specs do not expire.
- UC 2.48: check the freed-slot email through the server log or the database.
- UC 2.49: upload a sample PDF kept in the fixtures, and an oversized file for the error case.
- Fill the rows of your use cases in `docs/test/FITLife_Feature_Scenario_Mapping.xlsx` (scenario ID, spec file, result).
- Run on freshly reset data, export the report, and keep screenshots of failures.
- Record each application failure in `docs/test/FITLife_Test_Report_v1.0.xlsx` (sheet `Bug report`) and create a Jira defect. Do not weaken an assertion to make a test pass.
- Run your specs once with the coverage server of S5-14, check the statement coverage of your modules, add scenarios until it is at least 80%, and send the report, mapping rows, and coverage to the S5-33 owner (Trinh).

#### Acceptance Criteria

- All 13 use cases have at least 5 scenarios (at least 65 scenarios).
- The specs run again after a data reset without manual steps.
- Every feature of these use cases is mapped to a scenario, or the reason is noted.
- Each Failed result has a defect or an explanation.
- Statement coverage of your modules under the system tests is at least 80%.

#### Deliverables / Evidence

- Cypress specs, execution report, screenshots, updated mapping sheet.
- Git commit / pull request.

#### Dependencies

- S5-06, S5-10, S5-14, S4-06B.

#### Collaborators

- **Đạt** - Testing agent and coverage.

#### Reviewer

- **Đạt** - Developer

### S5-25: Automate Cypress Test Cases: Branches, Loyalty, Group Classes & Body Measurement (14 use cases)

| Field      | Value                                           |
| ---------- | ----------------------------------------------- |
| Epic       | EP-07: Shared UI & Quality Assurance (SCRUM-27) |
| Assignee   | Dat Pham                                        |
| Priority   | High                                            |
| Start date | 07/12/2026                                      |
| Due date   | 18/12/2026                                      |
| Estimate   | 28 h                                            |

#### Description

Write and run Cypress specs for 14 use cases in `docs/test/cypress/cypress/e2e/branch-loyalty-class-body`, based on the manual test cases of S4-06D (`docs/test/FITLife_S4-06D_Test_Cases.xlsx`). At least 70 scenarios in total.

| Use case | Name | Manual test cases | Min. scenarios |
| --- | --- | :---: | :---: |
| UC 2.6 | View gym branches, facilities and services | 7 | 5 |
| UC 2.22 | View live crowd density & attendance history | 8 | 5 |
| UC 2.23 | Manage branches & facility amenities | 11 | 5 |
| UC 2.40 | Manage member tiers | 11 | 5 |
| UC 2.41 | Close loyalty year | 8 | 5 |
| UC 2.42 | Register for a group session | 11 | 5 |
| UC 2.43 | Cancel group session registration | 7 | 5 |
| UC 2.44 | Confirm group session completion | 9 | 5 |
| UC 2.45 | View group class timetable & teaching sessions | 10 | 5 |
| UC 2.46 | Manage group class categories & classes | 8 | 5 |
| UC 2.50 | Record body measurement | 9 | 5 |
| UC 2.51 | View body measurement history | 7 | 5 |
| UC 2.52 | Manage exercise library | 8 | 5 |
| UC 2.53 | Browse exercise library | 8 | 5 |

#### Tasks

- For each use case, pick at least 5 scenarios from the manual test cases: the main success flow, at least one alternative flow, at least one validation or error case, one boundary value, and one permission case where the use case has one.
- Write one spec file per use case with the shared commands of S5-06; title each scenario `ST-UC<number>-<nn>` with the source test case ID.
- Each scenario drives the screen and asserts the visible result (message, table row, status, total), not only that the page loads.
- Each scenario creates the data it needs or relies on the reset seed data, and does not depend on another spec having run first.
- Start with the screens used in the demo.
- UC 2.41: the loyalty job also runs at API start-up; check the tier and points on screen or in the database.
- Create and remove test records (branches, tiers, classes) inside the spec so runs stay repeatable.
- These modules were built by Gia Hưng: read the Use-Case Specification and the S4-06D / S4-11D results first.
- Fill the rows of your use cases in `docs/test/FITLife_Feature_Scenario_Mapping.xlsx` (scenario ID, spec file, result).
- Run on freshly reset data, export the report, and keep screenshots of failures.
- Record each application failure in `docs/test/FITLife_Test_Report_v1.0.xlsx` (sheet `Bug report`) and create a Jira defect. Do not weaken an assertion to make a test pass.
- Run your specs once with the coverage server of S5-14, check the statement coverage of your modules, add scenarios until it is at least 80%, and send the report, mapping rows, and coverage to the S5-33 owner (Trinh).

#### Acceptance Criteria

- All 14 use cases have at least 5 scenarios (at least 70 scenarios).
- The specs run again after a data reset without manual steps.
- Every feature of these use cases is mapped to a scenario, or the reason is noted.
- Each Failed result has a defect or an explanation.
- Statement coverage of your modules under the system tests is at least 80%.

#### Deliverables / Evidence

- Cypress specs, execution report, screenshots, updated mapping sheet.
- Git commit / pull request.

#### Dependencies

- S5-06, S5-10, S5-14, S4-06D.

#### Collaborators

- **Trinh** - QA and Cypress setup.

#### Reviewer

- **Hiền** - BA

### S5-26: Automate Cypress Test Cases: Packages, POS, Revenue & AI Assistant (13 use cases)

| Field      | Value                                           |
| ---------- | ----------------------------------------------- |
| Epic       | EP-07: Shared UI & Quality Assurance (SCRUM-27) |
| Assignee   | Dat Pham                                        |
| Priority   | High                                            |
| Start date | 07/12/2026                                      |
| Due date   | 18/12/2026                                      |
| Estimate   | 26 h                                            |

#### Description

Write and run Cypress specs for 13 use cases in `docs/test/cypress/cypress/e2e/package-pos-report-ai`, based on the manual test cases of S4-06C (`docs/test/FITLife_S4-06C_Test_Cases.xlsx`). At least 65 scenarios in total.

| Use case | Name | Manual test cases | Min. scenarios |
| --- | --- | :---: | :---: |
| UC 2.7 | Browse membership packages & available products | 8 | 5 |
| UC 2.8 | View membership, PT quota, loyalty points, tier | 11 | 5 |
| UC 2.9 | Manage membership packages | 7 | 5 |
| UC 2.30 | Manage retail products & inventory | 15 | 5 |
| UC 2.31 | Process counter checkout & issue invoice | 16 | 5 |
| UC 2.32 | View invoices & daily branch revenue | 7 | 5 |
| UC 2.33 | View revenue & financial dashboard | 9 | 5 |
| UC 2.34 | View membership growth & retention | 10 | 5 |
| UC 2.35 | View peak-hour & utilisation reports | 7 | 5 |
| UC 2.36 | View PT rating analytics | 6 | 5 |
| UC 2.38 | Ask AI FAQ assistant | 21 | 5 |
| UC 2.39 | Get personalized member info | 13 | 5 |
| UC 2.54 | Confirm spa visit | 7 | 5 |

#### Tasks

- For each use case, pick at least 5 scenarios from the manual test cases: the main success flow, at least one alternative flow, at least one validation or error case, one boundary value, and one permission case where the use case has one.
- Write one spec file per use case with the shared commands of S5-06; title each scenario `ST-UC<number>-<nn>` with the source test case ID.
- Each scenario drives the screen and asserts the visible result (message, table row, status, total), not only that the page loads.
- Each scenario creates the data it needs or relies on the reset seed data, and does not depend on another spec having run first.
- Start with the demo flow (UC 2.31, including insufficient stock).
- Reports (UC 2.33-2.36): assert values against the seed data and test the branch and date filters.
- UC 2.38 and 2.39 (after S5-09): assert the mode, refusal, and sources, not the exact answer text.
- Fill the rows of your use cases in `docs/test/FITLife_Feature_Scenario_Mapping.xlsx` (scenario ID, spec file, result).
- Run on freshly reset data, export the report, and keep screenshots of failures.
- Record each application failure in `docs/test/FITLife_Test_Report_v1.0.xlsx` (sheet `Bug report`) and create a Jira defect. Do not weaken an assertion to make a test pass.
- Run your specs once with the coverage server of S5-14, check the statement coverage of your modules, add scenarios until it is at least 80%, and send the report, mapping rows, and coverage to the S5-33 owner (Trinh).

#### Acceptance Criteria

- All 13 use cases have at least 5 scenarios (at least 65 scenarios).
- The specs run again after a data reset without manual steps.
- Every feature of these use cases is mapped to a scenario, or the reason is noted.
- Each Failed result has a defect or an explanation.
- Statement coverage of your modules under the system tests is at least 80%.

#### Deliverables / Evidence

- Cypress specs, execution report, screenshots, updated mapping sheet.
- Git commit / pull request.

#### Dependencies

- S5-06, S5-10, S5-14, S4-06C.

#### Collaborators

- **Trinh** - QA and Cypress setup.

#### Reviewer

- **Hiền** - BA

### S5-27: Write the Demo Script & Record a Backup Video

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Hiền Trần Lê Thu                                     |
| Priority   | High                                                 |
| Start date | 16/12/2026                                           |
| Due date   | 18/12/2026                                           |
| Estimate   | 4 h                                                  |

#### Description

Prepare the English demo of the key scenario: counter sale of a PT package, PT booking, AI question about remaining sessions, revenue dashboard.

#### Tasks

- Write the script as a table: step, speaker, account, screen, input, expected result, seconds.
- Prepare the browser windows or profiles so switching roles needs no typing of long data.
- Define what to do when a step fails (retry, skip, or play the video).
- Rehearse twice with a database reset before each run.
- Record a backup video of the full scenario with readable resolution and narration or captions.
- Store the video and the script where the whole team can open them offline.

#### Acceptance Criteria

- The demo fits the planned time and runs twice in a row without errors.
- The backup video shows the same scenario and plays without a network.

#### Deliverables / Evidence

- Demo script, backup video.

#### Dependencies

- S5-10, S5-11, S5-13.

#### Collaborators

- All members.

#### Reviewer

- **Trinh** - PM

### S5-28: Presentation Part: Problem Statement, Product Position, Users/Market, Use-Case Model & NFR

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Hiền Trần Lê Thu                                     |
| Priority   | High                                                 |
| Start date | 17/12/2026                                           |
| Due date   | 20/12/2026                                           |
| Estimate   | 4 h                                                  |

#### Description

Prepare 6 slides and a 4-minute English talk about Problem Statement, Product Position, Users/Market, Use-Case Model & NFR.

#### Tasks

- Problem statement and product position statement taken from the Vision Document.
- Target users and market: the six roles and the gym chain context.
- Use-case model: a readable overview of the 54 use cases grouped by actor.
- Non-functional requirements with how each is met (security, performance, usability, language).
- Write speaker notes and the transition to the next speaker.
- Rehearse alone with a timer and prepare likely questions.

#### Acceptance Criteria

- The part fits in 4 minutes.
- Content matches the latest Vision Document and Use-Case Specification.

#### Deliverables / Evidence

- 6 slides and speaker notes.

#### Dependencies

- S5-22, Vision Document, Use-Case Specification.

#### Collaborators

- **Trinh** - Slide consistency.

#### Reviewer

- **Trinh** - PM

### S5-29: Presentation Part: Team Structure, Architecture & Technologies

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Trinh Nguyễn Thị Ngọc                                |
| Priority   | High                                                 |
| Start date | 17/12/2026                                           |
| Due date   | 20/12/2026                                           |
| Estimate   | 4 h                                                  |

#### Description

Prepare 5 slides and a 4-minute English talk about Team Structure, Architecture & Technologies.

#### Tasks

- Team structure, roles, module ownership, and the Scrum/RUP process with the five sprints.
- Project tracking evidence: Jira board and GitHub pull requests.
- Architecture diagram: web client, Express API layers, SQL Server, mail server, LLM service.
- Technologies and the main reasons for choosing them; one key design decision (for example the one-transaction booking).
- Write speaker notes, the lead-in to the demo, and the transition to the next speaker.
- Rehearse alone with a timer and prepare likely questions.

#### Acceptance Criteria

- The part fits in 4 minutes.
- Content matches the latest SDP and SAD.

#### Deliverables / Evidence

- 5 slides and speaker notes.

#### Dependencies

- S5-22, SDP, SAD.

#### Collaborators

- **Trinh** - Slide consistency.

#### Reviewer

- **Hiền** - BA

### S5-30: Presentation Part: AI Features, AI Demo & Conclusion

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Dat Pham                                             |
| Priority   | High                                                 |
| Start date | 17/12/2026                                           |
| Due date   | 20/12/2026                                           |
| Estimate   | 4 h                                                  |

#### Description

Prepare 4 slides and a 3-minute English talk about the AI features, the AI demo, and the conclusion.

#### Tasks

- The AI features (UC 2.38, 2.39) and why this model was chosen.
- How it works: tools, function calling, guardrails, and fallback.
- Prepare the AI demo questions: a personal data question, an FAQ, and a refused request.
- Conclusion: what was delivered, limitations, and next steps.
- Write speaker notes and rehearse alone with a timer.

#### Acceptance Criteria

- The part fits in 3 minutes.
- The content matches the application.

#### Deliverables / Evidence

- 4 slides and speaker notes.

#### Dependencies

- S5-22, S5-09.

#### Collaborators

- **Trinh** - Slide consistency.

#### Reviewer

- **Trinh** - PM

### S5-31: Prepare the Q&A Question Bank

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Hiền Trần Lê Thu                                     |
| Priority   | Medium                                               |
| Start date | 17/12/2026                                           |
| Due date   | 20/12/2026                                           |
| Estimate   | 4 h                                                  |

#### Description

Prepare likely questions and answers for the Q&A of up to 10 minutes and the individual oral exam (40 of 100 presentation points).

#### Tasks

- Each member writes at least 8 questions with short English answers about their module.
- Add questions about requirements, architecture, database, security and privacy, source code, test results, project management, and the AI features.
- Include hard questions: known limitations, concurrency, why this model, data sent to the AI provider, what to improve.
- Assign a main and a backup speaker to each topic; every member must still be able to answer about the other parts.
- Collect everything in one document and share it before the rehearsal.

#### Acceptance Criteria

- Every module and presentation topic has prepared answers.
- Every question has an assigned speaker.

#### Deliverables / Evidence

- Q&A document.

#### Dependencies

- S5-01 to S5-04, S5-18 to S5-21, S5-23 to S5-26 (test results), the source code.

#### Collaborators

- **Trinh**, **Đạt** - Questions of their modules, about 1 hour each (included in the estimate).

#### Reviewer

- **Trinh** - PM

### S5-32: Prepare the Week 11 Weekly Report

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Hiền Trần Lê Thu                                     |
| Priority   | Medium                                               |
| Start date | 19/12/2026                                           |
| Due date   | 20/12/2026                                           |
| Estimate   | 2 h                                                  |

#### Description

Prepare the Week 11 Weekly Report (14/12 - 20/12); PA5 part (e) requires reports up to the presentation.

#### Tasks

- Collect updates and evidence (Jira, Git commits, pull requests) from all members.
- List fine-grained tasks with responsibility, due date, and % complete.
- Record issues and impacts with follow-up and owner.
- Next goals: the tasks of Week 12.
- Save it in `docs/management/weekly_reports`.

#### Acceptance Criteria

- All members' contributions are documented.
- Task names, dates, and status match Jira.

#### Deliverables / Evidence

- Week 11 Weekly Report.
- Git commit / pull request.

#### Dependencies

- Jira board and Git history.

#### Collaborators

- FITLife Team

#### Reviewer

- **Trinh** - PM

### S5-33: Write the Automated Testing Report (Unit, System & Coverage)

| Field      | Value                                           |
| ---------- | ----------------------------------------------- |
| Epic       | EP-07: Shared UI & Quality Assurance (SCRUM-27) |
| Assignee   | Trinh Nguyễn Thị Ngọc                           |
| Priority   | High                                            |
| Start date | 19/12/2026                                      |
| Due date   | 20/12/2026                                      |
| Estimate   | 8 h                                             |

#### Description

Write the single report required by PA5 part (c.4) as a **new file**, `docs/test/FITLife_Automated_Testing_Report_v1.0.docx`. It is separate from the manual test case and test report workbooks of part (b). Module owners send their results; this task merges and checks them.

#### Tasks

- **1. Introduction:** scope, tools and versions, test environment, and the commands to reset data and run each suite.
- **2. Testing agents:** for each agent, how it generates, runs, and reports tests, and the components it covers.
- **3. Unit test cases:** table with component, test case name, test script (file), and result (Passed/Failed).
- **4. System test cases:** table with use case, scenario ID, test case name, spec file, and result. Long tables go to an appendix.
- **5. Functional coverage:** feature list, feature-to-scenario mapping from `FITLife_Feature_Scenario_Mapping.xlsx`, and functional coverage = features tested by system tests / all features x 100%.
- **6. Unit test coverage:** statement/line, function, and branch, per module and in total, with screenshots or exported reports.
- **7. System test coverage:** the same three metrics, collected while Cypress runs, reported separately from section 6.
- **8. Defects and conclusion:** defects found by automated tests (IDs in the Bug report sheet), known gaps, and the result against each 80% target.
- Run all suites once more on the final code and use the numbers of that run.

#### Acceptance Criteria

- Every use case has at least 5 system scenarios.
- Functional coverage is at least 80%.
- Statement/line coverage is at least 80% for unit tests and at least 80% for system tests.
- Every test case has a name, a script, and a result.
- The numbers match the exported reports.

#### Deliverables / Evidence

- Automated Testing Report (.docx), exported coverage reports.
- Git commit / pull request.

#### Dependencies

- S5-14, S5-18 to S5-21, S5-23 to S5-26.

#### Collaborators

- All members - Their results.

#### Reviewer

- **Hiền** - BA

### S5-34: Presentation Part: Software Testing, Checkout & Check-in Demo

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Gia Hưng                                             |
| Priority   | High                                                 |
| Start date | 26/12/2026                                           |
| Due date   | 26/12/2026                                           |
| Estimate   | 4 h                                                  |

#### Description

Prepare 5 slides and a 4-minute English talk about Software Testing and the checkout and check-in demo.

#### Tasks

- Test environments and test plan: levels, tools, who tests what.
- Test results: use cases tested, test cases, passed, failed, defects found.
- Automated testing: unit testing agents, system tests, functional and code coverage, one script example.
- Prepare the checkout and check-in part of the demo with its accounts and data.
- Write speaker notes and the transition to the next speaker.
- Rehearse alone with a timer and prepare likely questions.

#### Acceptance Criteria

- The part fits in 4 minutes.
- Numbers match the Test Report and the Automated Testing Report.

#### Deliverables / Evidence

- 5 slides and speaker notes.

#### Dependencies

- S5-22, S5-33 (update the numbers when S5-36 is done).

#### Collaborators

- **Trinh** - Slide consistency.

#### Reviewer

- **Trinh** - PM

### S5-35: Merge the Slides

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Trinh Nguyễn Thị Ngọc                                |
| Priority   | High                                                 |
| Start date | 26/12/2026                                           |
| Due date   | 26/12/2026                                           |
| Estimate   | 2 h                                                  |

#### Description

Merge every member's part into one deck of 15-20 slides, ready for the rehearsal.

#### Tasks

- Merge the parts in the order of the outline.
- Make transitions and style consistent, and check English spelling.
- Keep diagrams and text readable when screen-shared.
- Check the total time (15 minutes) and the 2 minutes minimum for each speaker.
- Export the PDF.

#### Acceptance Criteria

- The deck has 15-20 slides and covers every required item.
- One consistent style; no unreadable text or diagram.

#### Deliverables / Evidence

- Slide deck (source and PDF).

#### Dependencies

- S5-22, S5-28 to S5-30, S5-34.

#### Collaborators

- All members.

#### Reviewer

- **Hưng** - UI/UX Lead

### S5-36: Update the Test Plan & Consolidate the Test Report

| Field      | Value                                           |
| ---------- | ----------------------------------------------- |
| Epic       | EP-07: Shared UI & Quality Assurance (SCRUM-27) |
| Assignee   | Trinh Nguyễn Thị Ngọc                           |
| Priority   | Medium                                          |
| Start date | 25/12/2026                                      |
| Due date   | 27/12/2026                                      |
| Estimate   | 5 h                                             |

#### Description

Merge the test results of the fix-defect tasks (S5-01 to S5-04), the unit tests (S5-18 to S5-21), and the system tests (S5-23 to S5-26) into the testing documents of PA5 part (b), and update the Test Plan.

#### Tasks

- Test Plan: update `docs/test/FITLife_Test_Plan_v1.1.docx` with the official Test Plan template (`docs/templates/rup_tstpln.dot`): unit testing agents, automated system tests, coverage targets, environments, schedule, and responsibilities.
- Test cases: merge the executed S4-06A to S4-06D sheets into the test case document (`docs/test/FITLife_Test_Cases_v1.0.xlsx`, `docs/templates/test-cases template-v1.1.xlsx`) so every case has Actual Result, Status, Tester, and Date Tested.
- Test report (`docs/test/FITLife_Test_Report_v1.0.xlsx`, `docs/templates/test-report template-v1.1.xlsx`): list all defects found with severity and status, and link each Failed case to its defect.
- Test summary sheet: use cases tested, test cases, passed, failed, defects found.
- Check the numbers against the sheets of the four owners and ask them to fix gaps.
- Update the revision histories.

#### Acceptance Criteria

- Every implemented use case has at least 3 executed test cases.
- No written test case is left without a result.
- Every Failed test case is linked to a defect; the summary matches the sheets.

#### Deliverables / Evidence

- Revised testing documents.
- Git commit / pull request.

#### Dependencies

- S5-01 to S5-04, S5-18 to S5-21, S5-23 to S5-26.

#### Collaborators

- All members - Results of their modules.

#### Reviewer

- **Hưng** - QA

### S5-37: Prepare the Week 12 Weekly Report

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Hiền Trần Lê Thu                                     |
| Priority   | Medium                                               |
| Start date | 26/12/2026                                           |
| Due date   | 27/12/2026                                           |
| Estimate   | 2 h                                                  |

#### Description

Prepare the Week 12 Weekly Report (21/12 - 27/12); PA5 part (e) requires reports up to the presentation.

#### Tasks

- Collect updates and evidence (Jira, Git commits, pull requests) from all members.
- List fine-grained tasks with responsibility, due date, and % complete.
- Record issues and impacts with follow-up and owner.
- Next goals: presentation and submission.
- Save it in `docs/management/weekly_reports`.

#### Acceptance Criteria

- All members' contributions are documented.
- Task names, dates, and status match Jira.

#### Deliverables / Evidence

- Week 12 Weekly Report.
- Git commit / pull request.

#### Dependencies

- Jira board and Git history.

#### Collaborators

- FITLife Team

#### Reviewer

- **Trinh** - PM

### S5-38: Publish Release sprint-6

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Trinh Nguyễn Thị Ngọc                                |
| Priority   | Highest                                              |
| Start date | 27/12/2026                                           |
| Due date   | 27/12/2026                                           |
| Estimate   | 2 h                                                  |

#### Description

Publish the final release of the project just before the submission package is made.

#### Tasks

- Run `npm test`, `npm run check`, and the demo scenario end to end.
- Tag `sprint-6` on the final commit of `dev`/`main`.
- Publish the release notes: features, known limitations, and links to the documents and test reports.
- Check that the README matches the release (requirements, install and run steps, environment variables, test accounts).

#### Acceptance Criteria

- GitHub Release `sprint-6` exists and the repository opens for the teaching staff.
- The submission package is built from this release.

#### Deliverables / Evidence

- GitHub Release `sprint-6`, release notes.

#### Dependencies

- S5-13, all fix and test tasks.

#### Collaborators

- **Đạt** - AI configuration.

#### Reviewer

- **Hiền** - BA

### S5-39: Prepare the Week 13 Weekly Report

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Hiền Trần Lê Thu                                     |
| Priority   | Medium                                               |
| Start date | 27/12/2026                                           |
| Due date   | 27/12/2026                                           |
| Estimate   | 2 h                                                  |

#### Description

Prepare the Week 13 Weekly Report (28/12 - 29/12, the presentation week) in advance, so it is in the package before the submission deadline of 27/12, 23:00; PA5 part (e) requires reports up to the presentation.

#### Tasks

- Collect updates and evidence (Jira, Git commits, pull requests) from all members.
- List fine-grained tasks with responsibility, due date, and % complete.
- Record issues and impacts with follow-up and owner.
- Plan of the presentation week: the presentation on 29/12 and the work still open after the submission.
- Save it in `docs/management/weekly_reports`.

#### Acceptance Criteria

- All members' contributions are documented.
- Task names, dates, and status match Jira.

#### Deliverables / Evidence

- Week 13 Weekly Report.
- Git commit / pull request.

#### Dependencies

- Jira board and Git history.

#### Collaborators

- FITLife Team

#### Reviewer

- **Trinh** - PM

### S5-40: Package & Submit PA5

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Trinh Nguyễn Thị Ngọc                                |
| Priority   | Highest                                              |
| Start date | 27/12/2026                                           |
| Due date   | 27/12/2026                                           |
| Estimate   | 4 h                                                  |

#### Description

Prepare and submit the final package with all documents and source code. The lecturer set the submission deadline to 27/12/2026, 23:00.

#### Tasks

- Checklist: working source code, test cases and test report, unit and system test scripts, testing agents, automated testing report, weekly reports, slides, documents.
- Collect the latest version of every document, the slides, the weekly reports, test deliverables, testing agents, coverage reports, and the source code.
- Remove `node_modules`, `.env`, API keys, private uploads, and temporary files; search the package for secrets.
- Create the folder `PA5-Group[Group ID]` (our Group ID is 7) and zip it as `PA5-Group[Group ID].zip`, with the latest versions only.
- One README for the source code: features, installation, how to run, the single command for the unit tests, and the commands for the system (Cypress) tests and both coverage reports.
- If the zip is larger than 10 MB, upload it to Google Drive, open access to the instructors, and submit a text file with the link.
- Extract the zip on a clean folder, install, and run the application from it.
- Submit before the deadline and record the confirmation.

#### Acceptance Criteria

- The package is complete, contains no secret, and runs from the README.
- It is submitted before 27/12/2026, 23:00.

#### Deliverables / Evidence

- Final zip file, checklist, submission confirmation.

#### Dependencies

- All PA5 tasks.

#### Collaborators

- FITLife Team

#### Reviewer

- **Hiền** - BA

### S5-41: Prepare for the Oral Exam: Cross-Module Walkthroughs

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Trinh Nguyễn Thị Ngọc                                |
| Priority   | High                                                 |
| Start date | 28/12/2026                                           |
| Due date   | 28/12/2026                                           |
| Estimate   | 8 h                                                  |

#### Description

Make sure every member understands the whole project, because each one is examined individually.

#### Tasks

- Hold sessions where each owner walks through their requirements, design, code, and test results (30 minutes each).
- Each member runs the application and the tests on their own machine.
- Ask each other questions about parts they did not build and add them to the question bank.

#### Acceptance Criteria

- Each member can explain the architecture, the database, one flow of every module, and the test results.

#### Deliverables / Evidence

- Session notes.

#### Dependencies

- S5-33, S5-36, S5-31.

#### Collaborators

- All members - 2 hours each (included in the estimate).

#### Reviewer

- **Hiền** - BA

### S5-42: Rehearse the Presentation

| Field      | Value                                                |
| ---------- | ---------------------------------------------------- |
| Epic       | EP-08: Project Management & Documentation (SCRUM-28) |
| Assignee   | Trinh Nguyễn Thị Ngọc                                |
| Priority   | High                                                 |
| Start date | 28/12/2026                                           |
| Due date   | 28/12/2026                                           |
| Estimate   | 12 h                                                 |

#### Description

Run at least two full timed rehearsals including the demo and Q&A.

#### Tasks

- Rehearse online with screen sharing, as on the presentation day.
- Run the full 15-minute presentation with a timer and note the time of each speaker.
- Run a 10-minute mock Q&A with the question bank, including questions about other members' parts.
- Note problems (content, English, transitions, demo) and assign fixes with a deadline.
- Run it again after the fixes.
- Confirm the order of speakers, who shares the screen, and the backup plan.

#### Acceptance Criteria

- The presentation is at most 15 minutes and everyone speaks at least 2 minutes.
- All problems from the first run are fixed or accepted.

#### Deliverables / Evidence

- Rehearsal notes, final slide deck.

#### Dependencies

- S5-22, S5-27 to S5-31, S5-34, S5-35.

#### Collaborators

- All members - 3 hours each (included in the estimate).

#### Reviewer

- **Hiền** - BA
