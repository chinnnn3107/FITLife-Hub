# FITLife – Database

Microsoft SQL Server scripts for the FITLife database (`FITLifeDB`): the 27 tables (34 foreign keys) of *FITLife Conceptual and Logical Design v1.2*, integrity triggers, derived-data views, business stored procedures and demo data. The folder layout follows Figure 28 of the Software Architecture Document (`src/database`, next to `src/client` and `src/server`).

## 1. Requirements

- Microsoft SQL Server **2019 or later** (local install, Express or Docker). Azure SQL Database is used when deployed.
- `sqlcmd` (recommended) or SSMS / Azure Data Studio.
- **SQL Server Authentication** enabled (Mixed Mode), because the Node.js backend connects with a SQL login.

## 2. Folder structure

```
src/database/
├── run-all.ps1                          Rebuilds the whole database in the right order
├── schema/                              tables, keys, constraints
│   ├── 00-create-database.sql           Creates FITLifeDB if it does not exist
│   ├── 01-create-tables.sql             27 tables, PK/FK/UNIQUE/CHECK, filtered unique indexes. DROPS all tables first
│   └── 02-unique-indexed-views.sql      Indexed views: no member double booking (PT, group); daily revenue per branch
├── triggers/
│   └── 03-integrity-triggers.sql        Cross-table rules of Table 26 (roles, assignments, schedules, PT, booking
│                                        requests, group classes, invoices, stock, check-in, body measurements);
│                                        keeps RemainingSessions, stock and Account.Role up to date; errors 50001–50099
├── views/
│   └── 04-derived-views.sql             Derived data (package StartDate/EndDate/state, invoice totals, points, occupancy,
│                                        commission, gross pay, revenue, group session branch/places, BMI,
│                                        expired booking requests)
├── procedures/
│   └── 05-business-procedures.sql       One-transaction business operations (invoice, PT booking / NoShow / plan,
│                                        booking requests, group registration, Spa visit, transfer, leave, jobs);
│                                        errors 50100–50199
├── migrations/                          Reserved for reviewed, versioned database upgrades
└── seed/
    └── 06-demo-seed.sql                 Demo data (run through the procedures) + verification queries
```

The number in each file name is the global run order. Files are kebab-case, as required by the SAD naming conventions.

Related design documents in `docs/analysis and design/`: *FITLife Conceptual And Logical Design v1.2* (Table 25 relational schema, Table 26 integrity constraints, business rules in section 3.4) and the draw.io diagrams `FITLife-ERD.json` (page "ERD") and `FITLife-RM.json` (page "RM", ver 1.2); use cases: *FITLife Use Case Specification v1.2* (UC 2.1–2.54). The seed is adapted from the FITLife Mock Data document (snapshot 2026-11-04), which is not yet stored in the repository.

## 3. Connection settings

| Setting | Example | Notes |
|---|---|---|
| Server | `localhost`, `localhost,1433`, `MYPC\SQLEXPRESS`, `DESKTOP-DFPJBGJ\MSSQL2025` | A named instance (`PC\NAME`) needs the SQL Browser service running |
| Authentication | SQL login (user + password) | `sa` is fine locally; see below for a dedicated login |
| Database | `FITLifeDB` | **Must be exactly this name**: the scripts contain `USE FITLifeDB` |

`sqlcmd` (ODBC Driver 18) encrypts by default, so it needs `-C` (trust the local certificate). `run-all.ps1` already passes it. Never commit passwords.

### 3.1 Enable SQL Server Authentication (Mixed Mode)

The backend connects **only with a SQL login** (user + password); Windows Authentication is not supported (`run-all.ps1 -WindowsAuth` can still build the database, but the API cannot use it). A fresh SQL Server Express install often allows Windows Authentication only, so do this once:

1. In SSMS, connect with Windows Authentication, right-click the server → **Properties** → **Security** → choose **SQL Server and Windows Authentication mode** → OK.
2. Restart the SQL Server service (SSMS: right-click the server → **Restart**, or `services.msc` → *SQL Server (SQLEXPRESS)* → Restart). The new mode only applies after a restart.
3. Create or enable a login:
   - Use `sa`: **Security → Logins → sa → Properties**: set a password; on **Status** choose *Login: Enabled*.
   - Or create a dedicated login with the `fitlife_app` script below (after the database exists).

### 3.2 Named instances: TCP/IP, Browser or a fixed port

The Node.js driver connects over TCP/IP. A named instance such as `SQLEXPRESS` usually has TCP/IP disabled and a dynamic port.

1. Open **SQL Server Configuration Manager** → *SQL Server Network Configuration* → *Protocols for SQLEXPRESS* → **TCP/IP** → **Enabled**.
2. Then choose **one** of:
   - **Option A – SQL Server Browser:** *SQL Server Services* → **SQL Server Browser** → Properties → *Start Mode: Automatic* → Start. In `.env`: `DB_INSTANCE=SQLEXPRESS`.
   - **Option B – fixed port:** *TCP/IP* → Properties → **IP Addresses** → section **IPAll**: clear *TCP Dynamic Ports*, set *TCP Port* = `1433` (or another free port if a default instance already uses 1433). In `.env`: leave `DB_INSTANCE` empty and set `DB_PORT=1433`.
3. Restart the SQL Server service.

For `run-all.ps1` and `sqlcmd`, use `-Server "localhost\SQLEXPRESS"` with option A, or `-Server "localhost,1433"` with option B.

### 3.3 Least-privilege login for the API

The SAD asks for separate SQL logins and no schema rights for the application. Run once after the database exists, as an administrator; keep using `sa` or another admin login for `run-all.ps1`:

```sql
CREATE LOGIN fitlife_app WITH PASSWORD = '<password>', CHECK_POLICY = OFF;
USE FITLifeDB;
CREATE USER fitlife_app FOR LOGIN fitlife_app;
ALTER ROLE db_datareader ADD MEMBER fitlife_app;
ALTER ROLE db_datawriter ADD MEMBER fitlife_app;
GRANT EXECUTE TO fitlife_app;   -- stored procedures in procedures/
```

The AI assistant will get its own SELECT-only login on approved views (created with the AI module). Table and column names follow *FITLife Conceptual and Logical Design v1.2*, Table 25 (UPPER_SNAKE tables, PascalCase columns).

## 4. Build or rebuild the database

> **Every run deletes all data** in `FITLifeDB`: `schema/01-create-tables.sql` drops every table first.

### Option 1 – `run-all.ps1` (recommended)

Open PowerShell in `src/database`:

```powershell
.\run-all.ps1 -Server "localhost" -User sa
```

- It lists the scripts, asks you to type `YES`, then asks for the password (hidden, not stored).
- Order: `schema/` → `triggers/` → `views/` → `procedures/` → `seed/`, by file name inside each folder. It stops at the first error.
- Options: `-NoSeed` (empty database), `-WindowsAuth` (use your Windows login instead of a SQL login), `-Force` (no confirmation).
- If PowerShell says running scripts is disabled, run it once with:
  `powershell -ExecutionPolicy Bypass -File .\run-all.ps1 -Server "localhost" -User sa`

### Option 2 – sqlcmd by hand

```powershell
sqlcmd -S "localhost" -U sa -P "<password>" -C -f 65001 -b -i schema\00-create-database.sql
```

Repeat for each file, in this order: `schema\00`, `schema\01`, `schema\02`, `triggers\03`, `views\04`, `procedures\05`, `seed\06`. `-f 65001` reads the files as UTF-8; `-b` stops on error.

### Option 3 – SSMS / Azure Data Studio

Open and execute the seven files in the same order. If Vietnamese text looks broken, reopen the file with UTF-8 encoding.

### Common errors when building

| Message | Cause | Fix |
|---|---|---|
| `.\run-all.ps1 is not recognized` / `-File ... does not exist` | PowerShell is not in `src/database` | `cd` into `src/database` first, or pass the full path to `run-all.ps1` |
| `running scripts is disabled on this system` | PowerShell execution policy | `powershell -ExecutionPolicy Bypass -File .\run-all.ps1 ...` |
| `Login timeout expired` / `server was not found or was not accessible` | Wrong server name, SQL Server stopped, TCP/IP disabled, Browser stopped | Check the name in SSMS; see 3.2 |
| `Login failed for user 'sa'` | Mixed Mode off, wrong password, `sa` disabled | See 3.1 |
| `Cannot open database "FITLifeDB"` | Database not created yet | Run the whole chain (`run-all.ps1` starts with `schema/00`) |
| `Could not drop object ... referenced by a FOREIGN KEY` | Old version of `01-create-tables.sql` | Pull the latest scripts; the current reset drops every table in `dbo` regardless of name |

### Re-running a single part

- `triggers/03`, `views/04` and `procedures/05` use `CREATE OR ALTER`: you can re-run them alone after editing, without losing data.
- `schema/02` drops and recreates its indexed views; it is safe to re-run on existing data **only if** the data has no double booking.
- `schema/01` deletes everything: run the whole chain again (`run-all.ps1`).
- `seed/06` only runs on an empty database; otherwise it stops with error 50999.

## 5. Verifying the seed

The seed creates invoices, PT appointments (with training plans and notes), a Spa visit, a PT booking request, group session registrations, the transfer of James Parker and the leave of Andrew Collins through the stored procedures, so stock, points, tiers, remaining sessions and commissions are computed by the database itself. The end of `seed/06-demo-seed.sql` prints verification queries. Expected results:

| Check | Expected |
|---|---|
| Points 2026 and tier, members 1–4 (`vw_Member_Loyalty`) | 138 Gold / 40 Silver / 21 Silver / 122 Gold, `Difference = 0` |
| `TotalAmount`, invoices 1–7 (`vw_Invoice_Totals`) | 8,190,000 / 2,150,000 / 5,500,000 / 4,050,000 / 285,000 (Gold 5% = 15,000) / 12,290,000 / 150,000 |
| Problems (`vw_Invoice_Inconsistent`, `vw_Account_Owner`) | no rows |
| Package state on 2026-11-15 (`fn_PurchasedPackage_State`) | 1–3 Expired, 4–7 Valid; `RemainingSessions` 1 = 0, 3 = 0 (Spa used), 7 = 7; `PlanURL` set on 1 and 7 |
| Stock (`vw_Inventory_Status`) | (1,1) 20, (1,3) 7, (1,5) 46, (1,6) 0, (2,1) 11, (2,5) 29 |
| PT commission (`vw_PT_MonthlyCommission`) | James, branch 1: Jan 200,000, Feb 800,000, Mar 800,000, Apr 200,000; Andrew, branch 2: Sep 180,000, Oct 180,000 |
| Revenue by day (`vw_Revenue_ByDay`) | branch 1: 8,190,000 / 5,500,000 / 4,050,000 / 285,000; branch 2: 2,150,000 / 12,290,000 / 150,000 |
| Branch managers (`vw_Branch_Manager`) | 1 Michael Turner, 2 Hannah Reed |
| Mia's appointments (`vw_PTAppointment_Detail`) | 25/09 Completed (4★), 02/10 Completed, 20/10 Cancelled by System, 20/11 Booked with PT 3 |
| Booking requests (`vw_BookingRequest_Detail`) | 1 Pending: Mia, 2026-11-27, slot 12, branch 2 |
| Group sessions (`vw_GroupSession_Detail`) | 1 Completed (1 registered), 2 Scheduled (1), 3 Scheduled (0, Betty cancelled); all branch 1 |
| BMI (`vw_BodyMeasurement`) | Adam 26.94 → 25.47, Mia 20.96 |

## 6. Changing the schema

- **During development** (before the first deployment): edit the files in `schema/`, `triggers/` or `views/` directly and rebuild with `run-all.ps1`. Tell the team, because everyone has to rebuild.
- **After deployment** (Azure SQL with real data): never rebuild. Add a script to `migrations/` named `NNN-short-description.sql` (`001-add-member-photo-url.sql`) that changes the existing database without losing data, and update the files in `schema/` too so a fresh build gives the same result.
- New stored procedures go to `procedures/` (files run in name order); `run-all.ps1` always runs `procedures/` before `seed/`.

## 7. Notes

- **Demo password:** all 15 seeded accounts use `abc123` (stored as bcrypt). Development only.
- **Roles:** `Admin`, `BranchManager`, `PT`, `Instructor`, `Receptionist` for employees and `Member` (EMP-01, ACC-03). Instructors teach group sessions and have no work schedules. The branch manager is not a column of `BRANCH`: it is the working employee with `Role = BranchManager` whose open assignment is at that branch (`vw_Branch_Manager`, at most one per branch, BRA-03).
- **Branch assignments are half-open** `[StartDate, EndDate)`: a transfer on day D closes the old assignment with `EndDate = D` and opens the new one with `StartDate = D` (ASG-01). The branch of a work schedule or PT session is the assignment that covers its date (ASG-03, PT-08).
- **Derived data is not stored** (section 4.4): package `StartDate` (= invoice date), `EndDate`, owner and state (`vw_PurchasedPackage`, `fn_PurchasedPackage_State(@AsOfDate)`), invoice subtotal and tier discount (`vw_Invoice_Totals`), occupancy (`fn_Branch_Occupancy`, `vw_Branch_CurrentOccupancy`), session date/branch (`vw_PTAppointment_Detail`), free PT slots (`vw_PT_FreeSlot`), commission and gross pay (`vw_PT_MonthlyCommission`, `fn_Employee_MonthlyGrossPay`), revenue (`vw_Revenue_ByDay`, `vw_Revenue_ByMonth`), group session branch and free places (`vw_GroupSession_Detail`), BMI (`vw_BodyMeasurement`), expired booking requests (`vw_BookingRequest_Detail.IsExpired`).
- **Stored on purpose:** `INVOICE.TotalAmount`, `MEMBER.LoyaltyPoints` / `PointsYear` (written by `sp_CreateInvoice`, checked by `vw_Member_Loyalty`), `PURCHASED_PACKAGE.RemainingSessions` (PT: kept by the `PT_APPOINTMENT` trigger with a conditional update: booking −1, cancelling a booked session +1, NoShow 0; Spa: `sp_ConfirmSpaVisit` −1, never returned) and `ACCOUNT.Role` (copied from `EMPLOYEE.Role` by the `EMPLOYEE` trigger).
- **Stock** decreases in the `INVOICE_PRODUCT_LINE` trigger with a conditional update (never negative, STK-02). Restocking is a direct `UPDATE` of `BRANCH_INVENTORY` by the branch manager (STK-03).
- **Business operations** should go through `procedures/` (one transaction each): `sp_CreateMember`, `sp_CreateEmployee`, `sp_CreateInvoice` (products/packages as JSON; no `trainerId`/`startDate` any more), `sp_BookPTAppointment` (any working PT; closes the matching booking request), `sp_CancelPTAppointment`, `sp_MarkPTNoShow`, `sp_CompletePTAppointment` (`@Note`, `@PlanURL` required for the assessment session), `sp_UploadTrainingPlan`, `sp_RatePTAppointment`, `sp_CreateBookingRequest`, `sp_CloseBookingRequest`, `sp_RegisterGroupSession`, `sp_CancelGroupRegistration`, `sp_CompleteGroupSession`, `sp_ConfirmSpaVisit`, `sp_TransferEmployee`, `sp_EmployeeLeave`, `sp_CloseOpenCheckIns` (job F1), `sp_ApplyLoyaltyYearStart` (job F2). Their `@Now` parameter is only for seed and tests. Group sessions, categories, classes, body measurements and exercises are plain INSERT/UPDATE; the triggers enforce the rules.
- **Changing an employee's role:** update `EMPLOYEE.Role` (and `SessionCommission`); the trigger copies it to `ACCOUNT.Role` in the same transaction. Changing `ACCOUNT.Role` of an employee directly is rejected (50006).
- **PT booking limits** (PT-02, REQ-03): per package, non-cancelled appointments plus Pending booking requests ≤ 3 per week (Monday–Sunday) and ≤ 1 per day; while `PlanURL` is empty at most one Booked appointment (PLN-02).
- **Left to the service layer:** permissions (who may call what), ACC-02 "every account has an owner" (create account and profile together; `vw_Account_Owner` shows orphans), notifying members of a freed PT slot (REQ-05, read `vw_BookingRequest_Open`), and giving an Instructor's Scheduled group sessions to another instructor or cancelling them before a transfer or leave (GRP-06; otherwise error 50091).
- **`ARITHABORT ON`** is required for every session that writes to tables used by the indexed views. The scripts set it; the backend sets `enableArithAbort: true`.
