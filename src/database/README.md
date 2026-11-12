# FITLife – Database

Microsoft SQL Server scripts for the FITLife database (`FITLifeDB`): the 30 tables of the Master Logical Schema, integrity rules, derived-attribute views and demo data. The folder layout follows Figure 28 of the Software Architecture Document (`src/database`, next to `src/client` and `src/server`).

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
│   ├── 01-create-tables.sql             30 tables, PK/FK/UNIQUE/CHECK, filtered unique indexes. DROPS all tables first
│   └── 02-unique-indexed-views.sql      Indexed views with UNIQUE indexes: no PT / member / Yoga coach double booking
├── triggers/
│   └── 03-integrity-triggers.sql        Cross-table rules (roles, package type, stock, paid payroll), errors 50001–50014
├── views/
│   └── 04-derived-views.sql             Derived attributes (status, totals, points, net pay, commission)
├── procedures/                          Stored procedures for critical transactions (none yet)
├── migrations/                          Change scripts for an already deployed database (none yet, see section 6)
└── seed/
    └── 05-demo-seed.sql                 Demo data from the FITLife Mock Data + verification queries
```

The number in each file name is the global run order. Files are kebab-case, as required by the SAD naming conventions.

Related design documents in `docs/analysis and design/`: *FITLife Conceptual And Logical Design v1.1* (Table 24 schema, Table 25 constraints) and `FITLife_Logical_ERD.html` (page "logical v2.0"). The seed comes from the FITLife Mock Data document (snapshot 2026-11-04), which is not yet stored in the repository.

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

The AI assistant will get its own SELECT-only login on approved views (created with the AI module). Table and column names follow *FITLife Conceptual and Logical Design v1.1*, Table 24 (UPPER_SNAKE tables, PascalCase columns).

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

Repeat for each file, in this order: `schema\00`, `schema\01`, `schema\02`, `triggers\03`, `views\04`, `seed\05`. `-f 65001` reads the files as UTF-8; `-b` stops on error.

### Option 3 – SSMS / Azure Data Studio

Open and execute the six files in the same order. If Vietnamese text looks broken, reopen the file with UTF-8 encoding.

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

- `triggers/03` and `views/04` use `CREATE OR ALTER`: you can re-run them alone after editing, without losing data.
- `schema/02` drops and recreates its indexed views; it is safe to re-run on existing data **only if** the data has no double booking.
- `schema/01` deletes everything: run the whole chain again (`run-all.ps1`).
- `seed/05` only runs on an empty database; otherwise it stops with error 50100.

## 5. Verifying the seed

The end of `seed/05-demo-seed.sql` prints verification queries. Expected results:

| Check | Expected |
|---|---|
| 2026 cycle points, members 1–4 (`vw_Member_CurrentCyclePoints`) | 138 / 40 / 21 / 122 |
| Amount due, invoices 1–7 (`vw_Invoice_Totals.TotalPayable`) | 8,845,200 / 2,322,000 / 5,940,000 / 4,374,000 / 307,800 / 13,273,200 / 162,000 |
| Net pay, payrolls 1–4 (`vw_Payroll_NetPay`) | 10,065,700 / 8,833,700 / 300,000 / 10,000,000 |
| Commission reconciliation (`vw_Payroll_Reconciliation`) | `Difference = 0` for all 4 payrolls |
| Subscription status on 2026-11-04 (`fn_Subscription_Status`) | 1 OutOfSessions, 2 Expired, 3 OutOfSessions (Spa ticket), 4–7 Valid |
| Used sessions check (`vw_Subscription_UsedSessionsCheck`) | `Difference = 0` (subscription 1 = 10, subscription 7 = 2) |

## 6. Changing the schema

- **During development** (before the first deployment): edit the files in `schema/`, `triggers/` or `views/` directly and rebuild with `run-all.ps1`. Tell the team, because everyone has to rebuild.
- **After deployment** (Azure SQL with real data): never rebuild. Add a script to `migrations/` named `NNN-short-description.sql` (`001-add-member-photo-url.sql`) that changes the existing database without losing data, and update the files in `schema/` too so a fresh build gives the same result.
- New stored procedures go to `procedures/` with the next free number, e.g. `06-...sql`; `run-all.ps1` picks them up automatically.

## 7. Notes

- **Demo password:** all 14 seeded accounts use `abc123` (stored as bcrypt). Development only.
- **Derived attributes** are computed by views, not stored: subscription status (`fn_Subscription_Status(@AsOfDate)`, `vw_Subscription_Status`), invoice line amount and sales commission (`vw_InvoiceLine`), invoice totals and points (`vw_Invoice_Totals`), cycle points and tier (`vw_Member_CyclePoints`, `vw_Member_CurrentCyclePoints`), net pay (`vw_Payroll_NetPay`), check-in and stock status (`vw_CheckIn_Status`, `vw_Stock_Status`), commission sources (`vw_Commission_Detail`, `vw_Commission_ByMonth`).
- **Stored but service-maintained values:** `SUBSCRIPTION.UsedSessions` (+1 when a PT appointment is completed or a Spa ticket is used; checked by `vw_Subscription_UsedSessionsCheck`) and `PAYROLL.TotalCommission` (fixed when payroll is calculated; checked by `vw_Payroll_Reconciliation`). **Known deviation:** Logical Design v1.1 (Tables 24 and 26) treats `TotalCommission` as derived; storing it is a team decision so a paid payroll never changes, and the design document still needs to be updated to match. A payroll with status `Paid` cannot be changed (trigger, error 50014).
- **Month of PT/Yoga commission** comes from `AppointmentDate` / `SessionDate`, because there is no confirmation-time column.
- **Rules left to the backend service layer** (not expressible as constraints): Yoga capacity, updating `BRANCH_STOCK.QuantityOnHand` together with `STOCK_TRANSACTION`, a branch manager being assigned to that branch, no overlapping assignments/agreements, no two time slots with the same start and end time. The full list is at the end of `triggers/03-integrity-triggers.sql`.
- **`ARITHABORT ON`** is required for every session that writes to tables used by the indexed views. The scripts set it; the backend sets `enableArithAbort: true`.
