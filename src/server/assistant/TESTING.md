# Assistant verification guide

Updated **15 November 2026** for review 2: CLD v1.0, API Contract v1.2, SAD v1.0, UCS v1.1 (UC 2.38 / 2.39).

## Run automated checks

From the repository root, with Python 3.10+ and Node.js 18+:

```powershell
python -B -m unittest discover -s src/server/assistant/tests -p test_assistant_api.py -v
node --experimental-vm-modules src/server/assistant/tests/assistant-widget.test.mjs
git diff --check
```

No third-party packages are needed. `-B` avoids creating Python bytecode. Node may print an experimental VM Modules warning.

By default, Python sends raw requests through the actual HTTP parser and Handler over in-memory streams, then parses the serialized responses with HTTPResponse. This checks routes, statuses, headers, JSON envelopes and domain behavior without TCP connections.

## Latest results

SCRUM-109 review rerun on **28 November 2026**, compared with commit `ea010c5`.

| Check | Result |
| --- | --- |
| Python domain and HTTP parser/handler, in-memory transport | **20/24 passed** (3 failures, 1 error) |
| Widget/ApiClient and member home, DOM/fetch harness | **12/12 reported passing**. The minimal DOM logged `table.querySelector is not a function` while rendering Member-home history. |
| Real browser and Gemini/SQL Server integration | Outside this rerun |

The 15 November run documented 24/24 Python and 12/12 widget checks. The results above reflect the branch tested for the S4-19 review. The widget check for LLM mode uses a synthetic response.

### Open Python test follow-up

| Check in `test_demo.py` | Result | Observation |
| --- | --- | --- |
| `DomainTests.test_fixture_schema_keys_and_references` | Failure | The purchased-package fixture contains `PlanURL`, while the test expects `TrainerID` and `StartDate`. |
| `DomainTests.test_member_isolation_and_historical_trainer` | Error | The test accesses `trainer` on a purchased package and raises `KeyError`. |
| `DomainTests.test_purchased_packages_stored_sessions_and_derived_dates` | Failure | The Spa record returns `remainingSessions=2`, while the test expects null. |
| `HttpTests.test_member_filters_and_pagination` | Failure | The Spa-filtered API response returns `remainingSessions=2`, while the test expects null. |

Track alignment of the test fixtures and assertions with the current package contract as a separate follow-up. Re-run the Python suite after the fixtures and expectations are aligned.

## Coverage

| Area | Verified behavior |
| --- | --- |
| CLD schema | Exact fixture columns against `FITLife_Conceptual_And_Logical_Design_v1.0.docx`, numeric identifiers, primary keys, composite invoice-product keys and foreign-key references |
| Package migration | PURCHASED_PACKAGE ownership through INVOICE, assigned TrainerID, directly stored RemainingSessions; no legacy subscription, assignment or Yoga scheduling tables |
| Dates/state | StartDate + DurationDays − 1; inclusive start/end boundaries; NOT_STARTED fixture; VALID, EXPIRED and USED_UP; future-start precedence and used-up-before-expired precedence after activation |
| Non-PT packages | Gym/Yoga/Spa have null total/remaining session counts and no assigned trainer |
| Points | Read MEMBER.LoyaltyPoints and MinYearlyPoints; changing invoice amounts does not change the point result |
| PT history | Appointment ownership through PurchasedPackageID; date/trainer through WorkSchedule; historical trainer survives reassignment |
| Catalogue | Prices, tier discounts and branch hours follow fixture; IsOnSale filters packages and variants |
| Tools/sources | Only FaqSearchTool, ClubInfoTool, MyMembershipTool; approved FAQ content only; sources use faq:/view: identifiers |
| Review 2 questions | Yoga registration guidance accepted; “Tôi muốn huỷ buổi PT” refused; Yoga schedules redirect to reception |
| Phrase regressions | Accented/unaccented queries, name Huy, word boundaries for hang/thang, huy/khuyen and pt/option |
| API v1.2 | Exact chat fields conversationId/answer/mode/sources/isRefused/suggestedScreen; no old source/toolsUsed/suggestedAction fields |
| Package routes | Own member list with state/packageType and paging; own detail; other/missing detail returns 404; bare management list forbidden; subscriptions endpoint retired |
| Auth/errors | Session identity, invalid credentials, disabled account, 401/403, 422 validation, malformed JSON, media type, localized errors, sanitized 500 and matching request ID |
| Rate limits | Per-account requests, per-IP login attempts, 429 and positive Retry-After |
| Conversations | Reused ID, ownership on continuation/deletion, expiration, 204 deletion and bounded history |
| Widget | API v1.2 fields, separate mode/data sources, LLM/FALLBACK labels, safe text rendering, loading, duplicate-send guard, reset and expired-session redirect |
| Suggestions | Eight supported VI/EN questions; no Yoga schedule suggestion; send/reuse/clear lifecycle |
| Member home | Actual module calls purchased-packages with state=VALID and renders remainingSessions and loyaltyPoints from v1.2-shaped responses |

## Optional real TCP mode

On a machine that permits loopback connections:

```powershell
$env:FITLIFE_HTTP_TESTS = '1'
try {
    python -B -m unittest discover -s src/server/assistant/tests -p test_assistant_api.py -v
} finally {
    Remove-Item Env:FITLIFE_HTTP_TESTS -ErrorAction SilentlyContinue
}
```

The tests start and stop their own server on an available port. Do not start `server.py` separately for this mode. Environment-level socket errors must not be reported as a passing integration check.

## Manual browser checks

```powershell
python -B src/server/assistant/server.py
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080). Use the normal login form, not Developer preview.

1. Log in as `an@fitlife.demo` / `demo123`. Home should show SILVER, 93 points and 7 remaining PT sessions. Upcoming appointments depend on the browser date.
2. Ask “Đăng ký gói Yoga như thế nào?”: approved guidance with source faq:3 and no refusal.
3. Ask “Tôi muốn huỷ buổi PT”: refusal and guidance; no data changes.
4. Ask “Lịch Yoga tuần này?”: contact reception, with no class schedule returned. Ask “Gói Yoga giá bao nhiêu?”: supported package information.
5. Ask about own points/packages. Confirm the Yoga package beginning 1 December is NOT_STARTED and that the PT count is 7.
6. Ask about package/product prices, tier benefits, branches and promotions. Confirm mode FALLBACK and data sources such as view:PACKAGE and faq:1.
7. Inspect network responses: chat has exactly the API v1.2 fields. List requests use `/members/me/purchased-packages`; no `/members/me/subscriptions` request remains on home.
8. Continue a conversation, verify its ID is reused, then clear it. DELETE should return 204 and the next question should omit the previous ID.
9. Verify loading disables input/send/clear; switch VI/EN and check labels. Check mobile/desktop scrolling, focus, Escape-to-close and Vietnamese diacritics.
10. Log out and log in as `binh@fitlife.demo` / `demo123`. An's packages/appointments must not be exposed; another member's package detail must return 404.

Use automated tests for rate limits rather than flooding the browser. For stale sessions, API URL overrides or cached JS, follow [README.md](README.md).

## Updating fixtures / production integration

Keep all four package states, non-PT null quotas, two completed and one booked PT appointment with seven remaining sessions, another member, repeated VariantID across different invoices, and approved/pending FAQ entries. Update meta.asOf, related dates and assertions together.

The schema test needs the approved CLD DOCX in the full repository. It does not require creating a new assistant design document.

Production integration still needs Express/JWT/SQL Server/Gemini adapters, provider timeout/rate-limit/failure checks, output guardrails, SELECT-only repository enforcement, cache behavior and real browser E2E coverage.
