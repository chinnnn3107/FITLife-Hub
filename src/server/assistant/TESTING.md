# Assistant verification guide

Updated **11 December 2026** (SCRUM-121, chat UI on the Express API). UC 2.38 / 2.39, API Contract v1.2, Prompt & Guardrail Document v1.0.

## Run automated checks

From `src/server`, with the database of `.env` built and seeded:

```powershell
npm test
npm run check
```

No API key or Python is needed. The assistant tests in `npm test`:

| File | What it checks |
| --- | --- |
| `tests/assistant.api.test.js` | `POST /ai/chat` and `DELETE /ai/conversations/{id}`: role, validation, refusals, tools, sources, conversations, 429 |
| `tests/unit/chat-widget.test.js` | Runs `tests/unit/chat-widget.harness.mjs`: the real client modules (widget, chat lines, ApiClient, member home) with a small DOM/fetch harness |
| `tests/integration/assistant-sql.integration.test.js` | The SELECT-only queries on SQL Server (`npm run test:sql`) |

Run the widget harness alone with `node --experimental-vm-modules tests/unit/chat-widget.harness.mjs`.

## Latest results

Run on **11 December 2026**, Node.js 24.11.0, branch `feat/SCRUM-121-connect-ui-ai`, database `FITLife_S4_11C_CLEAN`.

| Check | Result |
| --- | --- |
| `npm test` | 370 pass, 3 fail, 3 skipped. The 3 failures are `tests/unit/error-display.test.js` (client modules loaded without `"type": "module"`); they fail on `dev` too and are fixed on `feat/SCRUM-119-LLM` |
| Widget harness | 14/14 passed |
| `npm run check` | 244 files passed |
| Browser (Express API, FITLifeDB, FALLBACK mode) | Passed; see below |

## Widget harness coverage

| Area | Checked |
| --- | --- |
| Rendering | Answer text is plain text (markup is never an element); mode, status and readable sources; LLM mode shown as "AI" |
| Refusal | Refusal label and the *My schedule* link for `OPEN_BOOKINGS` |
| Request | `message`, `language` (UI language) and `conversationId`; a conversation is reused, cleared with DELETE (204) and restarted after a 404 |
| Loading | Input, send, suggestions and clear disabled; no second request while one is running |
| Errors | 422, 429 (Retry-After seconds), 503 and network errors appear in the chat and the question goes back to the input; 401 clears the session and opens the login page |
| Texts | Every `chat.*` key exists in both `vi.js` and `en.js` |

## Browser checks (11 December 2026)

Express API on `FITLifeDB` (Build 2 seed), Member `adam.nelson@gmail.com`, built-in browser at desktop width and 390 px. Screenshots are in [docs/test/evidence/S4-11C](../../../docs/test/evidence/S4-11C) (`01_…` to `05_…` and `TC-UC2.38-…`).

| Check | Result |
| --- | --- |
| The six suggested questions of the assistant page | Answers from the Build 2 data with sources (packages, branches, tiers, own packages and points) |
| Package price | "PT 1-on-1 (10 sessions): 4,000,000 VND", source *Gói tập* |
| Products | On-sale variants only; the off-sale 5lbs Gourmet Vanilla is omitted |
| Cancel request (VI and EN) | Refused, with the link to *My schedule* |
| 11 questions within a minute | 429 shown in the chat: "Bạn hỏi hơi nhanh. Vui lòng đợi 19 giây rồi hỏi lại."; the question stays in the input |
| API stopped | "Cannot reach the server…" in the chat; the widget stays usable |
| English UI | Labels in English; no `[i18n] missing` warning in the console |
| 390 px | The widget fits the screen above the bottom menu |

Mode **AI** with a real model needs `feat/SCRUM-119-LLM` (S5-07) and a `GEMINI_API_KEY`; this branch answers in FALLBACK mode.
