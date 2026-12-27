# S5-29 (SCRUM-134): Slide Content and Speaker Notes, Slides 8-11

Speaker: Nguyen Thi Ngoc Trinh. Time: 4:00. Previous speaker: Hien (slide 7). Next speaker: Hung (slide 12).

Checked on 27/12/2026 against the code on `dev`, the Software Development Plan (SDP) v1.2, the Software Architecture Document (SAD) v1.2 and GitHub. The pictures come from a live run with fresh demo data.

## 1. Changes for the deck

Everything that is not in this table stays as it is in the deck v0.2. The pictures are in the folder [S5-29](S5-29/).

| Slide | Old text | New text | Why / source |
| --- | --- | --- | --- |
| 8 | 113: pull requests merged on GitHub | 130+: pull requests merged on GitHub | 133 on 27/12; "130+" stays correct until the presentation |
| 8 | Red tag: INTERIM, 18 DEC | Delete | The new number is in |
| 9 | Router: checks token and role | Router: checks token, role and input | The Zod checks are in the `*.routes.js` files |
| 9 | Controller: validates the request | Controller: calls the service, sends the reply | Same |
| 11 | 1. Check the package: valid on the date, sessions left | 1. Lock the time slot: a second booking has to wait | Order of the steps in `booking.service.js` |
| 11 | 2. Check the limits: 3 sessions a week, 1 a day | 2. Check the package: valid on the date, sessions left | Same |
| 11 | 3. Check the slot: trainer and member are both free | 3. Check the time: trainer and member are both free | Same |
| 11 | 4. Deduct one session: the count never goes below zero | 4. Check the limits: 3 sessions a week, 1 a day | Same |
| 11 | 5. Save the booking: commit, or undo every step | 5. Save and take one session: both, or nothing | The insert and the trigger that takes the session run together |
| 10, 11 | Time 0:50 and 1:10 | Time 0:45 and 1:15 | The demo on slide 11 needs 5 seconds more; the part is still 4:00 |
| 11 | Old picture | `slide11_1_choose-slot.png`, `slide11_2_booked.png` | Current screens and demo data |

## 2. Content and speaker notes

### Slide 8: Process and tracking (0:50)

**Message line:** no change (RUP phases set the direction, six Scrum sprints did the work)

| Phase | Sprint | Dates | Main result |
| --- | --- | --- | --- |
| Inception | 1 | 5 - 18 Oct | Interviews, vision, plan |
| Elaboration | 2 | 19 Oct - 1 Nov | Use cases, concept ERD |
| Elaboration | 3 | 2 - 15 Nov | Design, Build 1 |
| Construction | 4 | 16 - 29 Nov | Main features, Build 2 |
| Construction | 5 | 30 Nov - 13 Dec | AI and fixes, Build 3 |
| Transition | 6 | 14 - 29 Dec | Test automation, release |

**Figures:** 120 work items planned in Jira. 130+ pull requests merged on GitHub. 3 builds tested before the final release.

**Say:**

> Thank you, Hien. I'm Trinh, the project manager. We used RUP and Scrum together. RUP gave us four phases and the documents for each phase. Scrum gave us six sprints of about two weeks, from October to December.
>
> We planned one hundred and twenty work items in Jira. For the code, we worked on branches and merged them with pull requests, more than one hundred and thirty in total. At the end of sprints three, four and five, we had a build that we could run and test.

**Source:** SDP v1.2, Sections 4.1 and 4.2 (16 + 16 + 20 + 24 + 17 + 27 = 120 work items); GitHub, 133 merged pull requests on 27/12/2026.

### Slide 9: System architecture (1:10)

**Message line:** no change (Three tiers, and every feature uses the same four layers)

| Tier | Text |
| --- | --- |
| Web client | HTML5, CSS3 and JavaScript. Public pages and three portals: Member, Staff, Management |
| API application | Node.js and Express, four layers. Scheduled jobs run in the same process |
| SQL Server | 27 tables, 20 triggers, 19 stored procedures |
| Mail server | Password reset, freed slots |
| Google Gemini | AI assistant |

| Layer | What it does |
| --- | --- |
| Router | checks token, role and input |
| Controller | calls the service, sends the reply |
| Service | holds the business rules |
| Repository | runs the SQL |

**Say:**

> This is our architecture. It has three tiers. On the left is the web client, with the public pages and three portals, for members, staff and managers. The browser only talks to our API. It never touches the database.
>
> In the middle is the API. Every feature has the same four layers. The router checks who you are and what you send. The controller passes the request on. The service holds the business rules, and the repository runs the SQL. So when one of us opens another person's module, we already know where to look.
>
> On the right is SQL Server. It has twenty-seven tables, and triggers that check the most important rules again. We also use a mail server and Google Gemini. Each one is behind a single file, so it is easy to replace.

**Source:** SAD v1.2, Sections 4.1 to 4.5; `src/server/src/modules`; `src/database`.

### Slide 10: Technologies (0:45)

**Message line:** no change (We chose tools that all four members can read and review)

| Layer | Technology | Why we chose it |
| --- | --- | --- |
| Client | HTML5, CSS3, vanilla JavaScript | One responsive site, no build step, easy to review |
| Server | Node.js, Express 5, Zod, JWT | Same language as the client, many libraries |
| Database | Microsoft SQL Server | Strong transactions, triggers and constraints |
| AI | Google Gemini with function calling | Answers from our own data, read-only tools |
| Testing | node:test, c8, Cypress | One command, coverage for unit and system tests |
| Hosting (target) | Render and Azure SQL Database | Managed services, deployed from GitHub |

**Say:**

> When we chose the technologies, we had one rule: all four of us must be able to read the code. So we use JavaScript on both sides, and the client has no framework.
>
> We chose SQL Server because booking and checkout need strong transactions. Gemini can call our own functions, so it answers from our data. For testing, we use the Node test runner and Cypress. Today the system runs on our own computers. Our plan for hosting is Render and Azure.

**Source:** SAD v1.2, Table 2 and Section 5; `src/server/package.json`.

### Slide 11: One-transaction booking (1:15)

**Message line:** no change (A PT session is booked completely or not at all)

| Step | Name | Text |
| --- | --- | --- |
| 1 | Lock the time slot | a second booking has to wait |
| 2 | Check the package | valid on the date, sessions left |
| 3 | Check the time | trainer and member are both free |
| 4 | Check the limits | 3 sessions a week, 1 a day |
| 5 | Save and take one session | both, or nothing |

| Picture | Text |
| --- | --- |
| `slide11_1_choose-slot.png` | Before: a trainer and a time are chosen |
| `slide11_2_booked.png` | After: booked, 6 sessions left |

![Before: choose a trainer and a time](S5-29/slide11_1_choose-slot.png)

![After: the session is booked, 6 sessions left](S5-29/slide11_2_booked.png)

**Say:**

> Here is one important design decision. Imagine two members who want the same trainer at the same time, and they press Confirm in the same second. Only one of them can have it.
>
> So every booking is one transaction. First, we lock the time slot, so the second booking has to wait. Then we check the package, the time and the weekly limit. Finally, we save the booking and take one session. If any step fails, nothing is saved.

**Before the presentation:**

1. Reset the demo database on the same day, because the dates of the demo data depend on the reset day.
2. Log in as the member `vy.bui@gmail.com` (demo password: `src/database/README.md`, section 7) and switch to EN.
3. Open Book PT. Choose the branch FITLife Thảo Điền and the next day. Stop before you choose a time.
4. Check that the page shows "7 sessions left".

**Script:**

| Time | Action | Say |
| --- | --- | --- |
| 0:15 | Choose the first free time and the trainer Lê Thu Hà, click "Confirm booking" | "This is Vy, a member with seven sessions left. She chooses a time and a trainer, and confirms." |
| 0:10 | Scroll to the top, show "6 sessions left" | "The session is booked, and now she has six left." |
| 0:05 | Go to slide 12 | "Now Hung will show you how we tested the system." |

If a step fails, do not try again. Show the two pictures and say the same text.

**Source:** `booking.service.js`, function `book`; trigger `TR_PTAppointment_Rules`; live run on 27/12 with fresh demo data (7 to 6 sessions).

## 3. Likely questions

| Question | Short answer |
| --- | --- |
| Why both RUP and Scrum? | RUP gave us the phases and the documents of the course. Scrum gave us short sprints and a backlog. |
| Did you review every pull request? | Not with the review function of GitHub. About half of them (71 of 133) were merged by another member, and we tested each build at the end of the sprint. |
| What was the hardest part of managing the project? | In Sprint 2, only 4 of 16 tasks were done by their due date, because the business rules of all modules had to fit together. |
| Why not microservices? | We are four people with six sprints. One API is easier to run, and one transaction can cover many tables. |
| Why no framework like React? | There is no build step, and everyone can read every page. The cost is that we write more code by hand. |
| How do you stop a double booking? | The first booking locks the time slot. The second one waits, checks again, and gets the message "already booked". The database also has a unique rule for each slot. |
| Why do you lock the time slot first? | When we read the package first, two bookings could block each other. With the slot first, the second one only waits. |
| What if the server stops in the middle of a booking? | The transaction is not committed, so SQL Server undoes it. No session is lost. |
| How do you protect the data? | Login token, role check, hashed passwords with bcrypt and rate limits. |
| Is the system deployed? | Not yet. It runs on our own computers. Render and Azure SQL Database are the plan. |

## 4. To confirm

| Item | Who | Detail |
| --- | --- | --- |
| Number of slides | Hien | The task asks for 5 slides. This part has 4, because the team structure is on slide 2. |
| Place of the PT booking demo | Hien, Hung | It runs on slide 11 with the member Bùi Khánh Vy, as S5-35 suggests. It does not change the member of slides 16 and 19. |
| SDP v1.2 and SAD v1.2 | Trinh | They are on the branch of SCRUM-139 and not on `dev` yet. Merge them before the submission. |
| Hosting | Trinh | If the system is deployed before 29/12, change slide 10 and the last answer in Section 3. |
