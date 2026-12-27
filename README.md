# 🏋️ FITLife Hub - Full-Stack Fitness Center Management System

A responsive web application for a fitness center chain with several branches. It covers memberships and packages, personal trainer (PT) booking, group classes, check-in/out, counter checkout (POS) with invoices, retail inventory, loyalty tiers, staff and work schedules, reports, and a bounded AI FAQ assistant.

The target users are the staff and Members of gyms in Vietnam. The interface is therefore in **Vietnamese by default**, with English as an option (language switch in the top bar), and the demo is given in Vietnamese.

> **Status: Sprint 6 - Transition, final release for PA5 (`sprint-6`).** The application runs end to end: browser → Express REST API → SQL Server, with the AI assistant on Gemini and the Vietnamese demo seed. All 54 use cases are implemented and tested; the results are in [Working use cases](#-working-use-cases) and [Testing](#-testing). How to prepare and check the demo machine is in [Demo environment](#-demo-environment).

## ✨ Key Features

- 🔐 **Authentication & Role-Based Access** - Login with email and password, JWT of 8 hours (one working shift), logout, password change and recovery by email link, account lock/unlock, and a role check on every protected endpoint for the six roles Member, Receptionist, PT, Instructor, Branch Manager and Admin. A locked account, a terminated employee or a changed password is rejected at the next request (UC 2.2 - 2.5).
- 👥 **Members & Staff** - Member search and profile, member QR code; employees, branch transfer, termination, base salary and PT commission, salary report (UC 2.1, 2.5, 2.25, 2.27 - 2.29, 2.37).
- 🗓️ **Work Schedules & Time Slots** - Work shifts and PT work schedules within branch opening hours; time slots managed by the Admin (UC 2.16, 2.24, 2.26).
- 📅 **PT Booking** - Book a session with any free PT on a time slot, cancel before the start time, booking requests when no slot is free, PT session confirmation and no-show, training plan upload, PT rating; double bookings are blocked by the database (UC 2.11 - 2.19, 2.47 - 2.49).
- 🧘 **Group Classes** - Categories, classes and sessions taught by Instructors; timetable, registration and cancellation with a place limit (UC 2.10, 2.42 - 2.46).
- 🏢 **Branches & Check-in** - Branches, amenities and opening hours; receptionist check-in/out with eligibility checks, QR code scan with the camera, current occupancy, automatic check-out at closing time (UC 2.20 - 2.23).
- 💳 **Packages, POS & Retail** - Membership, PT and Spa packages; counter checkout that creates the Member if needed, issues one invoice, activates the packages on the invoice date, credits loyalty points and updates the tier in one transaction; Spa visit confirmation; retail products with variants and images, restock and stock correction (UC 2.6 - 2.9, 2.30 - 2.32, 2.54).
- ⭐ **Loyalty Tiers** - Tier rules, points per invoice, upgrade during the year and the yearly re-evaluation job on 1 January (UC 2.40, 2.41).
- 📏 **Body Measurements & Exercise Library** - Measurements recorded by the Receptionist with BMI, progress for the Member; exercise library managed by the Admin and browsed by Members (UC 2.50 - 2.53).
- 📊 **Reports** - Invoices and daily branch revenue, revenue dashboard, membership growth, peak hours and utilisation, PT ratings (UC 2.32 - 2.36).
- 🤖 **Bounded AI Assistant** - FAQ answers and the Member's own information from FITLife data only, through read-only tools, with refusal and fallback messages; it never changes data (UC 2.38, 2.39). Runs in the API on Google Gemini and answers in FALLBACK mode without a key.

Real online payment, online package purchase and package freeze are out of scope (agreed with the lecturer); packages are sold at the reception counter.

## ✅ Working use cases

All 54 use cases of the [Use-Case Specification v1.3](docs/requirements/FITLife_Use_Case_Specification_v1.3.docx) are implemented and were tested on the running application. The table shows examples of the main flows and links to the first test report of each group.

| Use case | Actor | Where in the application | Test report |
| --- | --- | --- | --- |
| UC 2.2 Log in | All roles | Login page (`/`) | [S4-11A](docs/test/FITLife_S4-11A_Test_Report.xlsx) |
| UC 2.20 Check-in / check-out | Receptionist | Staff portal → Check-in | [S4-11A](docs/test/FITLife_S4-11A_Test_Report.xlsx) |
| UC 2.11 Book PT session | Member | Member portal → Book PT | [S4-11B](docs/test/FITLife_S4-11B_Test_Report.xlsx) |
| UC 2.12 Cancel PT booking | Member | Member portal → My bookings | [S4-11B](docs/test/FITLife_S4-11B_Test_Report.xlsx) |
| UC 2.31 Process counter checkout & issue invoice | Receptionist | Staff portal → Checkout | [S4-11C](docs/test/FITLife_S4-11C_Test_Report.xlsx) |
| UC 2.30 Manage retail products & inventory | Branch Manager, Admin | Management portal → Catalog; Staff portal → Inventory | [S4-11C](docs/test/FITLife_S4-11C_Test_Report.xlsx) |
| UC 2.40 Manage member tiers | Admin | Management portal → Member tiers | [S4-11D](docs/test/FITLife_S4-11D_Test_Report.xlsx) |
| UC 2.23 Manage branches | Admin | Management portal → Branches | [S4-11D](docs/test/FITLife_S4-11D_Test_Report.xlsx) |

The final results of every use case, after the re-tests, are in [FITLife_Test_Cases_v1.1.xlsx](docs/test/FITLife_Test_Cases_v1.1.xlsx) and [FITLife_Test_Report_v1.1.xlsx](docs/test/FITLife_Test_Report_v1.1.xlsx).

## 📁 Project Structure

```text
FITLife-Hub/
├── .gitignore                                  # Local configuration, node_modules, uploads, .env
├── README.md                                   # This file
├── docs/
│   ├── analysis and design/
│   │   ├── FITLife_Software_Architecture_Document_v1.2.docx
│   │   ├── FITLife_API_Contract_Specification_v1.2.docx
│   │   ├── FITLife_Conceptual_And_Logical_Design_v1.2.docx
│   │   ├── FITLife_Conceptual_ERD.html         # Interactive ERD
│   │   ├── FITLife_Relational_Model.html       # Interactive relational model
│   │   ├── FITLife_UI_UX_Prototype.html        # Interactive UI prototype (all portals)
│   │   ├── FITLife_AI_Assistant_Prompt_and_Guardrail_Document_v1_0.docx
│   │   └── UI_Design/                          # UI Design Document and mockups
│   ├── management/
│   │   ├── FITLife_Software_Development_Plan_v1.2.docx
│   │   ├── FITLife_Tools_Setup_Documentation_v1.1.docx
│   │   └── weekly_reports/                     # Weekly progress reports
│   ├── requirements/
│   │   ├── FITLife_Vision_Document_v1.2.docx
│   │   ├── FITLife_Use_Case_Specification_v1.3.docx   # UC 2.1 - 2.54
│   │   ├── FITLife-Interview-Form-Question-Guide-S1-03.pdf
│   │   └── Interview Records/                  # Stakeholder interview recordings
│   ├── templates/                              # Course RUP document and test templates
│   └── test/
│       ├── FITLife_Test_Plan_v1.2.docx         # System test plan
│       ├── FITLife_Test_Cases_v1.1.xlsx        # 475 test cases of the 54 use cases
│       ├── FITLife_Test_Report_v1.1.xlsx       # Test results, defects and re-tests
│       ├── FITLife_Automated_Testing_Report_v1.0.docx  # Unit tests, Cypress tests and coverage
│       ├── FITLife_Feature_Scenario_Mapping.xlsx       # Features and Cypress scenarios
│       ├── reports/                            # Coverage and Cypress reports (HTML)
│       ├── cypress/                            # Automated system tests
│       ├── FITLife_S4-*, FITLife_S5-*          # Test cases, reports and data of each task
│       └── evidence/                           # Screenshots and logs of the test runs
├── pa/                                         # Assignment submissions PA0 - PA5
└── src/
    ├── client/                                 # Frontend (no build step)
    │   ├── index.html                          # Login page
    │   ├── pages/
    │   │   ├── public/                         # Home, packages, branches, products, password reset
    │   │   ├── member/                         # Member portal
    │   │   ├── staff/                          # Receptionist, PT and Instructor portal
    │   │   ├── management/                     # Branch Manager and Admin portal
    │   │   └── account/                        # Account settings (all roles)
    │   ├── css/                                # tokens, base, layout, components, page styles
    │   └── js/                                 # config, api client, i18n (vi/en), components, layout, pages
    ├── server/                                 # Backend
    │   ├── src/
    │   │   ├── app.js, server.js, routes.js    # Express app, entry point, module routers
    │   │   ├── config/                         # Environment validation (Zod), database pool
    │   │   ├── middleware/                     # Authentication, roles, security, errors
    │   │   ├── modules/                        # One folder per business module (see below)
    │   │   └── jobs/                           # Scheduled jobs (node-cron)
    │   ├── tests/                              # Unit, API and SQL integration tests, testing agent
    │   ├── assistant/                          # Guides of the AI assistant (the code is in modules/assistant)
    │   └── .env.example                        # Environment template
    └── database/                               # SQL Server
        ├── run-all.ps1                         # Rebuilds and seeds FITLifeDB
        ├── schema/                             # 27 tables, keys, constraints, indexed views
        ├── triggers/                           # Cross-table integrity rules
        ├── views/                              # Derived data
        ├── procedures/                         # One-transaction business operations
        ├── migrations/                         # Reserved for versioned upgrades
        └── seed/                               # Demo data
```

Each part has its own README with details: [frontend](src/client/README.md), [backend](src/server/README.md), [database](src/database/README.md), [AI assistant](src/server/assistant/README.md).

## 🚀 Quick Start

### 1. Prerequisites

- **Node.js 20** or later and npm.
- **Microsoft SQL Server 2019** or later (Express is fine) with **SQL Server Authentication** (Mixed Mode) enabled, and the `sqlcmd` command-line tool. The backend connects only with a SQL login (user + password). Help: [database README, section 3](src/database/README.md#3-connection-settings).
- Windows PowerShell (for the database script), Git and a modern browser.
- Optional: a Google Gemini API key for the AI assistant ([get one here](https://aistudio.google.com/apikey)). Without it the assistant still answers, in FALLBACK mode.

### 2. Clone the repository

```powershell
git clone https://github.com/chinnnn3107/FITLife-Hub.git
cd FITLife-Hub
```

### 3. Create and seed the database

`run-all.ps1` creates `FITLifeDB` and runs every schema, trigger, view, procedure and seed script in order. It asks for the SQL password, and **deletes all data** in `FITLifeDB`, so it asks you to type `YES` first.

```powershell
cd src/database
.\run-all.ps1 -Server "localhost" -User sa
cd ../..
```

| Situation | `-Server` value |
| --- | --- |
| Default instance | `localhost` or `localhost,1433` |
| Named instance with SQL Browser running | `localhost\SQLEXPRESS` |
| Named instance with a fixed port | `localhost,<port>` |

Add `-NoSeed` to create an empty database. Enabling TCP/IP and a least-privilege login for the API are explained in the [database README](src/database/README.md).

> **If PowerShell refuses to run the script** ("running scripts is disabled on this system" or "is not digitally signed"), which happens with the default execution policy or when the repository was downloaded as a ZIP from the Releases page, run it this way instead. It changes nothing on the machine:
>
> ```powershell
> powershell -ExecutionPolicy Bypass -File .\run-all.ps1 -Server "localhost" -User sa
> ```

### 4. Configure and start the API

**4.1 Create `.env`** from the template:

```powershell
cd src/server
copy .env.example .env
```

**4.2 Edit `src/server/.env`.** With a default SQL Server instance on port 1433 and the `sa` login, only two lines **must** be filled in; the server does not start without them:

| Variable | What to put |
| --- | --- |
| `DB_PASSWORD` | The password of the SQL login (`DB_USER`, default `sa`) |
| `JWT_SECRET` | A random string of at least 32 characters, for example the output of the command below |

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Change these only if your SQL Server is different:

| Variable | Default | Change when |
| --- | --- | --- |
| `DB_SERVER` | `localhost` | SQL Server runs on another machine |
| `DB_INSTANCE` | empty | Named instance with SQL Browser, for example `SQLEXPRESS` (then `DB_PORT` is ignored) |
| `DB_PORT` | `1433` | The instance listens on another port |
| `DB_USER` | `sa` | You use another SQL login, for example `fitlife_app` |
| `CLIENT_URL` | `http://localhost:5500` | Set `http://localhost:3000` when you open the app from the API (step 5); it is the address in the password reset link |
| `GEMINI_API_KEY` | empty | Put your Gemini key to get real AI answers; empty = FALLBACK answers only |
| `SMTP_HOST` | empty | Leave empty for the demo: the password reset link is written to the API log instead of being emailed |

Leave `DB_NAME=FITLifeDB` and the other values as they are. All variables are listed in [Configuration](#-configuration).

**4.3 Install and start:**

```powershell
npm install
npm start
```

The API is ready when the log shows `FITLife web login http://localhost:3000/`. Check it with **http://localhost:3000/health**: it must return `"status":"ok"` and `"database":{"status":"up","name":"FITLifeDB"}` (HTTP 503 with `"degraded"` means the API cannot reach SQL Server). Outside production it also serves the frontend from `src/client`. If it stops at once, read the message: `Invalid environment configuration` names the missing or wrong variable (for example `JWT_SECRET`), and `ELOGIN` means the SQL login or password is wrong (see [backend README, Troubleshooting](src/server/README.md#9-troubleshooting)). Use `npm run dev` to restart automatically on changes.

### 5. Open the application

1. Open **http://localhost:3000**.
2. ⚠️ **Required once per browser: switch the pages to the real API.** On `localhost` the public pages show sample data until a backend is selected, so without this step part of what you see does not come from the database. Press **F12**, open the **Console** tab, paste this line, press Enter, then reload the page (F5):

   ```js
   localStorage.setItem('fitlife.apiBaseUrl', '/api/v1');
   ```

   Check: `localStorage.getItem('fitlife.apiBaseUrl')` returns `'/api/v1'`. To undo it, run `localStorage.removeItem('fitlife.apiBaseUrl')`.

3. Log in with a demo account below. The *Developer preview* panel on the login page opens a portal with a mock user and no backend; it is for UI work only and does not show the real flows.

To serve the frontend separately (for example VS Code Live Server on port 5500), set `CORS_ORIGINS` and `CLIENT_URL` in `.env` and point the frontend at the API with `localStorage.setItem('fitlife.apiBaseUrl', 'http://localhost:3000/api/v1')`.

### 6. Demo accounts

Every account created by the seed uses the password **`abc123`**.

| Role | Email | Portal |
| --- | --- | --- |
| Admin | `nam.nguyen@gmail.com` | Management |
| Branch Manager | `bao.tran@gmail.com` | Management |
| Receptionist | `lan.vo@gmail.com` | Staff |
| Personal Trainer | `huy.pham@gmail.com` | Staff |
| Instructor | `chi.huynh@gmail.com` | Staff |
| Member | `hung.hoang@gmail.com` | Member |

`tung.pham@gmail.com` belongs to an employee who has left, so the login is rejected (alternative flow of UC 2.2). All 16 seed accounts and the demo data of each member are listed in [src/database/README.md](src/database/README.md#7-demo-accounts-and-data). The data used for each test run is in `docs/test/FITLife_S4-11*_Test_Data.sql`; run a script in SSMS after the seed to reproduce that run.

### 7. AI assistant

The assistant is part of the Express API (`POST /ai/chat`, `DELETE /ai/conversations/{id}`) and reads the same SQL Server data. Log in as the Member `hung.hoang@gmail.com` and open the chat button (bottom right) or **AI assistant** in the menu. Details: [assistant README](src/server/assistant/README.md), [TESTING.md](src/server/assistant/TESTING.md) and the [Prompt & Guardrail Document](docs/analysis%20and%20design/FITLife_AI_Assistant_Prompt_and_Guardrail_Document_v1_0.docx).

## 🎯 Features & API

All endpoints are under `/api/v1` and follow the [API Contract Specification v1.2](docs/analysis%20and%20design/FITLife_API_Contract_Specification_v1.2.docx): JSON bodies, `Authorization: Bearer <token>`, and errors as `{ code, message, requestId }`.

| Module (`src/server/src/modules`) | Main endpoints | Use cases | Owner |
| --- | --- | --- | --- |
| Accounts & Access (`identity`) | `/auth/login`, `/auth/logout`, `/auth/me`, `/auth/password/*`, `/accounts` | 2.2 - 2.5 | Hiền [thuhien1x1](https://github.com/thuhien1x1) |
| Staff & Salary (`staff`) | `/employees`, `/salary-report`, `/pt-commissions` | 2.1, 2.25, 2.27 - 2.29, 2.37 | Hiền [thuhien1x1](https://github.com/thuhien1x1) |
| Work Schedules (`workSchedule`) | `/work-shifts`, `/work-schedules` | 2.16, 2.26 | Hiền [thuhien1x1](https://github.com/thuhien1x1) |
| Check-in (`membership`) | `/check-ins`, `/branches/{id}/occupancy` | 2.20 - 2.22 | Hiền [thuhien1x1](https://github.com/thuhien1x1) |
| Exercise Library (`exercise`) | `/exercises` | 2.52, 2.53 | Hiền [thuhien1x1](https://github.com/thuhien1x1) |
| PT Booking (`booking`) | `/pt-trainers`, `/pt-appointments`, `/pt-booking-requests`, `/pt-ratings`, `/purchased-packages` | 2.11 - 2.19, 2.47 - 2.49 | Trinh [chinnnn3107](https://github.com/chinnnn3107) |
| Group Classes (`groupClass`) | `/group-class-categories`, `/group-classes`, `/group-sessions` | 2.10, 2.42 - 2.46 | Trinh [chinnnn3107](https://github.com/chinnnn3107) |
| Branches (`branch`) | `/branches`, `/amenities` | 2.23 | Hưng [GiaHung2176](https://github.com/GiaHung2176) |
| Time Slots (`timeSlot`) | `/time-slots` | 2.24 | Hưng [GiaHung2176](https://github.com/GiaHung2176) |
| Members (`member`, `membership`) | `/members`, `/members/{id}` | 2.5, 2.8 | Hưng [GiaHung2176](https://github.com/GiaHung2176) |
| Loyalty Tiers (`sales/loyalty`) | `/member-tiers`, `/members/{id}/loyalty` | 2.40, 2.41 | Hưng [GiaHung2176](https://github.com/GiaHung2176) |
| Body Measurements (`bodyMeasurement`) | `/members/{id}/body-measurements` | 2.50, 2.51 | Hưng [GiaHung2176](https://github.com/GiaHung2176) |
| Packages (`catalogue`) | `/packages` | 2.6, 2.7, 2.9 | Đạt [DatPham211](https://github.com/DatPham211) |
| Retail & Inventory (`catalog`, `inventory`) | products, variants, images, stock | 2.30 | Đạt [DatPham211](https://github.com/DatPham211) |
| POS & Invoices (`sales`) | checkout lookups, invoices, Spa visits | 2.31, 2.32, 2.54 | Đạt [DatPham211](https://github.com/DatPham211) |
| Reports (`reporting`) | revenue, growth, peak hours, PT ratings | 2.33 - 2.36 | Đạt [DatPham211](https://github.com/DatPham211) |
| AI Assistant (`assistant`) | `/ai/chat`, `/ai/conversations/{id}` | 2.38, 2.39 | Đạt [DatPham211](https://github.com/DatPham211) |

The full list of endpoints, request and response bodies and error codes of each module is in the API Contract and in the [backend README](src/server/README.md).

## 🏗️ Architecture

### System Flow

```text
Shared responsive frontend (HTML / CSS / JavaScript ES modules, VI/EN)
    ├── Public pages      (home, packages, branches, products)
    ├── Member Portal     (Member)
    ├── Staff Portal      (Receptionist / PT / Instructor menus)
    └── Management Portal (Branch Manager: own branch / Admin: all branches)
                         │ Fetch API, JWT Bearer token
                         ▼
              Express 5 REST API  /api/v1
              Helmet · CORS · rate limit · authenticate · requireRole
              Routes → Controllers → Services → Repositories
              node-cron jobs: auto check-out, yearly loyalty
                         │ mssql connection pool, parameterised SQL, transactions
                         ▼
              SQL Server  FITLifeDB
              tables · triggers · views · stored procedures

              AI assistant module → guardrails → read-only FITLife data → Google Gemini API, or fallback
```

The design is described in the [Software Architecture Document v1.2](docs/analysis%20and%20design/FITLife_Software_Architecture_Document_v1.2.docx) and the database in the [Conceptual and Logical Design v1.2](docs/analysis%20and%20design/FITLife_Conceptual_And_Logical_Design_v1.2.docx).

### Technical Stack

| Layer | Technology / approach |
| --- | --- |
| Frontend | HTML5, vanilla CSS3 with design tokens (CSS variables), JavaScript ES modules, Fetch API, no framework and no build step |
| Shared UI | App shell (sidebar, top bar, bottom navigation), shared components (buttons, forms, tables, modals, badges, toasts), inline SVG icons, VI/EN dictionaries |
| Backend | Node.js 20+, Express 5, layered modular monolith, Zod validation, `pino` structured logs with request ids |
| Database | Microsoft SQL Server 2019+, `mssql` pool, 27 tables, triggers, views and stored procedures, PowerShell rebuild script |
| Security | JWT (8 hours), `bcryptjs`, role checks on the server, session revocation, Helmet, CORS allowlist, rate limiting on login and password endpoints |
| Jobs | `node-cron` in time zone Asia/Ho_Chi_Minh |
| Mail | `nodemailer` for password recovery (the link is logged when SMTP is not configured) |
| AI | Google Gemini API called by the backend, with read-only FITLife data, guardrails, refusal rules and fallback messages |
| Tests | `node:test` (unit, API, SQL integration) with a testing agent, `c8` for coverage, Cypress for system tests, manual system tests from the Test Plan |

### User Roles & Portals

| Role | Portal | Main pages |
| --- | --- | --- |
| Visitor | Public | Home, packages, branches, products, FAQ |
| Member | Member Portal | Home, Book PT, group classes, my bookings, membership and loyalty, progress, exercises, AI assistant, profile |
| Receptionist | Staff Portal | Check-in/out, checkout (POS), members, body measurements, inventory, invoices, occupancy |
| PT | Staff Portal | Schedule, sessions (confirm, no-show, training plan), ratings, earnings |
| Instructor | Staff Portal | Group sessions |
| Branch Manager | Management Portal | Dashboard, reports, members, staff, schedules, PT, group classes, booking requests, catalog, invoices (own branch) |
| Admin | Management Portal | All of the above for every branch, plus payroll, member tiers, branches, time slots, exercises |

Account settings (password change) are available to every role. Every protected API checks the role and, for branch staff, the branch on the server; hiding a menu item is not the security control.

The [UI/UX Prototype](docs/analysis%20and%20design/FITLife_UI_UX_Prototype.html) shows the target screens of every portal; the UI Design Document is in [`docs/analysis and design/UI_Design/`](docs/analysis%20and%20design/UI_Design/).

## 🔧 Configuration

The API reads `src/server/.env` (never committed; copy `.env.example`). Main variables:

| Variable | Example | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | API port |
| `CORS_ORIGINS` | `http://localhost:5500` | Allowed browser origins when the frontend is served elsewhere |
| `DB_SERVER`, `DB_INSTANCE` / `DB_PORT` | `localhost`, empty / `1433` | SQL Server address |
| `DB_NAME` | `FITLifeDB` | Must stay `FITLifeDB` |
| `DB_USER`, `DB_PASSWORD` | `sa`, - | SQL login |
| `JWT_SECRET` | 32+ random characters | Token signing key |
| `JWT_EXPIRES_IN` | `8h` | Token life: one working shift, no refresh token |
| `CLIENT_URL` | `http://localhost:3000` | Address of the frontend, used in the password reset link (`http://localhost:5500` when it is served by Live Server) |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` | empty | Mail for password recovery; empty writes the link to the log |
| `AI_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL` | `gemini`, -, `gemini-3.5-flash-lite` | AI assistant model; an empty key or `AI_PROVIDER=none` gives FALLBACK answers only |
| `AI_TIMEOUT_MS` | `10000` | Time limit of one model call; on timeout or quota error the answer is FALLBACK |
| `SCHEDULER_ENABLED` | `true` | Runs the scheduled jobs; only one API instance may have it on |
| `DEV_AUTH` | `false` | Development only; keep `false` |

Every variable is described in the [backend README, section 2](src/server/README.md#2-environment-variables-env-never-committed).

### Design decisions

- **Token:** JWT in the `Authorization` header, valid 8 hours (one shift); no refresh token. A locked account, a terminated employee, a role change or a password change revokes the token at the next request.
- **Login protection:** 10 requests per minute per IP on login and password endpoints; generic error message on a failed login.
- **PT booking:** a PT package has no fixed PT; the Member books any working PT on a free time slot; double bookings are blocked by indexed views; cancellation before the start time returns the session.
- **Packages:** activated on the invoice date; sold at the reception counter only; Spa packages use one session per confirmed visit.
- **Checkout:** one transaction for member creation, invoice, packages, stock, points and tier; any failure rolls everything back.
- **Loyalty:** points credited per invoice, tier upgrade during the year, re-evaluation once a year by the 1 January job.
- **Check-in:** a valid package is required; automatic check-out at branch closing time.
- **AI assistant:** read-only tools, FITLife data only, no data of other Members, refusal with a pointer to the right screen for any change.

## 🧪 Testing

### Automated tests

```powershell
cd src/server
npm run check       # syntax check of every source file
npm run test:unit   # unit tests, no database needed
npm run test:api    # HTTP contract tests with stubbed repositories, no database
npm test            # all tests; the root-level *.api.test.js use the database in .env (build and seed it first)
npm run test:coverage   # all tests that need no database, with the coverage report in coverage/unit
npm run test:agent -- booking   # testing agent: generates and runs the unit tests of one module (or: all)
```

The SQL integration suite runs only with `SQL_TEST_ENABLED=1` and creates and removes its own test database (see [tests/README.md](src/server/tests/README.md)). The assistant tests are part of `npm test`, described in [TESTING.md](src/server/assistant/TESTING.md).

The testing agent needs an AI coding agent on the machine; see [tests/README.md, section 4](src/server/tests/README.md#4-testing-agent-s5-14).

### System tests (Cypress)

At least five scenarios for each of the 54 use cases. Needs Node.js 22 and the database; the first run needs the setup in the [Cypress README](docs/test/cypress/README.md). `db:reset` **deletes all data** in `FITLifeDB` and loads the demo data again.

```powershell
cd docs/test/cypress
npm install
npm run db:reset
npm run cy:run        # all specs, with the application already running
npm run cy:coverage   # all specs with the coverage of the API; stop your own server first
```

### Results (27/12/2026)

| Measurement | Result |
| --- | --- |
| Manual system tests | 475 of 475 test cases passed |
| Unit tests | 2,648 of 2,648 passed |
| Cypress scenarios | 418 of 421 passed; the 3 failures are the open defects B048, B049 and B060 |
| Statement coverage | 99.6% (unit tests), 93.2% (system tests) |
| Functional coverage | 98.5% |
| Defects | 60 found, 55 closed, 5 open (2 medium, 3 low) |

### Test documents

| Document | Content |
| --- | --- |
| [Test Plan v1.2](docs/test/FITLife_Test_Plan_v1.2.docx) | Scope, environment, test case ID convention, schedule |
| [Test Cases v1.1](docs/test/FITLife_Test_Cases_v1.1.xlsx) | 475 test cases of the 54 use cases |
| [Test Report v1.1](docs/test/FITLife_Test_Report_v1.1.xlsx) | Results by use case, defects and re-tests |
| [Automated Testing Report v1.0](docs/test/FITLife_Automated_Testing_Report_v1.0.docx) | Testing agent, unit tests, Cypress tests and coverage |
| [Feature and Scenario Mapping](docs/test/FITLife_Feature_Scenario_Mapping.xlsx) | Features of each use case and the scenarios that cover them |
| [Coverage report](docs/test/reports/FITLife_Coverage_Report.html) / [Cypress report](docs/test/reports/FITLife_Cypress_Report.html) | HTML reports; download them to open them |
| [Evidence](docs/test/evidence/) | Screenshots and logs of the test runs |

Done means: acceptance criteria met, a teammate-approved pull request, relevant tests passing, documentation updated, and no known blocker or critical defect.

## 🎬 Demo environment

The demo, the rehearsals and the presentation run on a **local demo machine** set up with [Quick Start](#-quick-start). The cloud deployment (S5-34) is still in progress; when it is ready, this machine stays as the backup.

### Before each rehearsal or the demo

1. **Pull the frozen code** (`main` after the code freeze) and run `npm install` in `src/server`.
2. **Check `.env`:** `CLIENT_URL=http://localhost:3000`, `GEMINI_API_KEY` filled in (ask the AI owner for the key; never commit it), `SMTP_HOST` empty so that the password reset link appears in the API log, `SCHEDULER_ENABLED=true`.
3. **Run the checks** in `src/server`: `npm run check` and `npm test` must pass. The root-level `*.api.test.js` and `*.service.test.js` files run against `FITLifeDB` and leave some test rows (packages, work schedules), so run them **before** step 4.
4. **Rebuild the database on the day.** The seed dates are relative to the day it runs (yesterday's sessions, today's shifts, bookings in the next days), so run `run-all.ps1` again on the demo day (see [step 3](#3-create-and-seed-the-database)). It deletes all data: the test rows of step 3 and what was created in the previous rehearsal.
5. **Start the API** with `npm start` and open http://localhost:3000/health: `"status":"ok"` and `"database":{"status":"up"}`.
6. **Prepare the browser:** set `localStorage.setItem('fitlife.apiBaseUrl', '/api/v1')` once ([step 5](#5-open-the-application)), leave the language on Tiếng Việt, and log in once with each [demo account](#6-demo-accounts) to be sure it works.
7. **Run the demo scenario** from start to end: Receptionist check-in and counter checkout, Member PT booking and AI assistant question, Branch Manager / Admin reports. In the chat, an answer without the *Câu trả lời dự phòng* (fallback) label shows that the Gemini key works.

### Backup

- A **second machine** (another member's laptop) is set up the same way from this README, with its own SQL Server, `.env` and seed, and is checked with the same steps the day before. It needs no Internet except for the Gemini answers.
- Without Internet the whole demo still works; only the assistant switches to FALLBACK answers.
- If the data is changed during a rehearsal, run `run-all.ps1` again to get the seed back.

### Common problems

| Symptom | Cause and fix |
| --- | --- |
| `/health` returns 503 `degraded` | SQL Server is stopped or `.env` points to the wrong instance: start the service, check `DB_SERVER`, `DB_INSTANCE`, `DB_PORT` |
| `Invalid environment configuration` at start | A required variable is missing; the message names it (usually `JWT_SECRET` or `DB_PASSWORD`) |
| Pages show sample data, or the dashboard numbers do not match the seed | The `fitlife.apiBaseUrl` step was not done in this browser |
| Login rejected for a demo account | The database was not seeded, or the account is `tung.pham@gmail.com` (rejected on purpose) |
| Port 3000 already in use | Another API is still running: close it, or set `PORT` and `CLIENT_URL` to another port |
| Every AI answer has the *Câu trả lời dự phòng* (fallback) label | `GEMINI_API_KEY` is empty or wrong, the quota is used up, or there is no Internet |

## 🚢 Deployment

The application runs locally (API, frontend and SQL Server on one machine), as described in [Quick Start](#-quick-start). Outside production the API serves the frontend itself.

The target hosting is Render for the web client and the API, and Azure SQL Database for the database. The move to Azure SQL and the deployment are in progress. A production deployment needs `NODE_ENV=production` (the API then stops serving the frontend and the default upload folder), persistent folders for `IMAGE_UPLOAD_DIR` and `PLAN_UPLOAD_DIR`, SMTP configured, and `SCHEDULER_ENABLED=true` on one instance only.

Each sprint build is published on the [Releases page](https://github.com/chinnnn3107/FITLife-Hub/releases):

| Release | Sprint | Content |
| --- | --- | --- |
| `sprint-1` | S1 | Inception documents: proposal, Vision, plan, interviews, first UI sketches |
| `sprint-4` | S4 | Build 2: working application, Test Plan, test cases and test reports |
| `sprint-6` | S6 | Final release for PA5: all 54 use cases, AI assistant on Gemini, unit and Cypress tests with coverage, updated documents |

## 🗺️ Roadmap

The project combines the RUP phases with six Scrum sprints. The plan is in the [Software Development Plan v1.2](docs/management/FITLife_Software_Development_Plan_v1.2.docx).

| Sprint | Dates (2026) | Phase / milestone | Outcome |
| --- | --- | --- | --- |
| S1 | 05/10 - 18/10 | Inception | ✅ User interviews, proposal, Vision, Software Development Plan, first UI sketches, Jira/GitHub setup; PA0, PA1 |
| S2 | 19/10 - 01/11 | Elaboration | ✅ Use-case specification, revised Vision and SDP v1.1, conceptual ERD, revised prototype; PA2 |
| S3 | 02/11 - 15/11 | Elaboration / Build 1 | ✅ Conceptual & Logical Design, SAD, API Contract, database scripts, backend and frontend foundation, login and RBAC, first modules (branches, check-in, loyalty, packages, PT booking, retail, AI assistant foundation); PA3 |
| S4 | 16/11 - 29/11 | Construction / Build 2 | ✅ All modules continued and integrated, group classes, staff, members, body measurements, UI aligned with the prototype, Test Plan, test cases for the 54 use cases, test execution and reports, SAD v1.1, AI guardrail document; PA4, release `sprint-4` |
| S5 | 30/11 - 13/12 | Construction / Build 3 | ✅ Defects of Build 2 fixed and re-tested, remaining reports and screens, AI assistant in the API on Gemini, Vietnamese demo data, Cypress and unit testing agent set up |
| S6 | 14/12 - 29/12 | Transition | ⏳ Unit tests and Cypress scenarios with coverage, test reports and documents updated, release `sprint-6`; PA5 on 27/12 and the presentation on 29/12. Cloud deployment in progress |

## 🤝 Contributing

1. Pick a Jira task (`SCRUM-<n>`) with its acceptance criteria.
2. Branch from `dev`: `feat/SCRUM-<n>-<description>`, `fix/...`, `docs/...`, `style/...` or `test/...`.
3. Commit with [Conventional Commits](https://www.conventionalcommits.org/) and the Jira key, for example `feat(booking): cancel a PT session before its start (SCRUM-86)`.
4. Open a pull request into `dev` linked to the Jira task; at least one teammate reviews it before merging.
5. At the end of a sprint, `dev` is merged into `main` and a release is tagged (`sprint-<n>`).

Never commit `.env`, passwords or uploaded files. Database changes go into the scripts of `src/database` and must keep `run-all.ps1` working from scratch.

## 👥 Authors & Support

| Team member | Role and ownership |
| --- | --- |
| Trinh [chinnnn3107](https://github.com/chinnnn3107) | PM / full-stack developer; PT booking, group classes, integration and release coordination |
| Hiền [thuhien1x1](https://github.com/thuhien1x1) | BA / full-stack developer; accounts and access, staff and salary, work schedules, check-in, exercise library; requirements and Vision |
| Hưng [GiaHung2176](https://github.com/GiaHung2176) | UI/UX lead, QA coordinator / full-stack developer; branches, time slots, members, loyalty tiers, body measurements; test plan and reporting |
| Đạt [DatPham211](https://github.com/DatPham211) | Full-stack developer / AI integration; packages, retail, inventory, POS checkout, revenue reports, AI assistant |

Each owner delivers their module across frontend, backend, database and tests. Sprint coordination rotates while module ownership stays fixed.

Track bugs, questions and scope changes on the team's Jira board or in [GitHub Issues](https://github.com/chinnnn3107/FITLife-Hub/issues).

## 📜 License

Copyright © 2026 FITLife Development Team. Developed for the Software Engineering course, for educational and non-commercial use.

## 🙏 Acknowledgments

- The gym manager, receptionist, personal trainer and Members who took part in the requirement interviews ([Interview Records](docs/requirements/Interview%20Records/)).
- The course lecturer and teaching assistants for their feedback on each sprint.
- The course RUP templates in [`docs/templates/`](docs/templates/).
