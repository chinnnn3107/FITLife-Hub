# S5-28 (SCRUM-133): Slide Content and Speaker Notes, Slides 1-7

Speaker: Tran Le Thu Hien. Time: 4:00. Next speaker: Trinh (slide 8).

Checked against Vision Document v1.2 and Use-Case Specification (UCS) v1.3. The draft deck v0.2 used Vision v1.1 and UCS v1.2.

## 1. Changes for Trinh

Everything that is not in this table stays as it is in the deck v0.2.

| Slide | Old text | New text | Why / source |
| --- | --- | --- | --- |
| 3 | Two members, one hour | A 2-hour wait to hear "slot is full" | Interview, Member 2 |
| 3 | Worst from 5 to 8 pm | A 10-minute wait at a second branch | Interview, Member 2 |
| 3 | No shared record | 42 or 40 sessions? 3 hours to find out | Interview, Manager |
| 3 | No live view of the chain | Half a day every week | Interview, Manager |
| 3 | Who feels it: members, trainers, receptionists, branch managers and the owner of the chain. | Who feels it: visitors, members, trainers, instructors, receptionists, branch managers and admins. | Vision 2.1, "affects" |
| 4 | For gyms with one or many branches | For gym operators, staff, members and visitors | Vision 2.2, "For" |
| 4 | that lose time to manual scheduling, slow check-in and separate branch records | who struggle with manual scheduling, slow check-in, separate branch records and repeated questions | Vision 2.2, "Who" |
| 5 | Branch Manager: Manages staff, schedules, stock and branch revenue | Branch Manager: Plans shifts and group sessions, manages stock, views branch revenue | Only the Admin manages employee profiles (UC 2.25) |
| 5 | Admin: Sets up branches, tiers and time slots for the chain | Admin: Sets up branches, employees, packages and prices for the chain | Vision 3.2 |
| 6 | PT booking and group classes are the largest areas | Members do the most by themselves; the Admin covers the whole chain | The task asks for use cases grouped by actor |
| 6 | Bar chart: use cases per functional area | Bar chart: use cases per actor (data in Section 2, slide 6) | Same |
| 6 | 197 basic and alternative flows to test | 3 use cases run by the system, with no user | UCS v1.3 has 199 flows, see Section 4 |
| 7 | Performance: Target: checkout under 1 second at peak hours | Performance: Target: check-in and slot checks within seconds at peak hours | Vision 6 names check-in and slot checks, not checkout |
| 7 | Performance: One API process, indexes, connection pool | Performance: Indexed lookups, connection pool, one API process | Same facts, most important first |
| 7 | Usability: Phone and desktop, Vietnamese and English | Usability: Phone and desktop, modern browsers, Vietnamese and English | Vision 6, Platform and Usability |
| 7 | Availability: An answer even when the AI provider fails | Availability: Club questions are answered even when the AI provider fails | UC 2.38, alternative flow 3: personal questions get a "try again later" message |

Please also update the SOURCE line in the notes of slides 1 and 3-7: Vision Document **v1.2**, UCS **v1.3**.

## 2. Content and speaker notes

### Slide 1: Cover (0:15)

**On the slide:** no change. Two items to confirm are in Section 4.

**Say:**

> Good morning, everyone. We're Group 07, and today we'd like to show you FITLife Hub, a web system for running a chain of gyms. I'll start with our team and the problem we wanted to solve.

### Slide 2: Group members (0:30)

**On the slide:** no change. The numbers 13 + 14 + 14 + 13 = 54 match the module ownership in SDP v1.2.

**Say:**

> There are four of us, and we all worked as full-stack developers, so each person built and tested their own part of the system. On top of that, Trinh is our project manager, I'm the business analyst, Hung is in charge of the UI and testing, and Dat is in charge of the AI and analytics.

### Slide 3: Problem statement (0:40)

**Message line:** Gyms still run on paper, spreadsheets and chat messages

| No. | Title | Text | Evidence line |
| --- | --- | --- | --- |
| 01 | Double-booked trainers | PT sessions are arranged in chat apps or a paper logbook. | A 2-hour wait to hear "slot is full" |
| 02 | Queues at the desk | Staff check each membership in a spreadsheet at peak hours. | A 10-minute wait at a second branch |
| 03 | Disputed sessions | Members and trainers count the remaining sessions differently. | 42 or 40 sessions? 3 hours to find out |
| 04 | Late revenue | Managers add up the numbers of every branch by hand. | Half a day every week |

**Bottom line:** Who feels it: visitors, members, trainers, instructors, receptionists, branch managers and admins.

**Say:**

> Before we built anything, we talked to five people who train or work in a gym. Trainers take bookings on Zalo, so sometimes two people end up with the same hour. When the gym is busy, members have to queue while the staff check a spreadsheet. A manager also told us that one week, the trainer had 42 sessions written down, but the front desk only had 40, and it took three hours to find the missing two. And every week, that manager spends half a day just putting the files from each branch together.

**Source:** Vision v1.2, Section 2.1; interview records of the Manager, Member 1, Member 2, PT and Receptionist.

### Slide 4: Product position (0:40)

**Message line:** One role-based system replaces the disconnected tools

| Today | With FITLife Hub |
| --- | --- |
| Spreadsheets, paper and chat apps | One web system, access by role |
| Trainer hours agreed by message | A booked slot cannot be taken twice |
| Membership checked by hand | Check-in by QR code or phone number |
| Each branch keeps its own records | Members and revenue in one database |
| Staff repeat the same answers | A read-only AI assistant answers FAQs |

**Bottom line:** For gym operators, staff, members and visitors who struggle with manual scheduling, slow check-in, separate branch records and repeated questions

**Say:**

> That's why we built FITLife Hub. Instead of Excel, paper and chat apps, gym operators, staff, members and visitors all use one website. Once someone books a slot, nobody else can take it. When members arrive, they just show a QR code or give their phone number. All the branches share the same data, so nobody has to call another branch to check a membership. And if members have a common question, they can ask our AI assistant, which can read data but never change it.

**Source:** Vision v1.2, Section 2.2.

### Slide 5: Users and market (0:35)

**Message line:** Six roles work in the same system every day

| Role | Text |
| --- | --- |
| Member | Books trainers and classes, follows packages and progress |
| Receptionist | Checks members in, sells packages, issues invoices |
| Personal Trainer | Runs booked sessions and uploads training plans |
| Instructor | Teaches group classes and confirms sessions |
| Branch Manager | Plans shifts and group sessions, manages stock, views branch revenue |
| Admin | Sets up branches, employees, packages and prices for the chain |

**Figures:** 6 roles, plus visitors who browse without an account. 2 to 6+ branches in the chains we design for; single gyms fit too. 5 interviews: 2 members, 1 trainer, 1 receptionist, 1 manager.

**Say:**

> The system works for a single gym, but also for a chain with several branches. There are six roles. Members book sessions and keep track of their progress, receptionists work at the front desk, and trainers and instructors run the sessions. Each branch has a manager, and the admin looks after the whole chain. And if you don't have an account, you can still look at the branches and packages.

**Source:** Vision v1.2, Sections 3.1 and 3.2. There is no market figure, because we have no source for one.

### Slide 6: Use-case model (0:40)

**Message line:** Members do the most by themselves; the Admin covers the whole chain

**Chart:** horizontal bars, use cases per actor

| Actor | Use cases | Main work |
| --- | ---: | --- |
| Admin | 29 | Branches, employees, packages, prices, reports |
| Member | 21 | Booking, classes, progress, AI assistant |
| Receptionist | 18 | Check-in, sales, invoices, measurements |
| Branch Manager | 17 | Shifts, group sessions, stock, analytics |
| Personal Trainer | 10 | Sessions, training plans, ratings |
| Instructor | 5 | Group sessions |
| System (Scheduler) | 3 | Automatic check-out, yearly loyalty close, freed-slot email |
| Visitor | 2 | Branches, packages and products |

**Under the chart (11 pt):** One use case can have several actors, so the bars add up to more than 54.

**Figures:** 54 use cases. 13 functional areas, one diagram each. 3 use cases run by the system, with no user.

**Say:**

> Altogether we have 54 use cases, and this chart shows how many each role has. Members have 21, because they can do a lot on their own, like booking a trainer or joining a class. The admin has the most, 29, because the admin can also do everything a branch manager can. The numbers add up to more than 54 because some use cases are shared. There are also three that the system runs by itself. For example, it checks everyone out at closing time.

**How the numbers were counted:** the "Actors" row of each use case in UCS v1.3. The Admin is named in 26 use cases and inherits 3 more from the Branch Manager (UC 2.14, 2.26 and 2.44), as UCS Section 1 says. The AI/LLM Service supports UC 2.38 and 2.39 and is left out of the chart.

**Backup slide, if wanted:** UCS v1.3, Figure 3 (PT Booking & Booking Requests). It shows two «extend» relationships and the scheduler.

**Source:** UCS v1.3, Sections 1 and 2.

### Slide 7: Non-functional requirements (0:40)

**Message line:** Each requirement has a concrete answer in the design

| Quality | Requirement | How FITLife Hub meets it |
| --- | --- | --- |
| Performance | Target: check-in and slot checks within seconds at peak hours | Indexed lookups, connection pool, one API process |
| Security | Each role sees only its own data and branch | Login token, role checks, bcrypt, rate limits |
| Data consistency | No double booking, no negative session count | One transaction, constraints and triggers |
| Usability | Phone and desktop, modern browsers, Vietnamese and English | Responsive pages, one language switch |
| Availability | Club questions are answered even when the AI provider fails | Fallback answers from the same approved data |

**Say:**

> Besides the features, there are a few things we really cared about. Our target is for check-in to take only seconds, even when the gym is busy. People should only see the data they're allowed to see, and a booking either goes through completely or doesn't happen at all. We also wanted it to work well on phones and computers, in both Vietnamese and English. And if the AI service goes down, members can still ask about the club. Now I'll hand over to Trinh, who will show you how we built it.

**Source:** Vision v1.2, Section 6 (performance, security, consistency, usability); SAD v1.1, architectural goals (language, rate limits, AI fallback); UCS v1.3, UC 2.38.

## 3. Likely questions

| Question | Short answer |
| --- | --- |
| Why does the Admin have the most use cases? | The Admin inherits every Branch Manager use case. 26 name the Admin directly, and 3 are inherited. |
| Did you measure the performance? | No. "Within seconds" is a target from the Vision Document. We designed for it with indexes and a connection pool, but we did not run a load test. |
| What happens when two members book the same slot at the same time? | The booking runs in one serializable transaction. One member gets the slot. The other gets an error, and no session is deducted. |
| What happens when no trainer is free? | The member records a booking request. When a slot becomes free, the scheduler emails every member with a matching request. It does not book for them. |
| What happens when someone misses a PT session? | If the member is absent, the receptionist records NoShow and the session is lost. If the trainer is absent, the appointment is cancelled and the session is returned. |
| Can members pay online? | No. Payment is confirmed at the counter by cash, VNPay or card. Online checkout and refunds are out of scope. |
| Why not buy an existing gym system? | They charge a fee for each branch and are often too complex for members. Free booking tools do not know the package, so a member with no sessions left can still book. |
| Did you interview every role? | No. We interviewed members, a trainer, a receptionist and a manager. The needs of instructors and visitors come from our analysis and still need to be validated. |
| How did the number of use cases change? | Version 1.0 had 50, version 1.1 had 41, and version 1.2 has 54. We removed features outside the scope, then added group classes, booking requests, training plans, measurements, the exercise library and Spa visits. |
| Give an example of an «extend» relationship. | "Create or close PT booking request" extends "Book PT session". It only happens when no trainer is free. |

## 4. To confirm

| Item | Who | Detail |
| --- | --- | --- |
| Title of Ho Tuan Thanh | Trinh | Slide 1 and the UCS say M.Sc.; Vision v1.2 says Ph.D. Use one title in every document. |
| Date and room | Trinh | PA5 says 8:00 on 29/12/2026, tentative. |
| Number of features on slide 15 | Hung | The mapping file has 197 features. UCS v1.3 has 199 flows (54 basic + 145 alternative). Alternative flows 4 and 5 of UC 2.38 are missing in the mapping file. |
