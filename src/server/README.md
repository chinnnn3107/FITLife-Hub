# FITLife – Backend & Database Setup

This document explains how to set up the Microsoft SQL Server database for FITLife (Task A). The Node.js/Express backend section will be added in Task B.

## 1. Database

### 1.1 Requirements

- Microsoft SQL Server **2019 or later** (local install, Express, or Docker).
- A tool to run the scripts: `sqlcmd` (recommended) or SSMS / Azure Data Studio.
- **SQL Server Authentication** enabled (Mixed Mode). Windows Authentication is not used because connecting to it from Node.js is more complicated.

### 1.2 Folder structure

```
src/server/database/
├── 00_create_database.sql   Creates the FITLifeDB database (if it does not exist)
├── 01_create_tables.sql     30 tables, PK/FK/UNIQUE/CHECK, filtered unique indexes. DELETES existing data when re-run
├── 02_integrity_rules.sql   Indexed views (anti-double-booking) and cross-table validation triggers
├── 03_create_views.sql      Derived attributes: package status, sessions used, line amount, invoice totals, points, net salary, ...
└── 04_seed.sql              Sample data from the FITLife Mock Data document
```

Related design documents (in `docs/analysis and design/`):

- `FITLife-conceptual.json`, `FITLife-logical.json`: conceptual design and Master Logical Schema.
- `FITLife_Mock_Data.md`: source data for `04_seed.sql` (this file still needs to be added to that folder).

### 1.3 Connection

| Setting | Example | Notes |
|---|---|---|
| Server | `localhost`, `localhost,1433`, `localhost\SQLEXPRESS` | Differs per machine. A named instance needs the SQL Browser service running |
| Authentication | SQL login (user + password) | Prefer a dedicated login such as `fitlife_app` over `sa` for the application |
| Database name | `FITLifeDB` | **Must be exactly this name**, because the scripts contain `USE FITLifeDB` |

For local connections, ODBC Driver 18 encrypts by default, so `sqlcmd` needs `-C` (trust server certificate). The Node.js driver needs `trustServerCertificate: true` (configured in Task B).

Connection values must not be committed. Each member keeps their own (the backend will read them from a `.env` file).

Create a login for the application (optional; run after step 00 with an administrator account; replace `<password>`):

```sql
CREATE LOGIN fitlife_app WITH PASSWORD = '<password>', CHECK_POLICY = OFF;
USE FITLifeDB;
CREATE USER fitlife_app FOR LOGIN fitlife_app;
ALTER ROLE db_owner ADD MEMBER fitlife_app;
```

### 1.4 Initialize and seed

Run the scripts in order, **00 → 04**.

**Option 1 – sqlcmd (recommended).** Open PowerShell in `src/server/database`:

```powershell
$server = "localhost"          # change to match your machine
$user   = "sa"                 # or fitlife_app (after creating the login in 1.3; step 00 needs admin rights)
$pass   = "<password>"

$files = "00_create_database.sql","01_create_tables.sql","02_integrity_rules.sql","03_create_views.sql","04_seed.sql"
foreach ($f in $files) {
    Write-Host "==> $f"
    sqlcmd -S $server -U $user -P $pass -C -f 65001 -b -i $f
    if ($LASTEXITCODE -ne 0) { Write-Host "Error in $f, stopping."; break }
}
```

- `-f 65001`: read the files as UTF-8 (required so Vietnamese text is not corrupted).
- `-b`: stop immediately on error.

**Option 2 – SSMS / Azure Data Studio.** Open and execute each file in order, 00 → 04. The files are saved as UTF-8; if Vietnamese text looks corrupted, reopen the file with UTF-8 encoding.

### 1.5 Re-run / reset

- Re-running **01** drops every table and all data. Afterwards 02, 03 and 04 must be run again.
- `04_seed.sql` only runs on an empty database; if data already exists it stops with error 50100.
- To rebuild from scratch: run 01 → 02 → 03 → 04.

### 1.6 Verifying the seed

The end of `04_seed.sql` contains verification SELECT statements. Expected results:

| Check | Expected |
|---|---|
| 2026 cycle points (HoiVienID 1–4) | 138 / 40 / 21 / 122 |
| Net salary of payroll 1–4 | 10,065,700 / 8,833,700 / 300,000 / 10,000,000 |
| Commission reconciliation (`vw_BangLuong_DoiSoat`) | `ChenhLech = 0` for all 4 payrolls |
| Amount due for HD1…HD7 | 8,845,200 / 2,322,000 / 5,940,000 / 4,374,000 / 307,800 / 13,273,200 / 162,000 |
| Package status on 2026-11-04 | DK1 HetSoBuoi, DK2 HetHan, DK3 HetHan (see 1.8), DK4–DK7 ConHan |

### 1.7 Derived attributes

The following are **not stored as columns**; they are computed by views/functions in `03_create_views.sql`:

| Attribute | View / function |
|---|---|
| Package status, sessions used/remaining | `fn_DangKyGoi_TrangThai(@Ngay)`, `vw_DangKyGoi_TrangThai` |
| Invoice line amount, sales commission | `vw_ChiTietHoaDon` |
| Subtotal, tier discount, amount due, loyalty points per invoice | `vw_HoaDon_TongTien` |
| Cycle points and tier by points | `vw_HoiVien_DiemChuKy`, `vw_HoiVien_DiemChuKyHienTai` |
| Net salary | `vw_BangLuong_ThucLanh` |
| Check-in status, stock status | `vw_CheckIn_TrangThai`, `vw_TonKho_TrangThai` |
| Commission/fee sources, payroll reconciliation | `vw_HoaHong_ChiTiet`, `vw_HoaHong_TheoThang`, `vw_BangLuong_DoiSoat` |

### 1.8 Known notes

- **Demo account password:** all 14 accounts in the seed use the password `abc123` (stored as bcrypt). For development only; it is unrelated to the SQL Server password.
- **`BANGLUONG.TongHoaHong`** is a value fixed when payroll is calculated. It is written by the service and never entered by hand. A payroll with status `DaThanhToan` cannot be modified (a trigger blocks it). Use `vw_BangLuong_DoiSoat` to compare it with the source data.
- **Spa ticket:** `SoBuoiDaDung` only counts completed PT appointments, so a Spa ticket is either `ConHan` or `HetHan`. Package DK3 is `HetSoBuoi` in the Mock Data but the seed yields `HetHan`.
- **Month of PT/Yoga commission** is taken from `NgayHen`/`NgayHoc`, since there is no confirmation-timestamp column.
- **Rules left to the service layer** (cannot be expressed with CHECK/triggers): Yoga class capacity, overlapping time slots, work-schedule dates falling within the assignment period, a branch manager being assigned to that branch, and updating `SoLuongTon` together with writing `GIAODICHKHO`. The full list is at the end of `02_integrity_rules.sql`.
- **`ARITHABORT ON`:** every session that writes to tables with indexed views must have `ARITHABORT ON`. With the `mssql`/`tedious` driver, set `enableArithAbort: true`.

## 2. Backend

*To be added in Task B (project structure, environment variables, running locally, health check).*
