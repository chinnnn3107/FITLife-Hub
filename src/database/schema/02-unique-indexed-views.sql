-- =========================================================================
-- FITLife | schema/02-unique-indexed-views.sql
-- Rang buoc UNIQUE lien bang bang indexed view + UNIQUE CLUSTERED INDEX
-- -> chong trung lich (an toan khi nhieu nguoi dat cung luc).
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
-- A. INDEXED VIEW CHONG TRUNG LICH
-- =========================================================================

-- A1. Mot PT khong co 2 lich hen (chua huy) cung ngay + cung khung gio (PT-05)
DROP VIEW IF EXISTS dbo.vw_PT_BookedSlots;
GO
CREATE VIEW dbo.vw_PT_BookedSlots WITH SCHEMABINDING AS
SELECT pc.TrainerID                 AS PTID,
       CAST(l.AppointmentDate AS DATE) AS SlotDate,
       l.TimeSlotID                    AS TimeSlotID
FROM dbo.PT_APPOINTMENT l
JOIN dbo.PT_ASSIGNMENT pc ON pc.PTAssignmentID = l.PTAssignmentID
WHERE l.Status <> 'Cancelled';
GO
CREATE UNIQUE CLUSTERED INDEX UQ_vw_PT_BookedSlots ON dbo.vw_PT_BookedSlots(PTID, SlotDate, TimeSlotID);
GO

-- A2. Mot hoi vien khong co 2 lich hen PT (chua huy) cung ngay + cung khung gio
DROP VIEW IF EXISTS dbo.vw_Member_PTSchedule;
GO
CREATE VIEW dbo.vw_Member_PTSchedule WITH SCHEMABINDING AS
SELECT dk.MemberID                     AS MemberID,
       CAST(l.AppointmentDate AS DATE) AS SlotDate,
       l.TimeSlotID                    AS TimeSlotID
FROM dbo.PT_APPOINTMENT l
JOIN dbo.PT_ASSIGNMENT pc ON pc.PTAssignmentID = l.PTAssignmentID
JOIN dbo.SUBSCRIPTION dk  ON dk.SubscriptionID = pc.SubscriptionID
WHERE l.Status <> 'Cancelled';
GO
CREATE UNIQUE CLUSTERED INDEX UQ_vw_Member_PTSchedule ON dbo.vw_Member_PTSchedule(MemberID, SlotDate, TimeSlotID);
GO

-- A3. Mot giao vien Yoga khong day 2 buoi (chua huy) cung ngay + cung khung gio
DROP VIEW IF EXISTS dbo.vw_YogaCoach_TeachSchedule;
GO
CREATE VIEW dbo.vw_YogaCoach_TeachSchedule WITH SCHEMABINDING AS
SELECT b.CoachID AS CoachID,
       b.SessionDate  AS SlotDate,
       l.TimeSlotID   AS TimeSlotID
FROM dbo.YOGA_SESSION b
JOIN dbo.YOGA_CLASS_SCHEDULE l ON l.YogaClassScheduleID = b.YogaClassScheduleID
WHERE b.Status <> 'Cancelled';
GO
CREATE UNIQUE CLUSTERED INDEX UQ_vw_YogaCoach_TeachSchedule ON dbo.vw_YogaCoach_TeachSchedule(CoachID, SlotDate, TimeSlotID);
GO

-- A4. Mot hoi vien chi dang ky 1 lan cho moi buoi Yoga (YGA-03), du co nhieu goi
DROP VIEW IF EXISTS dbo.vw_Member_YogaRegistration;
GO
CREATE VIEW dbo.vw_Member_YogaRegistration WITH SCHEMABINDING AS
SELECT dk.MemberID     AS MemberID,
       t.YogaSessionID AS YogaSessionID
FROM dbo.YOGA_PARTICIPATION t
JOIN dbo.SUBSCRIPTION dk ON dk.SubscriptionID = t.SubscriptionID
WHERE t.Status = 'Registered';
GO
CREATE UNIQUE CLUSTERED INDEX UQ_vw_Member_YogaRegistration ON dbo.vw_Member_YogaRegistration(MemberID, YogaSessionID);
GO
