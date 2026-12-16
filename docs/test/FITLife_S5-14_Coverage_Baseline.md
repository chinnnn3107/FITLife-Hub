# FITLife – Coverage baseline (S5-14)

Measured on 15/12/2026 with `c8`, on the branch of S5-14 (based on commit `c9d4c1d` of `dev`). Each owner starts from the row of their modules. The components of each module are listed in [`src/server/tests/README.md`](../../src/server/tests/README.md), section 4. V8 counts statements as lines, so both have one number.

## 1. Unit tests

`npm run test:coverage` in `src/server`: 423 test cases, 423 passed. No database, email server or API key.

| Owner | Module | Files | Statements / lines | Functions | Branches |
| --- | --- | ---: | ---: | ---: | ---: |
| S5-18 | identity | 8 | 51.2% | 15.2% | 97.7% |
| S5-18 | staff | 4 | 72.7% | 46.6% | 92.9% |
| S5-18 | workSchedule | 4 | 64.1% | 33.3% | 87.0% |
| S5-18 | timeSlot | 4 | 77.6% | 59.1% | 97.6% |
| S5-18 | member | 5 | 73.4% | 60.0% | 98.1% |
| S5-18 | checkIn | 6 | 71.3% | 50.0% | 87.3% |
| S5-19 | booking | 7 | 43.0% | 12.6% | 68.1% |
| S5-20 | branch | 4 | 64.5% | 36.8% | 91.4% |
| S5-20 | loyalty | 5 | 80.5% | 50.0% | 92.7% |
| S5-20 | groupClass | 4 | 36.2% | 6.7% | 61.5% |
| S5-20 | bodyMeasurement | 4 | 73.8% | 55.6% | 95.5% |
| S5-20 | exercise | 4 | 63.9% | 38.1% | 100.0% |
| S5-21 | catalogue | 4 | 71.5% | 68.8% | 83.3% |
| S5-21 | membership | 4 | 58.4% | 43.8% | 89.3% |
| S5-21 | catalog | 4 | 38.8% | 14.3% | 93.3% |
| S5-21 | inventory | 3 | 65.1% | 45.5% | 92.9% |
| S5-21 | sales | 9 | 78.2% | 70.7% | 94.1% |
| S5-21 | reporting | 4 | 47.0% | 42.9% | 90.7% |
| S5-21 | assistant | 5 | 89.3% | 85.7% | 88.1% |
| S5-14 | shared | 9 | 100.0% | 100.0% | 98.1% |
| S5-14 | middleware | 8 | 100.0% | 100.0% | 99.5% |
| S5-14 | config | 1 | 100.0% | - | 100.0% |
| S5-14 | app | 10 | 88.5% | 75.0% | 93.8% |
|  | Total | 120 | 65.3% | 44.7% | 92.1% |

- Before S5-14 (380 cases): `shared` 92.8 / 87.5 / 80.8%, `middleware` 91.8 / 81.0 / 83.8%, `config` 93.1 / – / 62.5%, `app` 60.6 / 13.3 / 82.4%, total 63.8 / 42.0 / 88.6%.
- **Read the branch numbers with care.** V8 only knows the branches of functions that ran, so a module with few tested functions can show a high branch number. Look at the functions first.
- `pt-booking.api.test.js`, `group-class.api.test.js` and `tests/integration/` use SQL Server and are not counted. This is why `booking` and `groupClass` are low.

## 2. System tests

`npm run cy:coverage` in `docs/test/cypress`: the only spec that exists today (`uc22-login.cy.js`, 5 passed). Loading a file already counts its top-level lines, so the functions are the useful number here.

| Owner | Module | Files | Statements / lines | Functions | Branches |
| --- | --- | ---: | ---: | ---: | ---: |
| S5-18 | identity | 8 | 52.1% | 39.4% | 78.7% |
| S5-18 | staff | 4 | 38.8% | 0.0% | 100.0% |
| S5-18 | workSchedule | 4 | 39.2% | 0.0% | 100.0% |
| S5-18 | timeSlot | 4 | 51.2% | 0.0% | 100.0% |
| S5-18 | member | 5 | 42.9% | 0.0% | 100.0% |
| S5-18 | checkIn | 6 | 53.6% | 29.4% | 60.7% |
| S5-19 | booking | 7 | 42.9% | 12.6% | 70.6% |
| S5-20 | branch | 4 | 49.6% | 15.8% | 84.2% |
| S5-20 | loyalty | 5 | 48.9% | 20.6% | 62.5% |
| S5-20 | groupClass | 4 | 36.6% | 6.8% | 72.2% |
| S5-20 | bodyMeasurement | 4 | 45.6% | 0.0% | 100.0% |
| S5-20 | exercise | 4 | 41.1% | 0.0% | 100.0% |
| S5-21 | catalogue | 4 | 41.2% | 0.0% | 100.0% |
| S5-21 | membership | 4 | 65.7% | 25.0% | 53.3% |
| S5-21 | catalog | 4 | 33.9% | 0.0% | 80.0% |
| S5-21 | inventory | 3 | 27.8% | 0.0% | 100.0% |
| S5-21 | sales | 9 | 39.9% | 17.5% | 79.2% |
| S5-21 | reporting | 4 | 35.5% | 14.3% | 47.4% |
| S5-21 | assistant | 5 | 42.9% | 0.0% | 100.0% |
| S5-14 | shared | 9 | 66.7% | 50.0% | 77.5% |
| S5-14 | middleware | 8 | 66.3% | 52.4% | 53.0% |
| S5-14 | config | 1 | 93.1% | - | 42.9% |
| S5-14 | app | 10 | 86.0% | 70.6% | 79.5% |
|  | Total | 120 | 46.1% | 14.2% | 71.0% |

## 3. Scope decisions and open points

| Point | Decision or status on 16/12/2026 |
| --- | --- |
| Python and `coverage.py` | Not applicable. The Python demo assistant was replaced by the Express module `assistant`, and the repository has no Python code any more. The acceptance criterion of S5-14 in Jira still has to be changed to "`c8` for the Node.js server". |
| Coverage of the browser code (`src/client/js`) | Not measured: both tables cover `src/server/src` only. The client has no build step and no unit test runner; its screens are checked by the Cypress specs. **Open question for the lecturer:** does the browser code count towards the required coverage? Answer: _not received yet_. |
| Testing agent with a real AI model | Not run yet. It was checked with a stand-in command that returns a test file. |

## 4. Hand-off to the module owners

Start with the modules whose function coverage in table 1 is the lowest. Write the date here when the owner has received the numbers.

| Owner | Start with (unit functions) | Command | Sent on |
| --- | --- | --- | --- |
| S5-18 | `identity` 15.2%, `workSchedule` 33.3%, `staff` 46.6% | `npm run test:agent -- identity` | |
| S5-19 | `booking` 12.6% | `npm run test:agent -- booking` | |
| S5-20 | `groupClass` 6.7%, `branch` 36.8%, `exercise` 38.1% | `npm run test:agent -- groupClass` | |
| S5-21 | `catalog` 14.3%, `reporting` 42.9%, `membership` 43.8% | `npm run test:agent -- catalog` | |
