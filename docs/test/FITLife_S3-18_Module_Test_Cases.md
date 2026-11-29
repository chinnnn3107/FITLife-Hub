# FITLife – S3-18 Module Test Cases and Results

**Task:** SCRUM-75 · S3-18 Implement Branch, Check-in & Loyalty Tiers Foundation
**Scope:** UC 2.6, UC 2.20 – 2.23, UC 2.40, UC 2.41 (API Contract Specification v1.2, Sections 4.2, 4.4, 4.9, 5.4, 6.3)
**Author:** Gia Hưng · **Date:** 15/11/2026 · **Reviewer:** Trinh

## 1. How the tests are run

```bash
cd src/server
npm install
npm test        # node --test: Node.js built-in test runner, no extra library
```

| Level | File | What it checks | Needs SQL Server |
|---|---|---|---|
| Service (unit) | `tests/check-in.service.test.js` | UC 2.20 – 2.22 rules with an in-memory CHECK_IN that has the same guards as the database (one open check-in per member, exit after entry) | No |
| Service (unit) | `tests/loyalty.service.test.js` | LOY-01 – LOY-06, UC 2.40, UC 2.41 with in-memory MEMBER / MEMBER_TIER (year-start rule = `sp_ApplyLoyaltyYearStart`) | No |
| Service (unit) | `tests/branch.service.test.js` | BRA-01 – BRA-04, UC 2.6, UC 2.23 | No |
| HTTP (API) | `tests/api.routes.test.js` | Roles (401/403) and validation (422) of every new endpoint, through Express, stopping before the database | No |
| Database (integration) | Section 4 below | SQL of the repositories against `FITLifeDB` with the demo seed | Yes |

## 2. Results – 15/11/2026, Node.js 22, Windows/Linux

**51 tests, 51 passed, 0 failed** (about 2 seconds).

### 2.1 Check-in and check-out (UC 2.20, UC 2.21)

| ID | Rule | Test case | Expected | Result |
|---|---|---|---|---|
| TC-CHK-01 | CHK-02 | Eligibility by QR code (memberId), member Active with a valid package, branch open | `canCheckIn = true`, the 4 checks pass | Pass |
| TC-CHK-02 | CHK-02, ACC-06 | Eligibility by phone number | Same member, same checks | Pass |
| TC-CHK-03 | – | Unknown QR code / phone | 404 `NOT_FOUND` | Pass |
| TC-CHK-04 | CHK-03 | Record check-in | 201 with the Receptionist's branch and the entry time (+07:00) | Pass |
| TC-CHK-05 | CHK-03, ACC-08 | Disabled account | Eligibility reason `ACCOUNT_DISABLED`; POST 409 `MEMBER_ACCOUNT_DISABLED` | Pass |
| TC-CHK-06 | CHK-03 | No package valid today | Reason `NO_VALID_PACKAGE`; POST 409 `NO_VALID_PACKAGE` | Pass |
| TC-CHK-07 | CHK-04 | 05:59:59 and 22:00:00 at a 06:00 – 22:00 branch; then 06:00:00 | 409 `BRANCH_CLOSED` twice, then 201 | Pass |
| TC-CHK-08 | CHK-04 | Second check-in while one is open (even at another branch) | 409 `ALREADY_CHECKED_IN` | Pass |
| TC-CHK-09 | CHK-04 | **Double check-in:** two desks scan the same QR code at the same moment | One 201, one 409 `ALREADY_CHECKED_IN`, one open row | Pass |
| TC-CHK-10 | A1 | **Peak 17:00 – 20:00:** 500 different members check in concurrently | 500 × 201, each member once, under 5 s | Pass |
| TC-CHK-11 | – | Database guards: THROW 50070 / 50071 / 50072 and unique index 2601 | 409 with the precise code (not the generic `BUSINESS_RULE_VIOLATION`) | Pass |
| TC-CHK-12 | UC 2.20 #8 | Receptionist records the exit | 200, `checkOutTime` saved | Pass |
| TC-CHK-13 | UC 2.20 #6 | Member checks out with their own QR (memberId from the token, body ignored) | 200 for the member's own check-in | Pass |
| TC-CHK-14 | UC 2.20 AF3 | Check-out without an open check-in; second check-out of the same visit | 409 `NOT_CHECKED_IN` | Pass |
| TC-CHK-15 | CK_CheckIn_Time | Exit at the same instant as the entry | 409 `CHECK_OUT_TIME_INVALID` | Pass |
| TC-CHK-16 | UC 2.20 #6 | A member calls check-out with another member's id | Only their own check-in is used: 409 `NOT_CHECKED_IN`, the other member stays inside | Pass |
| TC-CHK-17 | UC 2.21, F1 | Auto check-out at 21:59 and at 22:00, then again | 0 closed; 1 closed with exit = 22:00; 0 | Pass |

### 2.2 Crowd density and attendance (UC 2.22)

| ID | Rule | Test case | Expected | Result |
|---|---|---|---|---|
| TC-OCC-01 | OCC-02, OCC-03 | Branch with capacity 2: 0, 1, 2 open check-ins | 0 % / 50 % MEDIUM / 100 % `isFull` FULL; unknown branch 404 | Pass |
| TC-OCC-02 | UC 2.6 | Crowd levels | < 50 % LOW, 50 – 79 % MEDIUM, 80 – 99 % HIGH, ≥ 100 % FULL | Pass |
| TC-OCC-03 | UC 2.22 AF3 | History as Receptionist (own / other branch), Branch Manager, Admin | Own branch only; other branch 403; Admin sees all | Pass |

### 2.3 Branches and amenities (UC 2.6, UC 2.23)

| ID | Rule | Test case | Expected | Result |
|---|---|---|---|---|
| TC-BRA-01 | UC 2.6, BRA-03 | Public list and detail | Amenities, manager, crowd level; unknown branch 404 | Pass |
| TC-BRA-02 | UC 2.23 | Admin creates a branch with 2 amenities | 201, amenities linked, no manager yet | Pass |
| TC-BRA-03 | BRA-01 | Name (other case), phone or address of another branch | 409 `DUPLICATE_VALUE` with the field | Pass |
| TC-BRA-04 | – | Unknown amenity id | 422 `VALIDATION_ERROR` (`amenityIds`) | Pass |
| TC-BRA-05 | BRA-02 | PATCH only `openTime` 22:30 or only `closeTime` 06:00 (checked against stored values) | 422; a valid change is saved | Pass |
| TC-BRA-06 | BRA-01 | Branch keeps its own name | 200 (no false duplicate) | Pass |
| TC-BRA-07 | BRA-04 | Replace amenities, then with an empty list | 2 then 0 amenities; unknown branch 404 | Pass |
| TC-BRA-08 | BRA-04 | Amenity without branch; duplicate amenity name | Created unlinked; 409 `DUPLICATE_VALUE` | Pass |

### 2.4 Member tiers and loyalty year (UC 2.40, UC 2.41)

| ID | Rule | Test case | Expected | Result |
|---|---|---|---|---|
| TC-LOY-01 | LOY-02 | Points of 0 / 99,999 / 100,000 / 5,534,000 VND | 0 / 0 / 1 / 55 | Pass |
| TC-LOY-02 | LOY-05 | Tier for 0, 99, 100, 299, 300, 5000 points | Silver, Silver, Gold, Gold, Platinum, Platinum | Pass |
| TC-LOY-03 | LOY-05 | 95 points + invoice 550,000 VND | 100 points, Silver → Gold | Pass |
| TC-LOY-04 | LOY-05 | 10 points + invoice 30,000,000 VND | Silver → Platinum (skips Gold) | Pass |
| TC-LOY-05 | LOY-04 | Gold member with 20 points this year buys again | Stays Gold (never lowered during the year) | Pass |
| TC-LOY-06 | INV-09 | 99 points, invoice of 200,000 VND | This invoice 0 %, next purchase 5 % | Pass |
| TC-LOY-07 | LOY-06, UC 2.41 AF1 | Platinum member with 150 points in 2026 buys on 01/01/2027 before the job | Year rule first: Gold, points reset, then +10 | Pass |
| TC-LOY-08 | – | Unknown member | 404 | Pass |
| TC-LOY-09 | UC 2.41 | Job on 01/01/2027: 320 / 40 / 150 points, one member already processed | Platinum / Silver / Gold, points 0, year 2027; the processed member untouched; second run does nothing | Pass |
| TC-LOY-10 | UC 2.8 | Loyalty view of a Gold member with 120 points; member reading another member | Gold, 120 points, 2026, next Platinum in 180 points; 403 | Pass |
| TC-TIER-01 | UC 2.40 #2 | List tiers | Silver 0 / 0 %, Gold 100 / 5 %, Platinum 300 / 10 %, with member counts | Pass |
| TC-TIER-02 | UC 2.40 | Create Diamond rank 4, 600 points, 15 % | 201 | Pass |
| TC-TIER-03 | LOY-01 | Duplicate name (other case), rank or threshold | 409 `DUPLICATE_VALUE` | Pass |
| TC-TIER-04 | LOY-01 | Higher rank with a lower threshold (create, update) | 422 `VALIDATION_ERROR` (`TIER_ORDER`) | Pass |
| TC-TIER-05 | INV-09 | Change Gold's discount; unknown tier | 200; 404 | Pass |
| TC-TIER-06 | UC 2.40 AF2 | Delete a tier that has members | 409 `TIER_HAS_MEMBERS` | Pass |
| TC-TIER-07 | UC 2.40 | Delete a tier without members; unknown tier | 204; 404 | Pass |
| TC-TIER-08 | LOY-01 | Ladder check: rank 2 needs fewer points than rank 1 | `TIER_ORDER` | Pass |

### 2.5 Roles and validation through HTTP

| ID | Test case | Expected | Result |
|---|---|---|---|
| TC-API-01 | POST /branches without login; as Receptionist; POST /member-tiers as Branch Manager; DELETE as Member | 401 `UNAUTHENTICATED`, 403 `FORBIDDEN` ×3 | Pass |
| TC-API-02 | Branch with phone "abc", capacity 0, 22:00 – 06:00 | 422 with `phoneNumber`, `maxCapacity`, `closeTime` | Pass |
| TC-API-03 | Eligibility without login / as Member; check-in as Branch Manager; no memberId/phone; memberId "abc"; status=OPEN | 401, 403, 403, 422 ×3 | Pass |
| TC-API-04 | Tier with −1 points and 120 % | 422 with both fields | Pass |
| TC-API-05 | Broken `X-Dev-User` header | 400 `BAD_REQUEST` | Pass |

## 3. Receptionist UI (pages/staff/checkin.html) – manual check

Checked against the FITLife_UI_UX_Prototype check-in screen, in the developer preview (mock data) at 1440 px and 390 px, Chrome:

| ID | Step | Expected | Result |
|---|---|---|---|
| TC-UI-01 | Type `FL-00128`, Enter | Member card, 4 green checks, "Ready to check in", focus on Record check-in | Pass |
| TC-UI-02 | Press Enter | Toast "checked in", entry at the top of today's feed, count +1 | Pass |
| TC-UI-03 | Type `0987654321` (no package) | Red check, "Check-in refused" alert, disabled check-in button, "Renew at the counter" goes to the POS page | Pass |
| TC-UI-04 | Type `FL-00342` (already inside) | "Check out first" notice, "Check out now" (Enter) records the exit | Pass |
| TC-UI-05 | Esc / F2 | Clears the card / focuses the scan box | Pass |
| TC-UI-06 | 390 px wide | One column, buttons full width, no horizontal scroll | Pass |

## 4. Database integration – run 15/11/2026 on SQL Server 2025 with the demo seed

API started with `DEV_AUTH=true`, callers given with `X-Dev-User`: Receptionist Emily Carter (branch 1) and
Grace Mitchell (branch 2), Admin William Hayes, Members 1 and 2. Requests sent from the browser at 14:56 – 14:58.

| ID | Request | Expected | Result |
|---|---|---|---|
| DB-01 | `GET /branches`, `GET /amenities` (no login) | 2 branches 06:00 – 22:00, managers Michael Turner / Hannah Reed, 3 amenities each; 5 amenities, Boxing Ring linked to none | Pass |
| DB-02 | `GET /check-ins/eligibility?phone=` for members 1, 2, 3 | Adam Nelson and Betty Thompson eligible (Gym 12 Months, Yoga 6 Months); Peter Lewis `NO_VALID_PACKAGE` | Pass |
| DB-03 | Start the API (auto check-out job at start-up) | CHECK_IN 4, open since 04/11, closed with 2026-11-04 22:00 | Pass |
| DB-04 | Two desks (branch 1 and 2) `POST /check-ins` for member 1 at the same moment | One 201, one 409 `ALREADY_CHECKED_IN` (UQ_CheckIn_Open) | Pass (after fix, see below) |
| DB-05 | `GET /branches/1/occupancy` before / after 3 check-ins / after the exits | 0 → 3 → 0 | Pass |
| DB-06 | `POST /check-ins/check-out` by the Receptionist, again, and by Member 2 for themselves | 200 with exit time; second call 409 `NOT_CHECKED_IN`; member's own exit 200; history shows CHECKED_OUT | Pass |
| DB-07 | Admin creates Diamond 4 / 600 / 15 %, duplicate "gold", Ruby rank 5 with 200 points, changes Gold's discount, deletes Diamond and Silver | 201, 409 `DUPLICATE_VALUE`, 422, 200, 204, 409 `TIER_HAS_MEMBERS` | Pass |
| DB-08 | Admin `POST /branches` with the name of branch 1; valid new branch with 2 amenities; PATCH opening 23:00; Receptionist `POST /branches` | 409 `DUPLICATE_VALUE`; 201 without manager; 422; 403 | Pass |
| DB-09 | `GET /members/1/loyalty` as Member 1, then as Member 2 | Gold, 138 points, next Platinum in 162; 403 | Pass |

**Defect found and fixed:** the first run of DB-04 returned 500. SQL Server refuses `OUTPUT INSERTED…` without
`INTO` on a table that has triggers (error 334), and CHECK_IN has `TR_CheckIn_Rules`. The insert and the check-out
update now return the row through `OUTPUT … INTO @out`. The in-memory unit tests could not catch this.

The test left a branch "FITLife Test Branch" and an amenity "Test Parking" in the local database (branches are never
deleted); `run-all.ps1` rebuilds a clean database.

## 5. Known limits of this foundation

- Authentication is the temporary `DEV_AUTH` header until S3-15 adds the JWT `AuthMiddleware`; role checks (now in `middleware/auth.js`) do not change then.
- The package validity check reads `fn_PurchasedPackage_State` until the S3-16 service is merged (`modules/membership/package-validity.js`).
- The member portal does not show the member's QR image yet; the code format is `js/utils/memberCode.js` (`FL-00128`).
- To confirm with the team: the crowd level LOW / MEDIUM / HIGH (UC 2.22 names "the level" without thresholds), the code
  `CHECK_OUT_TIME_INVALID` (shown by the prototype as "Giờ ra không hợp lệ", not yet in API Contract v1.2), and the
  tier rule service interface for S3-17 (`sp_CreateInvoice` applies the same rules in SQL).
