# S5-31 (SCRUM-141): Q&A Question Bank

For the Q&A after the presentation (up to 10 minutes) and the individual oral exam. Presentation: 29/12/2026, 08:00. Rehearsal: 28/12/2026.

Status: **draft for team review.** Each member must check the answers in their own module (Section 11) and say them in their own words.

Sources: presentation deck v1.0, Test Report v1.1, Automated Testing Report v1.0, Vision v1.2, UCS v1.3, SDP v1.2, SAD v1.1, and the source code on `dev` (27/12/2026).

## 1. How to use this document

- The **main** speaker answers first. If a row names a different speaker from the table in Section 2, follow the row. The **backup** answers if the main speaker is stuck or absent.
- In the oral exam there is no backup. Everyone reads the whole document, not only their own part.
- Answer in one or two sentences, then stop. Give details only if the lecturer asks.
- **[H]** marks a hard question. Practise these aloud.

If you do not know the answer, do not guess. Say one of these:

- "I didn't build that part, but I know the main idea: ..."
- "We didn't measure that, so I can't give you a number."
- "That is a limitation of our current version. We would fix it by ..."

## 2. Speakers for each topic

| Topic | Section | Main | Backup |
| --- | --- | --- | --- |
| Requirements | 3 | Hien | Trinh |
| Project management | 4 | Trinh | Hien |
| Architecture | 5 | Trinh | Dat |
| Database and concurrency | 6 | Trinh | Dat |
| Security and privacy | 7 | Hien | Dat |
| Source code | 8 | Dat | Trinh |
| Test results | 9 | Hung | Dat |
| AI features, limitations and next steps | 10 | Dat | Hung |
| Module: accounts, staff, salary, work schedules, check-in | 11.1 | Hien | Trinh |
| Module: PT booking, group sessions, training plans | 11.2 | Trinh | Dat |
| Module: branches, time slots, members, loyalty, body measurements | 11.3 | Hung | Hien |
| Module: packages, checkout, stock, reports, AI assistant | 11.4 | Dat | Hung |

### Numbers everyone must know

| Item | Number |
| --- | --- |
| Use cases / functional areas / user roles | 54 / 13 / 6, plus visitors |
| Interviews | 5: two members, one PT, one receptionist, one manager |
| Sprints / builds before the final release | 6 / 3 |
| Work items planned in Jira / merged pull requests | 119 / 130+ |
| Database | 27 tables, 20 triggers, 19 stored procedures |
| Manual test cases | 475, all pass after the re-tests; 93.1% of executed cases passed in the first run |
| Defects | 60 found, 55 closed, 5 open (2 medium, 3 low) |
| Unit tests | 2,648, all pass; 99.6% of server statements |
| System tests (Cypress) | 421 scenarios, 418 pass, 3 fail; 93.2% of server statements |
| Features with a passing system test | 194 of 197 (98.5%) |

## 3. Requirements

| No. | Question | Short answer | Main | Backup |
| --- | --- | --- | --- | --- |
| R1 | What problem does FITLife Hub solve? | Gym chains use spreadsheets, chat and paper. This causes double bookings, slow check-in and arguments about sessions left. We put the daily work in one system. | Hien | Trinh |
| R2 | How did you collect the requirements? | We interviewed five people: two members, one PT, one receptionist and one manager. Then we wrote the Vision document and the use cases. | Hien | Trinh |
| R3 | What is the best evidence from the interviews? | One member waited two hours to hear "the slot is full". The manager needed three hours to find out if a member had used 42 or 40 sessions. | Hien | Trinh |
| R4 [H] | Are five interviews enough? | It is a small sample, and we did not interview instructors or visitors. It was enough to find the main problems, but a real product would need more interviews. | Hien | Trinh |
| R5 | Who are the users? | Six roles: member, PT, instructor, receptionist, branch manager and admin. Visitors can also see public pages without logging in. | Hien | Trinh |
| R6 | Why does the number of use cases per role add up to more than 54? | One use case can have several actors. For example, a member and a PT can both cancel an appointment. | Hien | Trinh |
| R7 [H] | Why did the number of use cases change during the project? | We reviewed the list several times. It had 50 use cases, then 41, and finally 54. The final list is in the Use-Case Specification v1.3. | Hien | Trinh |
| R8 | What is out of scope? | Online payment, buying a package online, freezing a package, and trial booking. Members pay at the desk. | Hien | Trinh |
| R9 [H] | Can you prove the non-functional requirements? | We tested security rules, data consistency and the AI fallback. We did not run a load test, so check-in "within seconds at peak hours" is a target, not a measured result. | Hien | Trinh |

## 4. Project management

| No. | Question | Short answer | Main | Backup |
| --- | --- | --- | --- | --- |
| P1 | Why did you use both RUP and Scrum? | RUP gave us phases and documents. Scrum gave us short sprints and a working build to check. | Trinh | Hien |
| P2 | How did you divide the work? | Each member owns one group of modules, with 13 or 14 use cases. The owner is responsible for that part. We also helped each other, mostly with testing. | Trinh | Hien |
| P3 | How did you control the source code? | We worked on branches and merged with pull requests, more than 130 in total. About half were merged by another member. | Trinh | Hien |
| P4 [H] | Was every pull request reviewed by someone else? | No. When we counted, 71 of 133 were merged by another member. Next time we would make a review by another member required. | Trinh | Hien |
| P5 [H] | What was your biggest schedule problem? | Sprint 2: only 4 of 16 tasks were finished on time. We learned to plan smaller tasks and leave time for review. | Trinh | Hien |
| P6 | What did you do when a member was unavailable? | Hung was unavailable from 11 December, so the other three took over some of the tasks. We recorded the new owners in Jira. | Trinh | Hien |
| P7 | What would you do differently? | Start test automation earlier, add continuous integration, and leave more time between coding and testing. | Trinh | Hien |
| P8 | How did you use AI tools in the project? | We used them for drafts of code, tests and documents. A member had to check the result, and that member is responsible for it. | Trinh | Hien |

## 5. Architecture

| No. | Question | Short answer | Main | Backup |
| --- | --- | --- | --- | --- |
| A1 | Describe the architecture. | The browser calls a REST API written in Node.js and Express. The API is one application with separate modules, and it uses SQL Server. | Trinh | Dat |
| A2 [H] | Why a modular monolith and not microservices? | We are four people with one database. One application is easier to build and test, and a booking can stay in one transaction. | Trinh | Dat |
| A3 | What are the layers in a module? | Router, controller, service and repository. The service has the business rules, and the repository has the SQL. | Trinh | Dat |
| A4 | Why no React or Vue? | Our pages are forms and tables, so plain JavaScript modules are enough. There is also no build step. The cost is that we wrote our own small components. | Trinh | Dat |
| A5 | What happens when a member books a PT? | The browser sends the request with a token. The API checks the token, role and input. Then the service checks the rules and saves in one transaction. | Trinh | Dat |
| A6 | How do the automatic jobs run? | A scheduler inside the API runs them. It does check-out at closing time, freed-slot emails and the loyalty year change. | Trinh | Dat |
| A7 [H] | Can you run two API servers? | Not safely yet. The scheduler, the AI conversations, the freed-slot queue and the checkout retry keys are in one server's memory. We would move this data to the database or Redis first. | Trinh | Dat |
| A8 [H] | Is the system deployed? | No, it runs locally. Render and Azure SQL are our planned targets. | Trinh | Dat |

## 6. Database and concurrency

| No. | Question | Short answer | Main | Backup |
| --- | --- | --- | --- | --- |
| D1 | Why SQL Server and not a NoSQL database? | Our data has many relations, and bookings and invoices need transactions. A relational database is the natural choice. | Trinh | Dat |
| D2 [H] | Two members book the same PT slot at the same time. What happens? | Only one succeeds. The booking locks the PT's work schedule first, so the second request waits, then gets "slot taken". A unique index in the database is the last protection. | Trinh | Dat |
| D3 [H] | Why check rules in both the service and the database? | The service gives a clear error message. The database protects the data if two requests arrive together or the service has a bug. The cost is that some rules exist in two places. | Trinh | Dat |
| D4 [H] | What do you do about deadlocks? | We lock the work schedule first in every booking. If a deadlock still happens, the API retries once and then returns 503. We found this problem in testing and fixed it. | Trinh | Dat |
| D5 | What isolation level do you use? | SERIALIZABLE for PT booking, group registration and stock changes, because we read first and then write. It is safer, but requests may wait for each other. | Trinh | Dat |
| D6 | How do you stop a negative number of sessions? | A database trigger takes one session only if the result is not below zero. If it fails, the whole booking is cancelled. | Trinh | Dat |
| D7 | Why do you use triggers? | Some rules need more than one table, so a simple CHECK constraint cannot do them. Triggers also run for every write, not only from our API. | Trinh | Dat |
| D8 | Do you store values that can be calculated? | Mostly no. BMI, package end date and salary are calculated when needed. Remaining sessions is stored, and it changes in the same transaction. | Trinh | Dat |

## 7. Security and privacy

| No. | Question | Short answer | Main | Backup |
| --- | --- | --- | --- | --- |
| S1 | How do you store passwords? | We never store the password. We store a bcrypt hash, which has a salt and is slow to guess. | Hien | Dat |
| S2 | How does login work? | The server checks the password and returns a signed token for eight hours. The browser sends the token with each request. | Hien | Dat |
| S3 [H] | A token lasts eight hours. What if the account is disabled? | It stops at the next request, because the server reads the account again each time. The same happens after a password or role change. | Hien | Dat |
| S4 | How do you stop a branch manager from seeing another branch? | The server takes the branch from the logged-in account, not from the browser. Another branch gives error 403. | Hien | Dat |
| S5 | How do you prevent SQL injection and XSS? | User values go to SQL as parameters, never as SQL text. The pages show API data as text, not as HTML. | Hien | Dat |
| S6 [H] | Where is the token in the browser, and is that safe? | In `sessionStorage`, so it is removed when the tab closes. A script attack could read it, so we show data as text only. An HttpOnly cookie is an alternative, but it needs CSRF protection. | Hien | Dat |
| S7 | How do you stop password guessing? | Login allows ten requests per minute from one IP address. The error message is the same for a wrong email and a wrong password. | Hien | Dat |
| S8 [H] | What personal data do you store, and is it encrypted? | Name, phone, email, national ID, date of birth and body measurements. Only the password is hashed; the other fields are not encrypted by our application. Access is limited by role. Encryption is a next step. | Hien | Dat |
| S9 [H] | What data do you send to the AI provider? | The question, recent messages, and the member's own package, points and appointments if needed. Before sending, we remove the member's name, phone numbers, emails and ID numbers from the text. | Dat | Hien |

## 8. Source code

| No. | Question | Short answer | Main | Backup |
| --- | --- | --- | --- | --- |
| C1 | How is the code organised? | The server has one folder for each module. Each module has routes, a service and a repository. The client has shared components and one script for each page. | Dat | Trinh |
| C2 | Show us where a business rule is. | For PT booking, open `modules/booking/booking.service.js`, function `book`. The rules are checked there in order, inside one transaction. | Trinh | Dat |
| C3 | How do you validate input? | Each route has a Zod schema for the type, length and format. Wrong input gives error 422 with the field name. | Dat | Trinh |
| C4 | How do you handle errors? | The service throws an error with a code. One error handler turns it into JSON, with messages in Vietnamese and English. | Dat | Trinh |
| C5 | How do you keep secrets out of GitHub? | Passwords and API keys are in a local `.env` file, which Git ignores. The server checks the settings when it starts. | Dat | Trinh |
| C6 [H] | Which part of the code is the most difficult? | PT booking, because it checks many rules and two people can book together. We keep all steps in one transaction and test that case. | Trinh | Dat |
| C7 [H] | What technical debt do you have? | Some screens read only the first 100 rows. Old training plan files stay on disk. We marked known shortcuts with comments in the code. | Dat | Trinh |
| C8 [H] | Did AI write your code? | AI helped with drafts, but we reviewed and tested the code. Each of us can explain our own module. | Dat | Trinh |

## 9. Test results

| No. | Question | Short answer | Main | Backup |
| --- | --- | --- | --- | --- |
| T1 | How did you test the system? | At three levels: 475 manual test cases, 2,648 unit tests and 421 system scenarios in a real browser. | Hung | Dat |
| T2 [H] | Your first run was 93.1% and the target was 95%. Why? | 366 of 393 executed cases passed, so we missed the target. 27 cases failed because of defects. We fixed them, and all 475 cases pass after the re-tests. | Hung | Dat |
| T3 [H] | Three system tests fail. Why release it? | They show three known low-severity defects, and we did not hide them. For example, when a work shift has two mistakes, the two errors are checked in a different order than the test expects. | Hung | Dat |
| T4 | Which defects are still open? | Five, none high. Two screens load only the first 100 rows. The other three are a date format, the order of two checks, and a message shown too early. | Hung | Dat |
| T5 [H] | Does 99.6% coverage mean there are no bugs? | No. It means almost every server statement ran at least once. It does not prove that every rule is correct. | Hung | Dat |
| T6 | What is the testing agent? | It asks an AI model to write unit tests for one module, runs them and makes a report. It can repair a test once, but it may not make the checks weaker. | Hung | Dat |
| T7 [H] | Can you trust tests written by AI? | Not without review. The module owner checks them, and we also have manual tests and browser tests made from the use cases. | Hung | Dat |
| T8 | Which defect did automation find that manual testing missed? | The receptionist could not save a correction of a body measurement. Cypress found it, and we fixed it. | Hung | Dat |
| T9 [H] | What did you not test? | Load, real phones and tablets, and coverage of the browser code. We also do not check live AI answers automatically. | Hung | Dat |

## 10. AI features, limitations and next steps

| No. | Question | Short answer | Main | Backup |
| --- | --- | --- | --- | --- |
| I1 [H] | Why this model? | We use Gemini Flash-Lite. It can call our functions, and a light model is enough for short questions. We did not run a formal comparison with other models. | Dat | Hung |
| I2 | How does the assistant get correct data? | It does not answer from memory. It calls one of three read-only tools, and the server gives it the data from our database. | Dat | Hung |
| I3 [H] | What if the model invents a price? | The server compares prices, dates and session counts in the answer with our data. If they do not match, the member gets a safe answer instead. | Dat | Hung |
| I4 [H] | Can a user trick the assistant into showing another member's data? | The tool has no member ID input. The server takes the member from the login token, so the model cannot choose another person. | Dat | Hung |
| I5 | What happens when Gemini is down? | Questions about the club still get an answer from our data. For personal questions, we ask the member to try again later. | Dat | Hung |
| I6 [H] | Did you train the model or use RAG? | We did not train it. It gets facts through function calls. We do not use vector search, because our data is small and already in tables. | Dat | Hung |
| I7 [H] | What are the main limitations of the system? | Payment is only at the desk, the system runs on one server, there is no load test, and five defects are open. | Dat | Hung |
| I8 | What would you improve first? | Fix the five open defects and run a load test. Then add online purchase, member sign-up, and a read-only database login for the AI. | Dat | Hung |
| I9 [H] | What happens to server memory data after a restart? | AI conversations, waiting freed-slot emails and checkout retry keys are lost. Bookings and invoices are safe in the database. | Dat | Trinh |

## 11. Questions by module

### 11.1 Hien: accounts, staff, salary, work schedules, check-in

| No. | Question | Short answer | Main | Backup |
| --- | --- | --- | --- | --- |
| H1 | What does the system check at check-in? | Four things: the branch is open, the account is active, there is a valid package, and the member is not already checked in. | Hien | Trinh |
| H2 [H] | Two desks check in the same member at the same time. What happens? | Only one succeeds. A unique index allows one open check-in per member, so the other desk gets an error. | Hien | Trinh |
| H3 | What if a member forgets to check out? | A job checks every minute. When the branch closes, it closes the visit and uses the closing time as the check-out time. | Hien | Trinh |
| H4 [H] | Can someone use a photo of another member's QR code? | The code contains only the member number, so it is not a secret. The receptionist sees the member's name and must check the person. A code that changes every minute would be safer. | Hien | Trinh |
| H5 | How does "forgot password" work? | The user gets an email link that works once, for 30 minutes. The page shows the same message for every email, so nobody can find out who has an account. | Hien | Trinh |
| H6 | How do you calculate salary? | Base salary plus the commission of the PT sessions completed that month. It is calculated from the data and not stored. | Hien | Trinh |
| H7 [H] | The commission changes in the middle of the month. What happens to old sessions? | They do not change. Each completed session keeps a copy of the commission at that time. The base salary has no history, so an old report uses the new base salary. | Hien | Trinh |
| H8 | What happens when a PT leaves or moves to another branch? | One transaction cancels their future schedules and booked appointments and returns the sessions to the members. If the PT leaves, the account is also disabled. | Hien | Trinh |
| H9 | Who can be scheduled for a work shift? | Only receptionists and PTs. Instructors teach group sessions, so they do not have work shifts. | Hien | Trinh |
| H10 | Can an admin lock themselves out? | No. An admin cannot disable, terminate or change the role of their own account. | Hien | Trinh |

### 11.2 Trinh: PT booking, group sessions, training plans

| No. | Question | Short answer | Main | Backup |
| --- | --- | --- | --- | --- |
| N1 | What are the main rules for booking a PT? | The package must be valid with sessions left, and the PT must work at that time. A member can book one session a day and three a week. | Trinh | Dat |
| N2 | When does the member get the session back? | When the member or the PT cancels before the start, or when the PT is absent. If the member is absent, the session is lost. | Trinh | Dat |
| N3 | What if no PT is free? | The member sends a booking request. When a slot becomes free, we email the members who asked for it. The first person to book gets the slot. | Trinh | Dat |
| N4 [H] | Why not book the freed slot automatically? | The member may have other plans, and a booking uses one session. So we tell them, and they decide. | Trinh | Dat |
| N5 [H] | Two members want the last place in a group session. What happens? | We lock the session row before counting the places. The second member waits, then sees that the session is full. | Trinh | Dat |
| N6 | Can a member have a PT session and a group session at the same time? | No. The system checks both types and shows the activity that is already in that time slot. | Trinh | Dat |
| N7 | What happens when a group session is cancelled? | All registrations are cancelled too, and the members get an email. If the email fails, the cancellation is still saved. | Trinh | Dat |
| N8 | Who can read a training plan? | The member, a PT who teaches that member, and the admin. A branch manager cannot. The file is private and is sent only after this check. | Trinh | Dat |
| N9 | Why can a member book only one session before the training plan exists? | The first session is an assessment. The PT needs it to write the plan, and then the member can book more. | Trinh | Dat |
| N10 [H] | A user uploads a file that is not a real PDF. What happens? | We check the size, up to 10 MB, and the first bytes of the file. We do not scan for viruses, so that is a possible improvement. | Trinh | Dat |

### 11.3 Hung: branches, time slots, members, loyalty, body measurements

| No. | Question | Short answer | Main | Backup |
| --- | --- | --- | --- | --- |
| G1 | How do members earn points and discounts? | They get one point for every full 100,000 VND on an invoice. The points of the year decide the tier, and the tier gives a discount. | Hung | Hien |
| G2 | When does a member move up a tier? | As soon as the points are enough. The new discount starts with the next invoice, not the current one. | Hung | Hien |
| G3 | What happens on 1 January? | A job sets the tier from last year's points, then resets the points to zero. During the year, a tier can only go up. | Hung | Hien |
| G4 [H] | What if the server is off at that time? | The job also runs when the server starts, and running it twice changes nothing. A new invoice also applies the change for that member first. | Hung | Hien |
| G5 | How do you calculate the crowd level? | We compare open check-ins with the branch capacity. From 50% it is medium, from 80% it is high, and at 100% it is full. | Hung | Hien |
| G6 [H] | How accurate is the crowd level? | It depends on people checking out. If someone leaves without check-out, they are counted until the branch closes. | Hung | Hien |
| G7 | Why can't you delete a branch? | Invoices, check-ins and staff history point to it. Deleting it would damage old records and reports. | Hung | Hien |
| G8 | Can the admin change a time slot? | Only if nothing uses it. If a booking, group session or request uses the slot, the system refuses the change. | Hung | Hien |
| G9 | Which details can members change themselves? | Only the phone number and the email. Staff change the name, national ID, gender and date of birth. | Hung | Hien |
| G10 | How do body measurements work? | A receptionist records at most one per day and can correct it. BMI is calculated, not stored. A PT sees only members who have an appointment with them. | Hung | Hien |

### 11.4 Dat: packages, checkout, stock, reports, AI assistant

| No. | Question | Short answer | Main | Backup |
| --- | --- | --- | --- | --- |
| Q1 | What happens at checkout? | In one transaction, the server creates the invoice and package, reduces the stock and adds the points. If one step fails, nothing is saved. | Dat | Hung |
| Q2 [H] | The price changes while the receptionist is at checkout. What happens? | The server calculates the total again. If it is different from the total on the screen, it stops and asks the receptionist to check. | Dat | Hung |
| Q3 [H] | The receptionist clicks "Pay" twice. Are there two invoices? | No. Both requests have the same key, so the second gets the first result. The key is in memory for ten minutes, so a restart loses it. | Dat | Hung |
| Q4 | How do you stop selling more than the stock? | The database reduces the stock only if there is enough. If not, the whole sale is cancelled. | Dat | Hung |
| Q5 [H] | How do you correct a wrong invoice? | An invoice cannot be edited or deleted, so the history stays correct. Refunds are not in this version. A cancel or refund invoice is a possible next step. | Dat | Hung |
| Q6 | How do you calculate revenue? | From the invoices, after discounts. We do not type or store a separate total, so the report always matches the invoices. | Dat | Hung |
| Q7 | Who can see the reports? | A branch manager sees their own branch. The admin sees all branches and can compare them. A receptionist sees only today's revenue of their branch. | Dat | Hung |
| Q8 | How do you find members who may leave? | One report shows packages that end soon. Another shows members who have not visited for some time. The default is 30 days. It uses simple rules, not AI. | Dat | Hung |
| Q9 | Who can use the AI assistant? | Only logged-in members, with at most ten questions a minute. It can read data, but it cannot book, buy or change anything. | Dat | Hung |
| Q10 [H] | Is "read-only" guaranteed by the database? | Not yet. The three tools only read data, but they use the same database login as the API. A separate read-only login is our next step. | Dat | Hung |

## 12. Check before the rehearsal

- [ ] Each member has checked the answers in their own module and changed the words they would not say.
- [ ] The team has agreed on R7, P5, P7, P8, C8, T7, N4 and N9. These answers give opinions, reasons or ways of working that are not written in our documents.
- [ ] Hung has agreed to be named in P6. If not, say "one member was unavailable".
- [ ] Everyone uses the numbers in Section 2. The older notes (S5-35) have different numbers for defects, failed scenarios and features.
- [ ] New questions from the walkthrough (S5-41) are added here.
