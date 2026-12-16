# AI Assistant Technical Foundation

Owner: Pham Tan Dat — SCRUM-70 / S3-08, guardrails in SCRUM-109 / S4-19. Status: Sprint 4, Build 2.

Guide to the assistant of UC **2.38 Ask AI FAQ assistant** and **2.39 Get personalized member info**.

## Express assistant with Gemini (S5-07)

The assistant runs in the Express API: `POST /ai/chat` and `DELETE /ai/conversations/{id}` in [`src/server/src/modules/assistant`](../src/modules/assistant).

**Set up**

1. Create a Gemini API key at [Google AI Studio](https://aistudio.google.com/apikey).
2. In `src/server/.env` (never commit it), set:

   ```env
   AI_PROVIDER=gemini
   GEMINI_API_KEY=<your key>
   GEMINI_MODEL=gemini-3.5-flash-lite
   AI_TIMEOUT_MS=10000
   ```

3. Start the API (`npm run dev` in `src/server`), log in as a Member and open the chat widget. Answers from the model have `mode: LLM`.

With no key, or `AI_PROVIDER=none`, every answer is `FALLBACK` (keyword matching on the same SQL data). Tests never need a key: `npm test` uses a mocked provider.

**How an answer is made**

| Step | Behaviour |
| --- | --- |
| Input guardrails | Prompt injection, other members' data, data changes and medical, legal or financial advice are refused before the model or the data is used (`isRefused: true`). |
| Model | `assistant.llm.js` calls Gemini `generateContent` with the system prompt of the Guardrail Document, the conversation and the three read-only tools `search_faq`, `get_club_info`, `get_my_membership`. The server adds the member ID; the model never chooses it. Phone numbers, national IDs, e-mail addresses and trainer names are not sent. At most 3 tool rounds. |
| Output guardrails | A refusal sentence of the model gives `isRefused: true`. An answer without tool data, with a price, date or time not in the tool results, with private data or with prompt text is replaced by the FALLBACK answer. |
| Failure | A timeout (`AI_TIMEOUT_MS` per call, 2 s more for the request), quota (429) or provider error gives HTTP 200 with `mode: FALLBACK`; personal values stay out of this general fallback. |
| Log | One line per answer: mode, latency, tokens, tool rounds, refusal and fallback reason. No message text or personal data. |

To compare another model, add a provider to `PROVIDERS` in `assistant.llm.js` and choose it with `AI_PROVIDER`.

## Authoritative references

- [Conceptual & Logical Design v1.2](../../../docs/analysis%20and%20design/FITLife_Conceptual_And_Logical_Design_v1.2.docx)
- [API Contract v1.2](../../../docs/analysis%20and%20design/FITLife_API_Contract_Specification_v1.2.docx)
- [SAD v1.1](../../../docs/analysis%20and%20design/FITLife_Software_Architecture_Document_v1.1.docx)
- [UCS v1.2 — UC 2.38 / 2.39](../../../docs/requirements/FITLife_Use_Case_Specification_v1.2.docx)
- [AI Assistant Prompt & Guardrail Document v1.0](../../../docs/analysis%20and%20design/FITLife_AI_Assistant_Prompt_and_Guardrail_Document_v1_0.docx)

## Run

The assistant runs in the Express API; there is no separate demo server any more (the Python FALLBACK demo of Sprint 3–4 was removed).

1. Build and seed `FITLifeDB`, then start the API (`npm start` in `src/server`), as in the [root README](../../../README.md#-getting-started).
2. Open http://localhost:3000, log in as the Member `hung.hoang@gmail.com` (seed password `abc123`).
3. Ask through the floating chat button (every Member page) or the **AI assistant** page.

Developer preview (mock session on `localhost`) answers with a local sample text and calls no API.

## Files and responsibilities

| File | Purpose |
| --- | --- |
| [assistant.routes.js](../src/modules/assistant/assistant.routes.js) | `POST /ai/chat`, `DELETE /ai/conversations/{id}`; Member role, validation, 10 questions a minute per account |
| [assistant.service.js](../src/modules/assistant/assistant.service.js) | Tools, refusals, FALLBACK answers and the in-memory conversations |
| [assistant.repository.js](../src/modules/assistant/assistant.repository.js) | SELECT-only SQL of the tools |
| [knowledge-base.json](../src/modules/assistant/knowledge-base.json) | Versioned FAQ entries with approval status |
| [chatMessage.js](../../client/js/components/chatMessage.js) | Client API calls, answer lines (mode, sources, refusal, suggested screen link) and error texts |
| [chatWidget.js](../../client/js/components/chatWidget.js) | Floating widget with eight VI/EN suggested questions |
| [member/assistant.js](../../client/js/pages/member/assistant.js) | Full-page assistant with the member card |

## API

All paths are relative to `/api/v1`; Member role only, the member comes from the JWT.

| Method and path | Behaviour |
| --- | --- |
| `POST /ai/chat` | `{ message (1–500, not blank), language: vi \| en, conversationId? }` → `{ conversationId, answer, mode: LLM \| FALLBACK, sources, isRefused, suggestedScreen }` |
| `DELETE /ai/conversations/{conversationId}` | Deletes the own history; 204. Another member's or an expired conversation returns 404 |

Unknown or identity fields (`memberId`, …) return 422. More than 10 questions a minute return 429 with `Retry-After`. Conversations live 30 minutes in server memory and keep at most 20 messages; they are never stored in the database.

Sources name the data used, for example `faq:3`, `view:PACKAGE`, `view:PURCHASED_PACKAGE`; the chat shows them as readable labels. Requests to change data or read another member's data return 200 with `isRefused: true`; a change request also returns `suggestedScreen: "OPEN_BOOKINGS"`, shown as a link to *My schedule*.

## Tools

| Tool | Scope |
| --- | --- |
| `FaqSearchTool` | Approved promotions and registration guidance from the FAQ JSON |
| `ClubInfoTool` | Packages and products on sale, member tiers, branches with hours and amenities, the group class timetable of the next 14 days, the exercise library |
| `MyMembershipTool` | The signed-in member's packages, expiry, remaining sessions, points, tier and upcoming PT appointments |

The instructor of a class appears only in FALLBACK answers, because trainer names are not sent to the model.

A question with "today", "tomorrow", "this week" or "next week" gets only the classes of those days (a week is Monday to Sunday); the timetable covers the next 14 days.

The `EXERCISE` table has no muscle group. A question about the back, chest, shoulders, arms, abs or legs is matched with the exercise names of the list `MUSCLES` in `assistant.service.js`. When nothing matches, the answer says so and shows the whole library.

## Chat UI behaviour

| Situation | What the Member sees |
| --- | --- |
| Answer | The answer, "Chế độ: AI" or "Chế độ: Dự phòng", "Đã trả lời", and the sources |
| Refusal | The refusal text, "Yêu cầu bị từ chối" and, for a change request, the link to *My schedule* |
| Loading | Input, send, suggestions and *Clear conversation* disabled; "Đang chuẩn bị câu trả lời…" |
| 422 / 429 / 503 / network | A message in the chat (429 tells how many seconds to wait); the question goes back to the input |
| Expired conversation (404) | The question is sent again in a new conversation |
| *Clear conversation* | `DELETE /ai/conversations/{id}`, then a new conversation |

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Sample answer on every question | Leave Developer preview and log in through the normal form |
| "Bạn hỏi hơi nhanh…" | Wait the seconds shown (10 questions a minute) |
| "Không kết nối được máy chủ…" | Start the API, or check `localStorage['fitlife.apiBaseUrl']` |

See [TESTING.md](TESTING.md) for the tests and the browser checks.
