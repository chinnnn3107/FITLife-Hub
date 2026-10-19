# 🏋️ FITLife Hub - Full-Stack Fitness Center Management System

A responsive web application planned for fitness center operations across 12 branches, covering memberships, personal trainer scheduling, check-in/out, simulated billing, loyalty, analytics, and an AI FAQ assistant.

> **Planning stage - provisional README.** This document follows the current Master Plan v2.0 for 05 October - 13 December 2026. The repository currently contains project documents and an empty application scaffold; the features below are planned, not implemented. PA2-PA5 deliverables are proposals and must be checked against the official Moodle assignments.

## ✨ Key Features

- 🔐 **Authentication & Role-Based Access** - Registration, login, and backend authorization for Member, Trainer, Receptionist, BranchManager, and CompanyAdmin.
- 👥 **Members, Memberships & Staff** - Member profiles, packages, subscriptions, and basic staff management.
- 📅 **PT Booking & Scheduling** - Trainer listing, availability, booking, cancellation, rescheduling, and protection against concurrent double bookings.
- 🏢 **Branches & Facilities** - Multi-branch administration, facilities, and receptionist check-in/out with eligibility checks.
- 💳 **Simulated Payments & Loyalty** - Invoices, simulated payments, subscription activation, and basic points/tier rules.
- 📊 **Management Analytics** - Revenue, membership, and booking KPIs, moving from mock data to real database queries.
- 🤖 **Bounded AI Assistant** - FAQ answers and package suggestions with error handling and predefined fallback responses; no autonomous financial writes.

Inventory/retail, real payment gateways, machine learning forecasts, report exports, and advanced agents are optional extensions after the core MVP.

## 📁 Project Structure

Current repository layout:

```text
FITLife-Hub/
├── .gitignore                                  # Local configuration and generated files
├── README.md                                   # Provisional project documentation
├── docs/
│   ├── analysis and design/                    # Architecture, UI/UX prototypes, and feasibility
│   │   ├── FITLife_UI_UX_Initial_Prototype/    # Initial wireframe mockups (PNGs)
│   │   ├── FITLife_UI_UX_Prototype.html        # Interactive UI prototype
│   │   └── FITLife_Technical_Feasibility_Study.pdf
│   ├── management/                             # Master Plan, SDP, tools, and status reports
│   │   ├── FITLife_Master_Plan.html            # Interactive Master Plan & Playbook v2.0
│   │   ├── FITLife_Software_Development_Plan_v1.0.pdf
│   │   ├── FITLife_Tools_Setup_Documentation.pdf
│   │   └── weekly_reports/                     # Weekly progress reports (Week 1, Week 2)
│   ├── requirements/                           # Vision, use cases, and interview evidence
│   │   ├── FITLife_Vision_Document_v1.0.pdf    # Vision document v1.0
│   │   └── Interview Records/                  # Stakeholder interview audio & transcripts
│   ├── templates/                              # Course RUP documentation and test templates
│   └── test/                                   # Test strategy, cases, and reports
├── pa/
│   ├── PA0/                                    # Group registration and tools setup
│   ├── PA1/                                    # Initial project assignment
│   ├── PA2/                                    # Reserved assignment folder
│   ├── PA3/                                    # Reserved assignment folder
│   ├── PA4/                                    # Reserved assignment folder
│   └── PA5/                                    # Reserved assignment folder
└── src/
    ├── client/                                 # Planned HTML/CSS/JavaScript frontend
    └── server/                                 # Planned Node.js/Express backend
```

Empty folders are preserved with `.gitkeep`. The plan proposes frontend assets/components, backend configuration/middleware/business modules/tests, and database migrations/seeds. These will be added during scaffolding; the tree above describes only existing folders.

## 🚀 Quick Start

### 1. Planned Prerequisites

- Node.js and npm for the Express backend; runtime versions will be agreed during Sprint 2.
- PostgreSQL for relational data and local development.
- Git and a modern browser.
- An OpenAI or Gemini API key when the AI provider is selected.

### 2. Clone the Repository

```bash
git clone https://github.com/chinnnn3107/FITLife-Hub.git
cd FITLife-Hub
```

### 3. Read the Plan

Start with the HTML [Master Plan & Playbook](docs/management/FITLife_Master_Plan.html), then consult the assignment documents in `pa/`.

The plan is a standalone HTML document with embedded styles and scripts. To view it from the repository root in the VS Code or Antigravity PowerShell terminal:

```powershell
Start-Process ".\docs\management\FITLife_Master_Plan.html"
```

This opens the rendered plan in your default browser. In recent VS Code versions, you can also right-click the HTML file and select **Open in Integrated Browser**. Opening the file normally in the editor displays its source code.

Dependency installation, environment setup, database initialization, and application commands will be documented after the Sprint 2 scaffold exists. There is currently no `package.json`, migration script, or runnable application.

## 🎯 Features & API Planning

REST API contracts will be agreed in Sprint 2 and documented in OpenAPI or Markdown, including request/response JSON and error codes. Endpoint paths are not finalized yet.

| Module | Planned responsibilities | Owner |
| --- | --- | --- |
| Accounts & Membership | Authentication/RBAC, members, packages, subscriptions, staff | Hiền [thuhien1x1](https://github.com/thuhien1x1) |
| PT Booking | Trainer availability, booking/cancellation/rescheduling, conflict protection | Trinh [chinnnn3107](https://github.com/chinnnn3107) |
| Frontdesk & Facilities | Check-in/out, branches, facilities | Hưng [GiaHung2176](https://github.com/GiaHung2176) |
| Finance & Loyalty | Invoices, simulated payments, points and tiers | Đạt [DatPham211](https://github.com/DatPham211) |
| Analytics & AI | SQL reports, KPI charts, FAQ assistant and fallback | Đạt [DatPham211](https://github.com/DatPham211) |

## 🏗️ Architecture

### System Flow

```text
Shared responsive frontend (HTML / CSS / JavaScript)
    ├── Member Portal
    ├── Staff Portal (Trainer / Receptionist menus)
    └── Management Portal (BranchManager / CompanyAdmin scopes)
                         │ Fetch API
                         ▼
              Express REST API + Auth/RBAC
              Routes → Controllers → Services → Models/DAO
                         │ pg connection pool / SQL
                         ▼
                     PostgreSQL

              AI service → OpenAI or Gemini + FAQ fallback
```

### Planned Technical Stack

| Layer | Technology / approach |
| --- | --- |
| Frontend | HTML5, vanilla CSS3, JavaScript ES6+ modules, Fetch API |
| Shared UI | CSS variables, BEM, responsive Flexbox/Grid, shared layouts/components |
| Backend | Node.js, Express.js, layered modular monolith |
| Database | PostgreSQL, `node-postgres` (`pg`) pool, raw SQL, versioned migrations and seeds |
| Security | JWT, `bcryptjs`, centralized backend RBAC |
| AI | OpenAI or Gemini SDK; provider and permitted context to be decided |
| Deployment | Vercel for static frontend; Railway or Render for API and managed PostgreSQL, subject to team decision |

### User Roles & Portals

| Role | Portal | Main scope |
| --- | --- | --- |
| Member | Member Portal | Profile, membership, PT bookings, loyalty |
| Trainer | Staff Portal | Work schedule, bookings, session confirmation under agreed policy |
| Receptionist | Staff Portal | Member lookup, check-in/out, permitted history |
| BranchManager | Management Portal | Branch-scoped management and analytics |
| CompanyAdmin | Management Portal | Company-wide administration |

The proposed UI has **14 screens**: 5 Member, 3 Staff, and 6 Management. Login/Register is shared and counted once; the AI FAQ is a shared widget. Details and CRUD actions use modals, tabs, or panels. Backend authorization is required on every protected API.

Initial UI/UX prototypes and wireframe sketches are available in [`docs/analysis and design/FITLife_UI_UX_Initial_Prototype/`](docs/analysis%20and%20design/FITLife_UI_UX_Initial_Prototype/):
- **Authentication:** [`FITLife_Login.png`](docs/analysis%20and%20design/FITLife_UI_UX_Initial_Prototype/FITLife_Login.png)
- **Member Portal:** [`FITLife_User_Dashboard.png`](docs/analysis%20and%20design/FITLife_UI_UX_Initial_Prototype/FITLife_User_Dashboard.png)
- **Staff (Personal Trainer):** [`FITLife_PT_Dashboard.png`](docs/analysis%20and%20design/FITLife_UI_UX_Initial_Prototype/FITLife_PT_Dashboard.png)
- **Staff (Receptionist):** [`FITLife_Reception_Dashboard.png`](docs/analysis%20and%20design/FITLife_UI_UX_Initial_Prototype/FITLife_Reception_Dashboard.png)
- **Management (Admin/Manager):** [`FITLife_Admin_Dashboard.png`](docs/analysis%20and%20design/FITLife_UI_UX_Initial_Prototype/FITLife_Admin_Dashboard.png)
- **AI Assistant:** [`FITLife_AI_FAQ.png`](docs/analysis%20and%20design/FITLife_UI_UX_Initial_Prototype/FITLife_AI_FAQ.png)

## 🔧 Configuration & Open Decisions

Environment variable names and package versions will be documented with the implementation. Keep local secrets in ignored `.env` files; commit sanitized `.env.example` templates when configuration is defined.

Before integration, the team must agree on:

- JWT transport (HttpOnly cookie or Authorization header), CORS/CSRF, and token configuration.
- PT eligibility, session duration, cancellation deadlines, and confirmation rules.
- Subscription activation timing and payment transaction/idempotency rules.
- Loyalty points, refunds, and reversals.
- Check-in validity, duplicate handling, cross-branch access, and staff branch assignment.
- KPI definitions, reporting day boundaries, and AI access to member data.

## 🧪 Testing

Testing is planned alongside each module; no test suite exists yet.

| Milestone | Planned verification |
| --- | --- |
| Sprint 2 | Test Strategy, test case templates, CI and sample checks |
| Build 1 - end of Sprint 3 | Module/unit tests and smoke tests of the integrated foundation |
| Build 2 - end of Sprint 4 | Integration tests for booking conflicts, check-in, payment → subscription → loyalty, analytics and AI API |
| Build 3 - end of Sprint 5 | E2E journeys, regression, authorization/data integrity checks, and AI failure fallback |

Done means acceptance criteria met, a teammate-approved PR, relevant tests passing, staging verification, updated documentation/API contracts, and no known blocker or critical defects.

## 🚢 Deployment

The plan separates Development, Staging, and Production. Hosting and deployment commands are pending team agreement and implementation. The final demo requires a shared environment, working demo accounts/data, and documentation matching the deployed build.

## 🗺️ Roadmap

The project combines three RUP phases with five two-week Scrum sprints. Dates and outcomes below are planned milestones, not completion claims.

| Sprint | Dates (2026) | Phase / milestone | Planned outcome | Coordinator |
| --- | --- | --- | --- | --- |
| S1 | 05/10 - 18/10 | Inception | ≥5 user interviews, proposal, Vision, Project Plan, 3-6 UI sketches, Jira/GitHub setup, weekly reports; PA0 11/10, PA1 18/10 | Trinh [chinnnn3107](https://github.com/chinnnn3107) |
| S2 | 19/10 - 01/11 | Elaboration | Requirements, use cases, ERD, API contracts, frontend/backend scaffold, migrations, shared UI, CI and Test Strategy | Hiền [thuhien1x1](https://github.com/thuhien1x1) |
| S3 | 02/11 - 15/11 | Elaboration / Build 1 | Auth/RBAC, member/branch/PT listings, availability and booking API, invoice data, mock dashboard; smoke tests | Hưng [GiaHung2176](https://github.com/GiaHung2176) |
| S4 | 16/11 - 29/11 | Construction / Build 2 | Booking UI/conflict protection/cancellation, memberships/staff, check-in/out, payment/subscription/loyalty flow, real analytics API and AI FAQ API | Đạt [DatPham211](https://github.com/DatPham211) |
| S5 | 30/11 - 13/12 | Construction / Build 3 | Rescheduling, trainer schedule, real dashboard, AI chat UI/fallback, E2E/regression, fixes, deployment and demo | Trinh [chinnnn3107](https://github.com/chinnnn3107) + team |

PA2-PA5 scope remains subject to the official assignments. Prioritize P0 before P1 and reduce optional scope when capacity is tight, preserving testing and bug-fix time.

## 🤝 Contributing

The planned team workflow is:

1. Select a Jira task with acceptance criteria, agreed API/UI contract, known or mocked dependencies, and a 2-8 person-hour estimate.
2. Create `feature/<task-id>-<description>` or `bugfix/<ticket-id>-<description>`.
3. Implement the module end to end, including UI, backend, migrations, and relevant tests.
4. Open a PR linked to the Jira task; obtain at least one teammate approval and passing CI before merging into `develop`.
5. Verify on staging and update documentation before marking the task Done.

The plan calls for protecting `main` and `develop`; repository settings still need to be verified/configured. Daily updates are due before 09:30 on Slack, with 30-minute syncs on Wednesday and Saturday. Escalate unresolved blockers after 24 hours.

## 👥 Authors & Support

| Team member | Role and ownership |
| --- | --- |
| Trinh [chinnnn3107](https://github.com/chinnnn3107) | PM / full-stack developer; PT Booking, architecture, integration and release coordination |
| Hiền [thuhien1x1](https://github.com/thuhien1x1) | BA / full-stack developer; Accounts, Membership and Staff; requirements and Vision |
| Hưng [GiaHung2176](https://github.com/GiaHung2176) | UI/UX lead, QA coordinator / full-stack developer; Frontdesk, Branches and Facilities; shared UI and test reporting |
| Đạt [DatPham211](https://github.com/DatPham211) | Full-stack developer / AI integration; Finance, Loyalty, Analytics and AI |

Each owner delivers their module across frontend, backend, migrations, and tests. Sprint coordination rotates while module ownership stays fixed.

Track bugs, questions, and scope changes through the team's Jira board or [GitHub Issues](https://github.com/chinnnn3107/FITLife-Hub/issues).

## 📜 License

Copyright © 2026 FITLife Development Team. All rights reserved.
This project is developed for educational, research, and non-commercial fitness management application purposes under the MIT License.

## 🙏 Acknowledgments

- [Master Plan & Playbook v2.0](docs/management/FITLife_Master_Plan.html) - interactive reference for the current scope, architecture, responsibilities, sprint baseline, and project checklist.