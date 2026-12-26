# S5-24 Defects (SCRUM-129)

Defects found by the Cypress system tests of PT booking, group sessions and training plan. They are **not yet in** `docs/test/FITLife_Test_Report_v1.0.xlsx`. The IDs below are temporary: B043 to B047 are already used by S5-19, S5-25 and S5-26, and B048 is proposed by S5-23, so give the final IDs when the bug report is consolidated.

| ID | Title | Function | Severity | Reported by | Date | Status | Jira |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S5-24-01 | Training plan download answers 500 when the project path has a folder starting with a dot | UC 2.49 | Low | Nguyen Thi Ngoc Trinh | 20/12/2026 | Fix ready, not merged | Not created |
| S5-24-02 | Group classes screen lists only the first 100 sessions, so later sessions cannot be managed | UC 2.10 | Medium | Nguyen Thi Ngoc Trinh | 20/12/2026 | Open | Not created |
| S5-24-03 | Book PT can book another day than the one shown when an old answer arrives late | UC 2.11 | High | Nguyen Thi Ngoc Trinh | 26/12/2026 | Fix ready, not merged | Not created |
| S5-24-04 | My PT sessions can list the sessions of the filter chosen before when an old answer arrives late | UC 2.15 | Medium | Nguyen Thi Ngoc Trinh | 26/12/2026 | Fix ready, not merged | Not created |

## Test runs (26/12 and 27/12/2026)

| Run | Passed | Report |
| --- | :---: | --- |
| Before the fixes | 87 of 88 (ST-UC2.49-01 failed) | `S5-24_cypress-report_before-fixes.html` |
| With the fixes of S5-24-01 and S5-24-03, before merging `dev` | 90 of 90 | Not kept |
| With the same fixes, after merging `dev` | 89 of 90 (ST-UC2.15-03 failed) | `S5-24_cypress-report_run-26-12.html` |
| With the fix of S5-24-04 too, 27/12 at 00:09 | 90 of 91 (ST-UC2.48-06 failed) | `S5-24_cypress-report.html` |

All runs used freshly reset data, except the last one, which ran on the data left by the run before it.

The failure of ST-UC2.48-06 in the last run is not a defect: the scenario needs a slot of today that has started, and at 00:23 the 06:00 slot had not started, so the email was correct. The scenario passed in the run of 26/12 and is now skipped before 06:00.

The results in the mapping sheet are those of the last run, and of the run of 26/12 for ST-UC2.48-06. Until the fix branch is merged, ST-UC2.11-10, ST-UC2.11-11 and ST-UC2.15-06 fail, ST-UC2.15-03 can fail, and ST-UC2.49-01 fails when the project path has a dot folder.

## S5-24-01: Training plan download

- **Found by:** ST-UC2.49-01 (TC-UC2.49-01).
- **Steps:** run the API from a path with a dot folder (for example `.work/FITLife-Hub`); a PT uploads a plan; the member calls `GET /purchased-packages/{id}/training-plan/file`.
- **Expected:** 200 with the PDF. **Actual:** 500.
- **Cause:** `res.sendFile(filePath)` in `booking.controller.js` refuses paths with a dot folder by default.
- **Fix:** `res.sendFile(filePath, { dotfiles: 'allow' })` on branch `fix/SCRUM-129-training-plan-download`, with the unit test `tests/unit/training-plan-download.test.js` (fails before the fix, passes after it).
- **Check:** ST-UC2.49-01 is the only failed scenario of the run on freshly reset data (26/12/2026, 87 of 88 passed). With the fix all 7 scenarios of UC 2.49 pass.
- **Evidence:** `S5-24-01_ST-UC2.49-01.png`.

## S5-24-02: Group classes list

- **Found by:** ST-UC2.10-06 (TC-UC2.10-06), run of 20/12/2026 on a database with many sessions.
- **Steps:** have more than 100 group sessions in a branch from 14 days ago on; create a session dated after the first 100; open Management > Group classes.
- **Expected:** the new session is listed with its actions. **Actual:** it is missing, so it cannot be reassigned, cancelled or completed from the screen.
- **Cause:** `group-classes.js` loads the sessions with `pageSize: 100` and has no paging or date filter.
- **Note:** the scenario passes on the freshly reset demo data, which has only a few sessions.
- **Evidence:** `S5-24-02_ST-UC2.10-06.png`.

## S5-24-03: Book PT books another day

- **Found by:** an extra check while testing UC 2.11; now covered by ST-UC2.11-10 and ST-UC2.11-11.
- **Steps:** open Book PT; choose 29/12, whose slots answer late (4 seconds in the check); choose 31/12 before that answer arrives; wait until both answers are back; choose a time slot and a PT; confirm.
- **Expected:** the session is booked on 31/12, the day shown in the summary. **Actual:** the session is booked on 29/12.
- **Cause:** `loadDay()` in `book-pt.js` keeps the answer that arrives last, also when it belongs to a day that is no longer selected.
- **Also:** choosing a branch while a day loads offered the slots of the day chosen before.
- **Fix:** `loadDay()` ignores the answer of an earlier request and clears the old slots while it loads, on branch `fix/SCRUM-129-training-plan-download`. Both scenarios fail before the fix and pass after it.
- **Evidence:** `S5-24-03_book-pt_stale-day.png` (the summary shows 31/12/2026; the database held 2026-12-29).

## S5-24-04: My PT sessions shows the old filter

- **Found by:** ST-UC2.15-03 (TC-UC2.15-04). It failed only now and then, so ST-UC2.15-06 now delays the old answer to show the defect every time.
- **Steps:** open My PT sessions as a PT with coming sessions; change the filter to a period without sessions while the first list is still loading.
- **Expected:** "No PT sessions in this period." **Actual:** the filter shows the new period (from 30/01/2028), but the list still holds the sessions of the first one (27/12/2026).
- **Cause:** `load()` in `src/client/js/pages/staff/sessions.js` shows the answer that arrives last, also when it belongs to an earlier filter. S5-24-03 has the same cause on another screen.
- **Fix:** `load()` ignores the answer of an earlier request, on branch `fix/SCRUM-129-training-plan-download`. ST-UC2.15-06 fails before the fix and passes after it.
- **Evidence:** `S5-24-04_ST-UC2.15-03.png`.
