-- =========================================================================
-- FITLife | schema/02-unique-indexed-views.sql
-- Indexed view (WITH SCHEMABINDING + UNIQUE CLUSTERED INDEX):
--   A. rang buoc UNIQUE lien bang (an toan khi nhieu nguoi dat cung luc)
--   B. tong hop doanh thu nhanh theo ngay (REV-03), thay cho bang tong hop
-- Chay SAU schema/01-create-tables.sql. Chay lai nhieu lan duoc.
-- Luu y: moi phien ghi du lieu vao cac bang co indexed view phai bat ARITHABORT ON
--        (driver mssql/tedious: de enableArithAbort = true; sqlcmd/SSMS: cac SET ben duoi).
-- =========================================================================
USE FITLifeDB;
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;
GO

-- =========================================================================
-- A. CHONG TRUNG LICH
--    PT trung lich (cung WorkSchedule + TimeSlot) da duoc chan bang filtered unique index
--    UQ_PTAP_Slot tren PT_APPOINTMENT (schema/01).
-- =========================================================================

-- A1. Mot hoi vien khong co 2 lich hen PT chua huy cung ngay + cung khung gio (PT-03)
--     Chu goi lay qua INVOICE.MemberID, ngay lay qua WORK_SCHEDULE.WorkDate.
DROP VIEW IF EXISTS dbo.vw_Member_PTSlot;
GO
CREATE VIEW dbo.vw_Member_PTSlot WITH SCHEMABINDING AS
SELECT i.MemberID      AS MemberID,
       ws.WorkDate     AS WorkDate,
       a.TimeSlotID    AS TimeSlotID,
       a.AppointmentID AS AppointmentID
FROM dbo.PT_APPOINTMENT a
JOIN dbo.PURCHASED_PACKAGE pp ON pp.PurchasedPackageID = a.PurchasedPackageID
JOIN dbo.INVOICE i            ON i.InvoiceID = pp.InvoiceID
JOIN dbo.WORK_SCHEDULE ws     ON ws.WorkScheduleID = a.WorkScheduleID
WHERE a.Status <> 'Cancelled';
GO
CREATE UNIQUE CLUSTERED INDEX UQ_vw_Member_PTSlot ON dbo.vw_Member_PTSlot(MemberID, WorkDate, TimeSlotID);
GO

-- =========================================================================
-- B. DOANH THU THEO CHI NHANH + NGAY (REV-01, REV-03)
--    INVOICE la nguon su that; view duoc SQL Server tu cap nhat khi them hoa don.
--    Doc bang WITH (NOEXPAND) (ban Express/Standard khong tu dung indexed view): xem views/04.
-- =========================================================================
DROP VIEW IF EXISTS dbo.vw_BranchDailyRevenue;
GO
CREATE VIEW dbo.vw_BranchDailyRevenue WITH SCHEMABINDING AS
SELECT i.BranchID                  AS BranchID,
       CAST(i.IssuedAt AS DATE)    AS RevenueDate,
       SUM(i.TotalAmount)          AS TotalRevenue,
       COUNT_BIG(*)                AS InvoiceCount
FROM dbo.INVOICE i
GROUP BY i.BranchID, CAST(i.IssuedAt AS DATE);
GO
CREATE UNIQUE CLUSTERED INDEX UQ_vw_BranchDailyRevenue ON dbo.vw_BranchDailyRevenue(BranchID, RevenueDate);
GO
