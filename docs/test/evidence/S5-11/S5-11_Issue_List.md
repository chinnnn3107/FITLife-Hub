# S5-11 (SCRUM-124) – Demo screens in Vietnamese & English: issue list

- Date: 2026-12-12
- Build: local API `http://localhost:3000` (serves the client), demo seed `06-demo-seed.sql`
- Accounts: `lan.vo@gmail.com` (Receptionist), `vy.bui@gmail.com` (Member), `bao.tran@gmail.com` (Branch Manager)
- Widths: 390 px and desktop (1280 px); languages: `vi`, `en`
- Screens: login, counter sale, member home, PT booking, AI assistant, revenue dashboard, check-in

## Issues

| # | Screen | Lang | Width | Problem | Where | Severity | Owner | Status |
|---|---|---|---|---|---|---|---|---|
| 1 | PT booking | vi | all | Status of my booking requests shows "Pending" / "Closed" in English | `client/js/i18n/vi.js` `member.bookPt.pending`, `member.bookPt.closed` | Medium | S5-11 | Fixed |
| 2 | Check-in, counter sale (also profile) | vi, en | all | Tier shows the raw value "Gold" ("Hạng Gold") while member home shows "Vàng" | `pages/staff/checkin.js:317`, `pages/retail/checkout.js:128`, `pages/member/profile.js:39` (use `tierLabel()`) | Medium | S5-11 | Fixed |
| 3 | PT booking, counter sale | en | all | Plural: "1 days · 1 sessions" (Spa package card), "1 PTs available" | `i18n/retail.en.js` `days`, `sessions`; `i18n/en.js` `member.bookPt.freePts` (and other `{n}` texts) | Medium | S5-11 | Fixed |
| 4 | AI assistant (fallback answers) | vi, en | all | Answer shows raw codes and ISO dates: "Hạng: GOLD … PLATINUM", "Gym 12 tháng: VALID, 2027-11-01"; Vietnamese answer mixes English words | `server/src/modules/assistant/assistant.service.js` `MyMembershipTool` | Medium | S5-11 (asked in PR review) | Fixed (kept "1,500,000 VND": tests and the grounding check use it) |
| 5 | All tables with an action column (PT booking requests) | vi | all | Hidden header of the action column is the key name "actions", read by screen readers | `client/js/components/table.js:38` | Low (a11y) | S5-11 | Fixed |
| 6 | Public header (login) | vi, en | 390 px | Second menu link is hidden under the language toggle ("Branches & pa…", "Chi nhánh…"); it can be scrolled sideways | `.pill-nav` in the public header | Low | S5-11 | Fixed |
| 7 | Counter sale | en | all | POS note writes "100,000 ₫" while amounts show "7.220.000 ₫" | `i18n/retail.en.js` `posNote` | Low | S5-11 | Fixed |
| 8 | Counter sale | vi, en | 390 px | Amount cells (`dd`) are 18 px wide; long amounts are drawn past the row divider | retail CSS (summary `dl`) | Low (cosmetic) | Retail owner | Open |
| 9 | Counter sale | en | all | Tab title "Counter checkout · FITLife"; menu says "Counter sales", other staff pages end with "· FITLife Staff" | counter sale page title key | Low | S5-11 | Fixed |
| 10 | Login | vi | all | Text says "tài khoản nhân viên do Admin tạo" while the role list says "Quản trị viên" | `i18n/vi.js` login intro | Low | PM to decide | Open |
| 11 | Revenue dashboard | vi, en | all | Role badge repeats a word: "Quản lý chi nhánh · chi nhánh" / "Branch Manager · branch" | `i18n/vi.js` / `en.js` `roleManager` | Low | PM to decide (prototype text?) | Open |
| 12 | Outside the demo screens | vi | all | Untranslated: exercise levels "Beginner / Intermediate / Advanced", category "Stretching", payroll "Gross pay", staff KPI "Personal Trainer" | `i18n/people.vi.js` | Low | S5-11 | Fixed |
| 13 | Counter sale, invoice after payment | vi | all | Invoice shows "Hạng sau giao dịch: Gold" (found in PR review) | `pages/retail/ui.js` `invoiceView` | Medium | S5-11 | Fixed |
| 14 | Counter sale, invoice after payment | vi, en | all | Invoice time uses `toLocaleString()` without a language, e.g. "11:43:13 PM" in Vietnamese (found in PR review) | `pages/retail/ui.js` `invoiceView` | Low | S5-11 | Fixed |
| 15 | All portals (header), check-in, counter sale | vi, en | all | Avatar initials: `--color-primary` on `--color-primary-tint` is 4.40:1, below 4.5:1 (found in PR review) | `.profile__avatar`, `.checkin-avatar`, `.desk-profile__avatar` | Low (a11y) | S5-11 | Fixed |
| 16 | Operations report (outside the demo screens) | vi, en | 390 px | Page scrolls sideways: the grid column of `.report-subsection` grows to the table width (found in PR review) | `css/pages/retail.css` | Low | S5-11 | Fixed |

## Fixes (2026-12-12)

| # | Change | Re-test |
|---|---|---|
| 1 | `vi.js`: `pending` "Đang chờ", `closed` "Đã đóng" | PT booking (vi): request shows "Đang chờ" |
| 2 | `checkin.js`, `checkout.js`, `profile.js` use `tierLabel()` | Check-in (vi) "FL-00001 · Hạng Vàng"; counter sale (en) "· Gold"; profile (vi) "Vàng" |
| 3 | `t()` uses a `<key>One` text when `n` is 1 (only English has these keys); `checkout.js`, `packages.js` pass `{ n }` to `text()` | Counter sale (en): "1 day · 1 session", "30 days"; "1 PT available" / "2 PTs available" |
| 5 | `table.js`: unlabeled `actions` column reads `common.actions` ("Thao tác" / "Actions") | PT booking (vi): hidden header "Thao tác" |
| 6 | `layout.css`: below 30rem the public header menu moves to its own row | Login 390 px: menu 358 px wide, both links visible, no sideways scroll |
| 7 | `retail.en.js` `posNote`: "100.000 ₫" | Counter sale (en) |
| 9 | `retail/ui.js`: tab title uses the page heading | Tab "Counter sales (POS) · FITLife" |
| 12 | `people.vi.js`: "Cơ bản / Trung bình / Nâng cao", "Giãn cơ", "Tổng thu nhập", "Huấn luyện viên PT" | Dictionary only |

No `[i18n]` console warning on the re-tested pages.

## Fixes after PR review (2026-12-13)

| # | Change | Re-test |
|---|---|---|
| 4 | `assistant.service.js`: tier names (vi "Bạc / Vàng / Bạch kim", en "Silver / Gold / Platinum"), package state in the app's words ("Hợp lệ" / "Valid"), dates `dd/mm/yyyy`, tier list "điểm" in Vietnamese. Test TC-AI-01/02 updated | Fallback (vi): "Hạng: Vàng … lên Bạch kim", "Gym 12 tháng: Hợp lệ, 01/11/2027", "PT: 15/12/2026 17:00"; (en): "Tier: Gold … Valid, 01/11/2027". The answer check already reads both date formats |
| 13 | `invoiceView` uses `tierLabel()` | "Hạng sau giao dịch: Vàng" |
| 14 | `invoiceView` uses `formatDateTime()` | "Thời gian: 13/12/2026 23:43" |
| 15 | Avatar initials use `--color-primary-hover` (#155E75, like the chat avatar): 5.97:1 | Header avatar color `rgb(21, 94, 117)` |
| 16 | `.report-subsection`: `grid-template-columns: minmax(0, 1fr)` | Operations 390 px: page width 390, wide tables scroll inside `.table-wrap` |

`npm run check` passed (246 files). `npm test`: 400 pass, 1 fail (`chat-widget` DOM harness, "Expired token … redirects to login", already failing on `dev`), 4 skipped.

## Checked, no change needed

- New visitor (no saved choice, browser set to `en-GB`) gets Vietnamese; the VI/EN toggle switches and remembers the choice.
- `vi` and `en` dictionaries have the same 1902 keys before the fixes (after: the same keys plus `common.actions`, and English also has 7 singular `…One` keys); no `[i18n] missing` warning on the 7 screens.
- Server error messages follow the language: wrong login, unknown member code at check-in, booking day limit, assistant refusal.
- Package, product, branch and person names stay in Vietnamese in English mode: they are data from the database, not UI text.
- Money and numbers use the `vi-VN` format in both languages on purpose (VND).
- Password reset email follows the user's language. The freed PT slot and cancelled group session emails are written in both languages (Vietnamese first), by design: the background job does not know the member's language.
- Text contrast (WCAG AA): every measured text is at least 4.5:1 (lowest 4.83:1, info badge) on login, check-in, counter sale, member home, PT booking and AI assistant.
- Check-in "Look up" button is hidden on purpose (`u-sr-only`): the scanner presses Enter.

## Not done yet

- Contrast of the revenue dashboard was not measured.
- Screenshots of each screen in both languages (after the fixes): `docs/test/evidence/S5-11/<screen>-<vi|en>-<390|desktop>.png`.
