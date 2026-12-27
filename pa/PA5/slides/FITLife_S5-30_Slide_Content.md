# S5-30 (SCRUM-136): Slide Content and Speaker Notes, Slides 17-20

Speaker: Pham Tan Dat. Time: 3:00. Previous speaker: Hung (slide 16). After slide 20: questions.

Checked against the code on `dev` and a live run with Gemini on 27/12/2026.

## 1. Changes for Trinh

Everything that is not in this table stays as it is in the deck v0.2.

| Slide | Old text | New text | Why / source |
| --- | --- | --- | --- |
| 17 | Fast and low cost | A light model is enough | We did not compare the speed or price of models |
| 18 | compares prices, dates and times | compares prices, dates and session counts | The code also checks session counts |
| 18 | approved FAQ answers | promotions, how to register | The approved FAQ has only these two topics |
| 18 | Not allowed: a clear refusal and the right screen | Not allowed: a clear refusal | Only booking changes get a link to a screen |
| 18 | Too slow or failed: fallback within 12 seconds | Gemini is down: club questions still work | Personal questions get a "try again later" message |
| 18 | Answer does not match: fallback from approved data | Answer does not match: a safe answer instead | Easier to understand |
| 19 | Old screenshot | Two new pictures in the folder `S5-30` | Current demo data |
| 20 | Booking in one transaction | No double booking | Easier to understand |
| 20 | Medium and low defects open | A few defects still open | The 47 manual defects are closed. Only a few from the automated tests are open |
| 20 | One API instance runs the jobs | Runs on one server | Easier to understand |

## 2. Content and speaker notes

### Slide 17: AI assistant (0:35)

**Message line:** It answers questions, and it never changes any data

| UC 2.38: Ask about the club | UC 2.39: Ask about my membership |
| --- | --- |
| Packages, products and prices | Package and expiry date |
| Branches, hours and amenities | PT sessions left, next session |
| Classes, tiers and exercises | Points and member tier |

| Why Gemini Flash-Lite | Text |
| --- | --- |
| Function calling | It answers from our tools, not from memory. |
| A light model is enough | Short questions do not need a large model. |
| Easy to replace | Only one file talks to the model. |

**Say:**

> Thank you, Hung. Members often ask the same questions, so we built an AI assistant. You can ask about the club, like prices and opening hours. You can also ask about your own membership, like how many sessions you have left. We chose Gemini Flash-Lite because it can call our own functions, and a light model is enough for short questions. It is also easy to replace later.

**Source:** UCS v1.3, UC 2.38 and 2.39; `src/server/src/modules/assistant`.

### Slide 18: How the assistant works (0:50)

**Message line:** Every answer passes a check before and after the model

| Step | Name | Text |
| --- | --- | --- |
| 1 | Question | from a logged-in member |
| 2 | Input check | refuses changes and other people's data |
| 3 | Gemini | chooses a tool, at most 3 rounds |
| 4 | Output check | compares prices, dates and session counts |
| 5 | Answer | with its source |

| Three read-only tools | Text |
| --- | --- |
| `search_faq` | promotions, how to register |
| `get_club_info` | packages, branches, classes |
| `get_my_membership` | only the logged-in member |

**When something goes wrong:**

- Not allowed: a clear refusal
- Gemini is down: club questions still work
- Answer does not match: a safe answer instead

**Say:**

> Here is how it works. First, our server checks the question. If you ask to change something, or ask about another member, it stops here. Then Gemini picks one of three tools. These tools can only read data, and they only read your own membership. After that, the server checks the answer. If a price, a date or a number of sessions does not match our data, we don't show it. And if Gemini is down, you can still ask about the club.

**Source:** AI Prompt and Guardrail Document v1.0; `assistant.service.js`.

### Slide 19: Demo, ask the assistant (0:50)

**Message line:** Three questions: personal data, club information and a refusal

| Question | Text | Picture |
| --- | --- | --- |
| How many PT sessions do I have left? | Personal answer from the member's own package | `slide19_1_personal.png` |
| What are the branch opening hours? | Club answer with its source | `slide19_2_club-and-refusal.png` |
| Cancel my PT session tomorrow. | Refused, with a link to the right screen | `slide19_2_club-and-refusal.png` |

![Question 1](S5-30/slide19_1_personal.png)

![Questions 2 and 3](S5-30/slide19_2_club-and-refusal.png)

**Before the presentation:**

1. Log in as the member `hung.hoang@gmail.com` in a new tab, switch to EN and open AI assistant.
2. Try the questions early. Questions 1 and 2 must show "Mode: AI".
3. Do not ask anything in the last two minutes, because the free Gemini plan has a limit.

**Script:**

| Time | Action | Say |
| --- | --- | --- |
| 0:20 | Reload the page, click question 1 | "This is Hung, who just bought a package. How many sessions does he have? The AI is reading his membership now. Ten sessions, the same as on the right." |
| 0:15 | Click question 2 | "Next, a question about the club. We get the hours of both branches, and the source is shown below." |
| 0:15 | Type question 3, press Enter | "Now I ask it to cancel a session. It refuses, and gives me a link to do it myself." |

If a step fails, do not try again. Show the two pictures and say the same text.

**Source:** live run on 27/12 with fresh demo data, after selling the package "PT 1 kèm 1 (10 buổi)" to this member.

### Slide 20: Conclusion (0:45)

**Message line:** One system now runs the daily work of a gym chain

| Delivered | Limitations | Next steps |
| --- | --- | --- |
| 54 use cases for six roles | Payment only at the desk | Online purchase |
| No double booking | A few defects still open | Member self-registration |
| A read-only AI assistant | Runs on one server | Read-only database login for AI |

**Bottom line:** Thank you. Questions?

**Say:**

> To sum up, we delivered fifty-four use cases for six roles, all in one system. A trainer can't be booked twice, and the AI assistant can only read data. There are still some limits. Members pay at the desk, a few defects are still open, and the system runs on one server. Next, we want to add online purchase and online sign-up, and give the AI its own read-only database login. Thank you for listening. We're happy to take your questions.

**Source:** SDP v1.2, Sections 2.1 and 2.2; slide content S5-35 (defects).

## 3. Likely questions

| Question | Short answer |
| --- | --- |
| Did you compare different models? | No. We chose Flash-Lite because it can call our functions and our questions are short. |
| Did you train the AI? | No. We use Gemini. We built the tools, the checks and the fallback. |
| Can the AI change data? | No. It has no tool that writes data. |
| Can I see another member's data? | No. The server takes the member from the login, not from the question. |
| Can the AI be wrong? | Yes. We check the numbers, but not every word. |
| What data goes to Google? | The question and the member's package, sessions, points and tier. The member's name, phone numbers and emails are removed. |
| What if Gemini is slow? | We wait 12 seconds at most. Then club questions get a fallback answer, and personal questions get "try again later". |

## 4. To confirm

| Item | Who | Detail |
| --- | --- | --- |
| Next steps on slide 20 | Trinh | The three next steps must be agreed by the team. |
| Order of the demos | Hung | The PT package must be sold on slide 16 first. Then question 1 answers 10 sessions. |
