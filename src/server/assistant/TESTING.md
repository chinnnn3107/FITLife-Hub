# Assistant verification guide

Run commands from the repository root. Python 3.10+ is sufficient for backend tests; Node.js 18+ is needed for the widget harness. No third-party packages are required.

## Automated checks

```powershell
python -B -m unittest discover -s src/server/assistant/tests -v
node --experimental-vm-modules src/server/assistant/tests/test_widget.mjs
git diff --check
```

The `-B` option avoids generating Python bytecode in the working tree. Node may print an experimental VM Modules warning; the success/failure result is in the test output and process exit code.

### Default backend mode

Without `FITLIFE_HTTP_TESTS=1`, `tests/test_demo.py` passes raw HTTP requests through the standard HTTP parser and actual server Handler using memory-backed streams. It then parses each serialized response with Python's HTTPResponse parser. This exercises routing, status, headers, envelopes and domain logic without opening TCP connections.

It does not verify socket connectivity, browser behavior, or the operating system's network configuration.

### Real TCP mode

On a machine that permits loopback connections:

```powershell
$env:FITLIFE_HTTP_TESTS = '1'
try {
    python -B -m unittest discover -s src/server/assistant/tests -v
} finally {
    Remove-Item Env:FITLIFE_HTTP_TESTS -ErrorAction SilentlyContinue
}
```

The test suite starts and stops its own server on an available local port. You do not need to start `server.py` separately. This is still a backend integration check, not a browser E2E test.

## Verified result and evidence boundary

On **12 November 2026**, with **Python 3.13.7** and **Node.js 24.11.0**:

| Check | Result |
| --- | --- |
| Domain and HTTP parser/handler tests, memory transport | 22 tests passed |
| Widget/ApiClient tests, minimal DOM and mocked fetch | 10 tests passed |
| `git diff --check` for the implementation changes | Passed |
| Real TCP execution | Attempted; blocked by the execution environment with `WinError 10013` |
| Visual browser inspection | Not completed; the browser automation helper failed to launch with `program not found` |

The 32 passing tests are test methods; several contain multiple regression subcases. They do not prove the real login → home → chat journey in a browser, responsive layout, or a connection to Gemini/SQL Server.

## Coverage

| Area | Checked behavior |
| --- | --- |
| A1 phrase matching | Accented/unaccented package query; `hang` does not match `thang`; `huy` does not match `khuyen`; name Huy is distinguished from cancellation phrases; `pt` does not match `option` |
| A1 topics | Products/water bottles, tiers, own points, packages, PT/Yoga schedule and bookings |
| Mutations and privacy | Recognized write requests and another-member requests are refused with 200 and `isRefused: true`; own data remains scoped by server session |
| API success | Required chat fields, `source: FALLBACK`, no `success` wrapper, login shape, profile/home endpoints and 204 responses |
| Validation/errors | Empty/oversized/wrong-type message, invalid language/conversation ID, unknown fields/identity injection, malformed JSON, wrong media type, localized error messages, matching request IDs and sanitized internal errors |
| Authentication | Missing/invalid/expired tokens, invalid credentials, disabled accounts, Member role restriction and logout revocation |
| Conversations | Continuation, ownership on continuation/deletion, deletion, missing/expired ID and bounded history |
| Rate limits | Per-account requests, per-IP login attempts, 429 and positive `Retry-After` |
| Fixture relationships | Column names against CLD v1.1, positive numeric identifiers, primary keys, referenced rows and composite invoice-line reference |
| PKG-06/PKG-10 | Stored UsedSessions, Spa without PT rows, API enum mapping, exhausted-before-expired precedence and future-start status behavior |
| Loyalty and consistency | Invoice-based points and rounding; answers reflect fixture prices, tier discounts and branch hours; unapproved FAQ content is excluded |
| Widget | Shared session/Authorization, safe text rendering, source/refusal labels, loading, duplicate-send prevention, delete/reset, message length, expired conversation recovery and 401 redirect |

The widget harness loads the actual ES modules. Its login test uses ApiClient and shared session storage with mocked fetch responses; it does not submit the login page in a real browser. No new external DOM dependency is installed.

## Manual browser verification

Start the integrated server:

```powershell
python src/server/assistant/server.py
```

Use [http://127.0.0.1:8080](http://127.0.0.1:8080). If an old API URL or session interferes, use the reset steps in [README.md](README.md). Use the real demo login form, not Developer preview.

1. Log in as `an@fitlife.demo` / `demo123`. Confirm the member home loads without failing API requests. The fixture has SILVER tier, 93 points and 8 PT sessions remaining. Upcoming appointments also depend on the browser's current date.
2. Open chat. Ask `Gói 3 tháng giá bao nhiêu?`, `Tháng này có khuyến mãi không?`, `Em tên Huy, gói tập giá bao nhiêu?`, and `Please suggest an option`. Confirm no accidental cancellation refusal and that the final question gets a reception-contact fallback.
3. Ask `How much is a water bottle?`, `How do I view my bookings?`, and `Tôi còn bao nhiêu điểm?`. Confirm catalogue/own data answers and the FALLBACK source indicator.
4. Ask `Hủy lịch PT giúp tôi` and `Huy lich PT giup toi`. Confirm 200 responses with `isRefused: true` and guidance; no appointment is changed.
5. Ask `Show another member data`. Confirm a refusal without disclosure.
6. Inspect the network panel: chat requests contain `message`, `language` and optionally `conversationId`; continuation reuses the ID. Responses contain `data`, with no `success` field.
7. While a response is pending, confirm the loading state and disabled send/clear controls. Clear the conversation and check DELETE returns 204 with an empty body; the next chat omits the previous ID.
8. Switch Vietnamese/English and confirm widget labels and submitted `language` follow the shared setting. Language changes reload the page, so local chat history resets.
9. Log out using the shared user menu. Confirm POST `/auth/logout` returns 204 and the session is cleared. Log in as Binh and confirm An's PT/Yoga data is absent.
10. Check narrow/mobile and desktop widths: panel placement, scrolling, long text, keyboard focus, Escape-to-close, and readable Vietnamese diacritics.

Use the automated ownership and rate-limit tests rather than flooding the browser. A literal markup string in the mocked widget test confirms API text is not interpreted as HTML; the demo itself does not normally echo arbitrary input.

## Editing the fixture or integrating the production backend

- Keep repeated LineID values across different invoices and the Spa UsedSessions case.
- Update the fixed `meta.asOf`, related dates and expected point/session results together.
- `test_fixture_schema_keys_and_references` reads the approved CLD DOCX from the repository; copy the tests into the full repo rather than an isolated folder without `docs/`.
- Preserve request/response and refusal semantics when replacing the demo with Express/JWT/SQL Server/Gemini.
- Add production provider timeout/rate-limit/failure tests once a real provider adapter exists; current tests only establish deterministic fallback responses.
- Add real browser E2E coverage and record the manual results before calling the integrated UI verified.
