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
    └── 06-demo-seed.sql                 Vietnamese demo data, dates relative to the run day (run through the
                                         procedures) + verification queries
```

The number in each file name is the global run order. Files are kebab-case, as required by the SAD naming conventions.

Related design documents in `docs/analysis and design/`: *FITLife Conceptual And Logical Design v1.2* (Table 25 relational schema, Table 26 integrity constraints, business rules in section 3.4) and the draw.io diagrams `FITLife-ERD.json` (page "ERD") and `FITLife-RM.json` (page "RM", ver 1.2); use cases: *FITLife Use Case Specification v1.2* (UC 2.1–2.54). The seed (SCRUM-122) is one Vietnamese data set for the demo, the manual test runs and the automated SQL tests.

## 3. Connection settings

| Setting | Example | Notes |
|---|---|---|
| Server | `localhost`, `localhost,1433`, `MYPC\SQLEXPRESS`, `DESKTOP-DFPJBGJ\MSSQL2025` | A named instance (`PC\NAME`) needs the SQL Browser service running |
| Authentication | SQL login (user + password) | `sa` is fine locally; see below for a dedicated login |
| Database | `FITLifeDB` | **Must be exactly this name**: the scripts contain `USE FITLifeDB` |
| Current time | `DATEADD(HOUR, 7, GETUTCDATE())` | Always Vietnam time. **Do not use `GETDATE()`** in scripts or repositories: on Azure SQL it returns UTC, 7 hours behind |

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

### 3.4 Azure SQL Database (deployed application)

Create the database once in the [Azure portal](https://portal.azure.com):

1. **Create a resource → SQL Database**, name `FITLifeDB`, and create a new server with *SQL authentication* (the server admin). Region: the closest one the subscription allows. FITLife uses **East Asia** (Southeast Asia is not available to our student subscription).
2. Choose the plan. FITLife uses **Basic** (4.90 USD a month in December 2026). Check the price shown by the portal before creating:

   | Plan | Cost | Limits |
   |---|---|---|
   | Basic (5 DTU) | About 5 USD a month, paid from the Azure for Students credit (100 USD) | 2 GB; can run all day |
   | Free offer (serverless) | 0 USD with *Auto-pause until next month* | 100,000 vCore seconds a month, about 55 hours at 0.5 vCore. The jobs of the API run every minute and keep the database awake: stop the API when it is not used |

3. **Additional settings → Collation**: `Vietnamese_CI_AS`. It cannot be changed later.
4. **Server → Networking**: add only the IP addresses of the API host and of the team. Do not open `0.0.0.0 - 255.255.255.255`.
5. Load the schema and the demo data from `src/database`. This is also the way to **reset the demo data**; stop the API first. It deletes all data:

   ```powershell
   .\run-all.ps1 -Azure -Server "<server>.database.windows.net" -User <admin>
   ```

   `-Azure` skips `schema/00` (the portal created the database), connects directly to `FITLifeDB` and checks the server certificate.
6. Create the login of the API. Connect to `FITLifeDB` (not `master`) as the server admin and run once; a reset keeps this user:

   ```sql
   CREATE USER fitlife_app WITH PASSWORD = '<password>';
   ALTER ROLE db_datareader ADD MEMBER fitlife_app;
   ALTER ROLE db_datawriter ADD MEMBER fitlife_app;
   GRANT EXECUTE TO fitlife_app;
   ```
7. Turn off snapshot reads (Azure turns them on, a local SQL Server does not), so that checks such as class capacity and stock wait for other transactions as they do locally. Stop the API first and run once; a reset keeps this setting:

   ```sql
   ALTER DATABASE FITLifeDB SET READ_COMMITTED_SNAPSHOT OFF WITH ROLLBACK IMMEDIATE;
   ```
8. Settings of the API (`.env`, never committed): `DB_SERVER=<server>.database.windows.net`, `DB_INSTANCE=` (empty), `DB_PORT=1433`, `DB_NAME=FITLifeDB`, `DB_USER=fitlife_app`, `DB_PASSWORD=<password>`, `DB_ENCRYPT=true`, `DB_TRUST_SERVER_CERT=false`. `GET /health` must report the database as `up`.

## 4. Build or rebuild the database

> **Every run deletes all data** in `FITLifeDB`: `schema/01-create-tables.sql` drops every table first.

### Option 1 – `run-all.ps1` (recommended)

Open PowerShell in `src/database`:

```powershell
.\run-all.ps1 -Server "localhost" -User sa
```

- It lists the scripts, asks you to type `YES`, then asks for the password (hidden, not stored).
- Order: `schema/` → `triggers/` → `views/` → `procedures/` → `seed/`, by file name inside each folder. It stops at the first error.
- Options: `-NoSeed` (empty database), `-WindowsAuth` (use your Windows login instead of a SQL login), `-Azure` (Azure SQL Database, see 3.4), `-Force` (no confirmation).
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

**Dates follow the day the seed runs.** `D` below is that day: `D-200` is 200 days earlier, `D+3` three days later. Packages, work schedules, PT appointments and group sessions therefore stay valid on the demo day: **run `run-all.ps1` again shortly before a demo.** Points and tiers below assume that `D-200` and `D` fall in the same calendar year; otherwise `sp_CreateInvoice` closes the old points year first (LOY-04) and the points split by year.

The seed creates invoices, PT appointments (with training plans, notes and ratings), a Spa visit, a PT booking request, group session registrations, check-ins, the transfer of Phạm Đức Huy and the leave of Phạm Thanh Tùng through the stored procedures, so stock, points, tiers, remaining sessions and commissions are computed by the database itself. The end of `seed/06-demo-seed.sql` prints verification queries. Expected results:

| Check | Expected |
|---|---|
| Points and tier, members 1–5 (`vw_Member_Loyalty`) | 138 Gold / 40 Silver / 21 Silver / 122 Gold / 40 Silver, `Difference = 0` |
| `TotalAmount`, invoices 1–11 (`vw_Invoice_Totals`) | 8,190,000 / 2,150,000 / 5,500,000 / 4,050,000 / 285,000 (Gold 5% = 15,000) / 12,290,000 / 150,000 / 4,000,000 / 150,000 / 2,790,000 / 300,000 (today) |
| Problems (`vw_Invoice_Inconsistent`, `vw_Account_Owner`) | no rows |
| Packages today (`vw_PurchasedPackage_Today`) | 1–3 Expired, 4–7 Valid, 8 UsedUp; `RemainingSessions` 1 = 0, 3 = 0 (Spa used), 7 = 7, 8 = 0; `PlanURL` set on 1, 7 and 8 |
| Stock (`vw_Inventory_Status`) | (1,1) 20, (1,3) 7, (1,5) 46, (1,6) 0 (needs restock), (2,1) 11, (2,5) 29 |
| PT commission, all months (`vw_PT_MonthlyCommission`) | Huy (3) branch 1: 10 sessions, 2,000,000; Hà (4) branch 1: 10 sessions, 1,500,000; Tùng (8) branch 2: 2 sessions, 360,000 |
| Revenue today (`vw_Revenue_ByDay`) | branch 1: 300,000 (1 invoice) |
| Work schedules D-7 … D+14 | Lan (2), Huy (3), Hà (4), Linh (7): 22 Scheduled rows each |
| Branch managers (`vw_Branch_Manager`) | 1 Trần Quốc Bảo, 2 Nguyễn Minh Anh |
| Vy's appointments (`vw_PTAppointment_Detail`) | D-35 Completed (4★), D-28 Completed, D-14 Cancelled by System, D+3 Booked with PT 3 |
| Booking requests (`vw_BookingRequest_Detail`) | 1 Pending: Vy, D+16, slot 12 (17:00), branch 2 |
| Group sessions (`vw_GroupSession_Detail`) | 1 Completed (1 registered, D-5), 2 Scheduled (1, D+2), 3 Scheduled (0, Hương cancelled, D+4), 4 and 5 Scheduled (0); all branch 1 |
| BMI (`vw_BodyMeasurement`) | Hưng 26.94 → 25.47, Vy 20.96 |

Check-ins: 22 closed visits in the last months; when the seed runs between 06:30 and 21:30 it also leaves Hưng (branch 1) and Vy (branch 2) checked in, so the live occupancy is not empty.

## 6. Changing the schema

- **During development** (before the first deployment): edit the files in `schema/`, `triggers/` or `views/` directly and rebuild with `run-all.ps1`. Tell the team, because everyone has to rebuild.
- **After deployment** (Azure SQL with real data): never rebuild (demo data can be reset, see 3.4). Add a script to `migrations/` named `NNN-short-description.sql` (`001-add-member-photo-url.sql`) that changes the existing database without losing data, and update the files in `schema/` too so a fresh build gives the same result.
- New stored procedures go to `procedures/` (files run in name order); `run-all.ps1` always runs `procedures/` before `seed/`.

## 7. Demo accounts and data

Every account uses the password **`abc123`** (stored as bcrypt; development only). Dates are relative to the day the seed runs (`D`).

| ID | Email | Role | Name | Branch | Demo data |
|---|---|---|---|---|---|
| 6 | `nam.nguyen@gmail.com` | Admin | Nguyễn Hoàng Nam | 1 | |
| 1 | `bao.tran@gmail.com` | Branch Manager | Trần Quốc Bảo | 1 FITLife Thảo Điền | |
| 9 | `minhanh.nguyen@gmail.com` | Branch Manager | Nguyễn Minh Anh | 2 FITLife Phú Nhuận | |
| 2 | `lan.vo@gmail.com` | Receptionist | Võ Ngọc Lan | 1 | morning shift D-7 … D+14 |
| 5 | `khoa.do@gmail.com` | Receptionist | Đỗ Minh Khoa | 1 | |
| 7 | `linh.tran@gmail.com` | Receptionist | Trần Bảo Linh | 2 | evening shift D-7 … D+14 |
| 10 | `trang.le@gmail.com` | Receptionist | Lê Thu Trang | 2 | one cancelled shift |
| 3 | `huy.pham@gmail.com` | PT | Phạm Đức Huy | 2 (moved from 1 on D-30) | evening shift D-7 … D+14; Vy's session on D+3 |
| 4 | `ha.le@gmail.com` | PT | Lê Thu Hà | 1 | morning shift D-7 … D+14; taught Hân's 10 sessions (ratings 5, 4, 5) |
| 8 | `tung.pham@gmail.com` | PT | Phạm Thanh Tùng | left on D-17 | account Disabled: login is rejected |
| 15 | `chi.huynh@gmail.com` | Instructor | Huỳnh Mai Chi | 1 | group sessions D-5 (done), D+2, D+4, D+7, D+9 |
| 11 | `hung.hoang@gmail.com` | Member 1 | Hoàng Gia Hưng | | Gold, 138 points; Gym 12 months valid; PT package expired (all sessions used); 2 body measurements |
| 12 | `huong.ngo@gmail.com` | Member 2 | Ngô Thanh Hương | | Group class package valid; registered for session D+2 |
| 13 | `giahuy.ly@gmail.com` | Member 3 | Lý Gia Huy | | only expired packages (Gym 3 months, Spa used): check-in is refused |
| 14 | `vy.bui@gmail.com` | Member 4 | Bùi Khánh Vy | | Gold; Gym 12 months and PT (7 sessions left) valid; PT session on D+3, booking request on D+16 |
| 16 | `han.phan@gmail.com` | Member 5 | Phan Ngọc Hân | | PT package still valid but used up (0 sessions left) |

## 8. Notes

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
