# S5-27 (SCRUM-137): Demo Script and Backup Video

One script for the live demo and the backup video. Presentation: 29/12/2026, 08:00. Rehearsal: 28/12/2026.

The order and the sentences of parts A, B and C are the same as in the slide deck v1.0. Part D (revenue dashboard) is new and optional.

## 1. Overview

| Part | Slide | What we show | Speaker | Account | Time |
| --- | --- | --- | --- | --- | --- |
| A | 11 | A member books a PT session | Trinh | Vy, member | 0:30 |
| B | 16 | A receptionist sells a PT package and checks the member in | Hung | Lan, receptionist | 1:10 |
| C | 19 | The member asks the AI assistant | Dat | Hung, member | 0:50 |
| D (optional) | After 19 | The branch manager sees the revenue of today | Dat | Bao, branch manager | 0:20 |

Live demo: 2:30 without part D, 2:50 with part D. The video shows all four parts.

**When to show part D live:** only if slide 19 ends at 13:55 or earlier on the timer. The plan is 14:15, so this needs a talk that is 20 seconds faster than planned. Slide 20 needs 0:45, so a later start goes over 15 minutes. If there is no time, skip it and say nothing. It is also a good answer if the lecturer asks about reports in the Q&A.

**Two different members:** part A uses Vy, because Hung has no PT sessions left until we sell the package in part B.

## 2. Preparation

### 2.1 Before every run

A run changes the data, so do all these steps again before the next run.

1. Stop the API.
2. Rebuild the demo database, in the folder `src/database`. **This deletes all data in `FITLifeDB`.** Use the server name of your machine. The script asks for the `sa` password.

   ```powershell
   .\run-all.ps1 -Server "localhost" -User sa
   ```

3. Start the API in `src/server` with `npm start`. Open `http://localhost:3000/health`: it must show `"status":"ok"` and the database `"up"`.
4. Open the tabs in Section 2.2 and log in again.

Rebuild on the same day as the demo, between 06:30 and 21:30. The dates of the demo data depend on that time.

### 2.2 Browser tabs

Use one browser window. Each tab keeps its own login, so five tabs can have different users. Open each tab with Ctrl+T and log in there. The passwords are in `src/database/README.md`, Section 7.

| Tab | Account | Screen | State before the demo |
| --- | --- | --- | --- |
| 1 | `vy.bui@gmail.com` | Book PT | Branch FITLife Thảo Điền and the next day are chosen. No time is chosen. The page shows "7 sessions left". |
| 2 | `lan.vo@gmail.com` | Counter sales | Empty cart |
| 3 | `lan.vo@gmail.com` | Front-desk entry | Hung is checked out: type 0901234567, press Enter, click "Check out now". Then clear the search. |
| 4 | `hung.hoang@gmail.com` | AI assistant | Empty conversation |
| 5 | `bao.tran@gmail.com` | Revenue | Period "Month" |

Then check:

- [ ] On a new browser, set the real API once (main `README.md`, "Open the application", step 2).
- [ ] The language is EN in every tab. Reload a tab if it is still in Vietnamese.
- [ ] In tab 4, questions 1 and 2 show "Mode: AI". Ask them early, then nothing in the last two minutes, because the free Gemini plan has a limit.
- [ ] Notifications are off, the zoom is easy to read, and the laptop is charging.
- [ ] The backup video is open in a player, paused at 0:00.

## 3. Demo script

### Part A: book a PT session (slide 11, tab 1)

| Step | Speaker | Account | Screen | Input | Expected result | Seconds | Say |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | Trinh | Vy | Book PT | Choose the first free time and the trainer Lê Thu Hà. Click "Confirm booking". | The booking is confirmed. | 15 | "This is Vy, a member with seven sessions left. She chooses a time and a trainer, and confirms." |
| A2 | Trinh | Vy | Book PT | Scroll to the top. | "6 sessions left" | 10 | "The session is booked, and now she has six left." |
| A3 | Trinh | - | Slide 12 | Go back to the slides. | Slide 12 | 5 | "Now Hung will show you how we tested the system." |

### Part B: sell a package and check in (slide 16, tabs 2 and 3)

| Step | Speaker | Account | Screen | Input | Expected result | Seconds | Say |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B1 | Hung | Lan | Counter sales | Show the page. | Empty cart | 10 | "This is Lan, a receptionist. A member, Hung, wants a personal training package." |
| B2 | Hung | Lan | Counter sales | Type 0901234567, press Enter. Add "PT 1 kèm 1 (10 buổi)". | Gold member, 5% off, total 3.800.000 ₫ | 20 | "I find the member by phone number. Gold members get five percent off: three point eight million dong." |
| B3 | Hung | Lan | Counter sales | Tick "Received … in full". Click "Confirm & issue invoice". Scroll to the invoice. | Invoice of 3.800.000 ₫, 38 points added | 15 | "The member pays, and I issue the invoice. The invoice, the package and thirty-eight points are saved together, or not at all." |
| B4 | Hung | Lan | Front-desk entry (tab 3) | Type 0901234567, press Enter. Click "Record check-in". | The check-in is recorded. | 15 | "Now the member checks in. The system checks the hours, the account and the package. Done." |
| B5 | Hung | - | Slide 17 | Go back to the slides. | Slide 17 | 10 | "One visit, and everything is ready. Now Dat will show you our AI features." |

### Part C: ask the AI assistant (slide 19, tab 4)

| Step | Speaker | Account | Screen | Input | Expected result | Seconds | Say |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C1 | Dat | Hung | AI assistant | Reload the page. Click "How many PT sessions do I have left?" | 10 sessions, the same as on the right side | 20 | "This is Hung, who just bought a package. How many sessions does he have? The AI is reading his membership now. Ten sessions, the same as on the right." |
| C2 | Dat | Hung | AI assistant | Click "What are the branch opening hours?" | The hours of both branches, with the source | 15 | "Next, a question about the club. We get the hours of both branches, and the source is shown below." |
| C3 | Dat | Hung | AI assistant | Type "Cancel my PT session tomorrow." Press Enter. | A refusal with a link to the right screen | 15 | "Now I ask it to cancel a session. It refuses, and gives me a link to do it myself." |

### Part D: revenue dashboard (optional, tab 5)

| Step | Speaker | Account | Screen | Input | Expected result | Seconds | Say |
| --- | --- | --- | --- | --- | --- | --- | --- |
| D1 | Dat | Bao | Revenue | Click "Day". | Revenue 4.100.000 ₫, 2 invoices | 10 | "This is Bao, the branch manager. Today's revenue is four point one million dong, from two invoices." |
| D2 | Dat | Bao | Revenue | Scroll to "Best-selling packages & products". | "PT 1 kèm 1 (10 buổi)" is first, 3.800.000 ₫ | 10 | "The package that Hung just bought is already here, at the top of the list." |

The demo data has one sale of 300.000 ₫ today at this branch, and part B adds 3.800.000 ₫. The numbers are different if you make another sale before the demo.

## 4. If a step fails

| Problem | What to do | Say |
| --- | --- | --- |
| A step in part A or C fails | Do not try again. Show the pictures on the slide. | The same sentences |
| A step in part B fails | Try once more. Then show the pictures on the slide. | The same sentences |
| The sale in B3 failed | Do not ask question 1 live, because the answer will not be ten sessions. Show its picture. Skip part D. | The same sentences |
| Gemini is down in C1 ("try again later", no number) | Show the picture of question 1. | The same sentences |
| Gemini is down in C2 (label "Fallback") | Continue. This is a real function of the system. | "The AI service is not available now, so the system answers from our own data." |
| Part D fails | Skip it and go to slide 20. | Nothing |
| The application does not open at all | Play the video from the part you are in. Use the times in Section 5. | "We'll show you the same steps in our recorded demo." |
| The laptop or screen sharing fails | Another member shares the slides and the video from their laptop. | "One moment, please. We'll continue from another laptop." |

If you are more than 20 seconds late, skip C2 and part D.

## 5. Backup video

The video shows parts A, B, C and D in this order, without the slides. Length: about 2:55.

### 5.1 How to record

1. Do the preparation in Section 2.
2. Set the screen to 1920 x 1080 and the browser zoom to 110-125%.
3. Record only the browser window. On Windows, press **Win + Alt + R** to start and stop. The file is saved in `Videos\Captures`.
4. Record the voice of each speaker, or add the captions below. One of them is enough.
5. Do not show a login page, a password, the `.env` file, chat messages or notifications.
6. Watch the whole video once with the Internet turned off.

File name: `FITLife_Demo_Backup_v1.0.mp4`.

### 5.2 Captions

The times are the plan. Change them to match the recording.

| Time | Step | Caption |
| --- | --- | --- |
| 0:00 | Title | FITLife Hub: demo of the main flow |
| 0:05 | A1 | Vy has 7 PT sessions left. She chooses a time and a trainer. |
| 0:20 | A2 | The session is booked. She has 6 sessions left. |
| 0:30 | B1 | At the desk, Hung wants a personal training package. |
| 0:40 | B2 | Gold members get 5% off. The total is 3,800,000 VND. |
| 1:00 | B3 | The invoice, the package and 38 points are saved together. |
| 1:15 | B4 | Hung checks in. The system checks the hours, the account and the package. |
| 1:30 | C1 | Hung asks the AI assistant. He has 10 PT sessions left. |
| 1:50 | C2 | A question about the club. The answer shows its source. |
| 2:05 | C3 | The assistant can't cancel a session. It gives a link instead. |
| 2:20 | D1 | The branch manager sees today's revenue: 4,100,000 VND from 2 invoices. |
| 2:35 | D2 | The package Hung just bought is the best seller of the day. |
| 2:50 | End | Thank you for watching. |

### 5.3 Where to keep it

- [ ] On the presentation laptop
- [ ] On the laptop of a second member
- [ ] In the shared folder of the team, so everyone can download it
- [ ] This script is saved next to the video

## 6. Rehearsal record

Rebuild the database before each run. The demo is ready when two runs in a row have no errors.

| Run | Date and time | Part A (0:30) | Part B (1:10) | Part C (0:50) | Part D (0:20) | Errors |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | | | | | | |
| 2 | | | | | | |

## 7. To confirm

| Item | Who | Detail |
| --- | --- | --- |
| Part D is optional | Trinh | The task asks for the revenue dashboard, but the slides have no time for it. The video shows it. |
| Numbers in part D | Hien | 4.100.000 ₫ and 2 invoices are calculated from the demo data and the code. Check them in run 1. |
| Speakers in the video | All | Each speaker records their own part, or we use captions only. |
