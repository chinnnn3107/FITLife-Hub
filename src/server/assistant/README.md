# AI Assistant Technical Foundation

Owner: Pham Tan Dat — SCRUM-70 / S3-08. This guide describes the Python demo and the shared frontend integration currently in the working tree.

## Run on Windows

From the repository root, using Python 3.10+:

```powershell
python src/server/assistant/server.py
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080), log in through the email/password form, and open the floating chat button on the member home page. Stop the server with Ctrl+C. No pip packages, npm installation, SQL Server, or Gemini key are required for this demo.

| Email | Password | Server-resolved member ID |
| --- | --- | --- |
| `an@fitlife.demo` | `demo123` | `1` |
| `binh@fitlife.demo` | `demo123` | `2` |

Only the two Member accounts above can log in through the demo endpoint. Employee records exist as related fixture data, not as additional demo logins.

Use the normal login form rather than Developer preview. Preview deliberately bypasses the API with a local mock session and a sample chat answer. Keep the frontend on the demo server's origin; this server does not provide cross-origin integration.

## Files and responsibilities

| File | Responsibility |
| --- | --- |
| `server.py` | Static frontend hosting, API routing, mock authentication, validation, rate limits, error envelopes, and conversation ownership/lifecycle |
| `domain.py` | Read-only fixture access, derived subscription status, loyalty calculations, PT/Yoga lookup, and deterministic phrase-based responses |
| `data/mock_database.json` | Synthetic rows for the relevant English-named CLD relations |
| `data/knowledge-base.json` | FAQ entries; only `approvalStatus: "Approved"` entries can supply FAQ answers |
| `tests/test_demo.py` | Domain and HTTP contract regression tests; optional real TCP mode |
| `tests/test_widget.mjs` | Actual frontend ES modules and ApiClient exercised through a minimal DOM/fetch harness |
| [chatWidget.js](../../client/js/components/chatWidget.js) | Shared member widget: messages, source/refusal labels, loading and conversation deletion |
| [vi.js](../../client/js/i18n/vi.js), [en.js](../../client/js/i18n/en.js) | Shared widget translations |

The existing `shell.js` mounts the widget for the Member portal. No shell changes are needed. The widget uses ApiClient for HTTP, the existing loading/error helpers, and text-node rendering through `el()`.

The widget includes nine suggested questions in Vietnamese and English: package prices, remaining PT/Spa sessions, points, PT appointments, Yoga classes, branch hours, water bottles, tier discounts and promotions. Selecting a question sends it immediately through the same chat API. Suggestions are expanded for a new conversation, collapse after sending, and can be reopened during the conversation. They are disabled while a request is pending and expanded again after clearing history.

## Supported HTTP endpoints

All paths below are relative to `/api/v1`.

| Method and path | Demo behavior |
| --- | --- |
| `POST /auth/login` | Accepts `email`, `password`; returns `accessToken`, `tokenType`, `expiresIn`, `user` |
| `GET /auth/me` | Returns the authenticated user summary |
| `POST /auth/logout` | Revokes the token and clears that member's conversations; returns 204 with no body |
| `GET /members/me` | Own profile, tier and points; excludes national ID and photo URL |
| `GET /members/me/subscriptions` | Own subscriptions; optional `status` and `type` filters |
| `GET /members/me/loyalty` | Tier, discount, cycle points, next tier and points needed |
| `GET /pt-appointments` | Own appointments; `status`, `from`, `to`, `page`, `pageSize` filters/pagination |
| `POST /ai/chat` | Read-only answer; validates the request and conversation owner |
| `DELETE /ai/conversations/{conversationId}` | Deletes an owned conversation; returns 204 with no body |

`/members/me/overview` is retired and returns 404. Public catalogue APIs, booking writes, Spa visit writes, and the other production modules are not implemented by this server. Catalogue and Yoga information can be read through the Assistant's domain functions. The public packages page's developer preview has its own frontend mock data and is not a fixture-consistency check for this server.

### Chat request and response

```json
{
  "message": "How do I view my bookings?",
  "language": "en"
}
```

`message` must be a nonblank string of at most 500 characters; `language` is required and accepts `vi` or `en`. To continue a conversation, include its positive integer `conversationId`. Omit the field to start a new conversation; `null` is not accepted. Unknown fields, including identity overrides and the former `simulate_unavailable` flag, are rejected with 422.

The response has this shape; the conversation ID and answer are generated at runtime:

```json
{
  "data": {
    "conversationId": 42,
    "answer": "...",
    "source": "FALLBACK",
    "toolsUsed": ["MyMembershipTool"],
    "isRefused": false,
    "suggestedAction": null
  }
}
```

The keyword responder always reports `FALLBACK`. `toolsUsed` identifies the local read functions used for the answer; it does not imply that an LLM performed function calling. Requests recognized as mutations or requests for another member's data return **200**, `isRefused: true`. Mutation refusals currently use `suggestedAction: "OPEN_BOOKINGS"`; the widget displays guidance rather than performing that action. Unrecognized questions return a reception-contact fallback.

### Authentication, errors and limits

- Send `Authorization: Bearer <accessToken>` on authenticated endpoints. The token is opaque and resolved through server memory, not a JWT. Sessions last 8 hours. Missing/invalid tokens return `401 UNAUTHENTICATED`; retained expired sessions return `401 TOKEN_EXPIRED`. After an expired record is cleaned up, that token is invalid and returns `UNAUTHENTICATED`.
- Wrong credentials return `401 INVALID_CREDENTIALS`; disabled accounts return `403 ACCOUNT_DISABLED`. Non-Member roles are denied the Assistant endpoints.
- Invalid chat fields return `422 VALIDATION_ERROR`. Malformed/non-object JSON returns `400 BAD_REQUEST`; a non-JSON request body returns 415.
- The demo permits 300 authenticated requests per minute per account and 10 login attempts per minute per client IP. A 429 response includes `Retry-After` in seconds.
- Errors have `{ "error": { "code", "message", "details", "requestId" } }`; the request ID matches `X-Request-Id`. Error messages use `Accept-Language`; answer language uses the chat body's `language`.
- Continuing or deleting another member's conversation returns 403; missing or expired conversations return 404.
- Conversation state is held in memory for 30 minutes of inactivity, with at most 20 question/answer pairs per conversation. Expired conversations are cleaned up during chat/delete requests. The deterministic responder stores history but does not use earlier turns to resolve follow-up questions.

Reloading the page clears the widget's local history and conversation ID. The old server conversation remains until expiration, deletion or logout. Restarting the server discards tokens, histories and rate-limit counters; log in again afterward.

## Fixture and business rules

The fixture is deliberately small and synthetic. It uses positive integer identifiers and the relevant table/column names from CLD v1.1. It is not a complete seed for all production tables. FAQ approval metadata is a separate JSON structure, not an extra CLD database table.

| Rule | Implementation |
| --- | --- |
| Reference date | `meta.asOf` is `2026-11-12T09:30:00+07:00`; used for subscription status and fixture queries |
| PKG-10 | Remaining sessions = stored `TotalSessions - UsedSessions`; not reconstructed from PT appointments |
| Unlimited packages | `TotalSessions: null`, `UsedSessions: 0`; remaining count stays null |
| PKG-06 | Derive `OutOfSessions` first, then `Expired`, otherwise `Valid`; do not store `SUBSCRIPTION.Status` |
| API status mapping | `Valid → VALID`, `Expired → EXPIRED`, `OutOfSessions → OUT_OF_SESSIONS` |
| Composite relationship | Resolve each subscription's invoice line using both `(InvoiceID, LineID)` |
| Loyalty | Sum each current-year invoice's floored `(subtotal - tier discount) / 100000`; invoice lines and sale snapshots are the source |
| FAQ approval | Only approved entries can supply a FAQ answer |

Useful fixture assertions for Member An: PT subscription 2 has **8/10 remaining sessions**; Spa subscription 4 has **3/5 remaining**, with no PT appointment rows for that Spa subscription; cycle points are **93**, tier **SILVER**. Member Binh has an exhausted Spa subscription that is also past its end date; the exposed state is `OUT_OF_SESSIONS`.

Multiple invoices deliberately share `LineID = 1`. Keep this case when editing the fixture so a single-column join cannot pass unnoticed. Prices, tiers and branch hours in Assistant answers are read from the fixture rather than duplicated in FAQ text.

The homepage independently uses the browser's current date for upcoming appointment requests. After the fixed fixture date, its upcoming section may become empty while fixture-based Assistant answers still refer to the sample schedule. Update the related fixture dates and test expectations together when preparing a later demo.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Chat always returns the preview sentence | Log out of Developer preview and use the normal demo email/password form |
| Requests go to port 3000 or a different server | On the demo origin, remove the old override with `localStorage.removeItem('fitlife.apiBaseUrl')`, then reload |
| Session expired after a server restart | Clear the stale session or let the first authenticated request redirect to login, then log in again |
| Stale session prevents returning to the form | Run `sessionStorage.removeItem('fitlife.session')` on the demo origin and reload |
| ES module/CORS errors | Open `http://127.0.0.1:8080`, not `file://` or a separately hosted frontend |
| Python command not found | Use the installed Windows launcher, for example `py -3 src/server/assistant/server.py` |
| Port 8080 already in use | Stop the other process or change `PORT` in `server.py`, then use the matching URL |
| 429 response | Wait the number of seconds in `Retry-After`; restarting only resets this synthetic demo's in-memory counters |

## Production work still required

The SAD targets Express, verified JWTs, SQL Server repositories with SELECT-only access to approved data, Gemini through an LlmClient interface, tool restrictions, input/output guardrails and cache behavior. This demo does not implement those infrastructure components, an LLM tool loop, a provider outage/timeout integration, or multi-instance state. It also does not implement tier-update jobs or business transaction writes.

Keep the API envelope, enum mapping, authenticated identity, ownership checks and regression cases when replacing the Python implementation. Keyword refusal rules are limited language heuristics; they are not a production authorization boundary. Server-side data scoping and read-only capabilities must remain the enforcement boundary.

See [TESTING.md](TESTING.md) for verification commands and the outstanding browser/TCP checks. Authoritative documents are linked from the [project README](../../../README.md).
