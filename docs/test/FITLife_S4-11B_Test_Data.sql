-- =========================================================================
-- FITLife | S4-11B test data for the PT booking use cases (UC 2.10-2.17, 2.28, 2.47-2.49)
-- Adds what the demo seed does not have ("Test data" sheet of FITLife_S4-06B_Test_Cases.xlsx):
--   PP-A  Adam (M1)  PT 1-on-1, 10 sessions, training plan uploaded
--   PP-B  Betty (M2) PT package with RemainingSessions = 0
--   PP-C  Peter (M3) PT package that ended before D (Expired)
--   M5-M11  test06b.m5 ... test06b.m11@gmail.com, each with a PT package (M7, M8: no training plan)
--   INS-2   test06b.ins2@gmail.com, second Instructor of branch 1
-- D (test date) = the first Tuesday at least 5 days after the day this file runs; it is printed at the end.
-- PT-1 James Parker works the EVENING shift at branch 2 (seed), so his slots are 17:00-21:00, not 10:00.
-- Same way as the seed and S4-11A: members by sp_CreateMember, packages by sp_CreateInvoice (branch 1,
-- Receptionist Emily), appointments and requests by the business procedures with an explicit @Now.
-- Password of the new accounts = demo password of the seed (hash copied from Adam's account).
-- PlanURL keys are written as plans/test06b/<id>.pdf; no file is stored, so downloading those plans returns 404
-- (upload a real PDF through UC 2.49 when a test needs the file).
-- Part 2 creates the appointments of TODAY (APT-3 to APT-7): run it on the test day, between 10:00 and 21:00.
-- Run AFTER src/database/run-all.ps1 (and optionally S4-11A), once. To run again: run-all.ps1, then this file.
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
SET XACT_ABORT ON;
SET NOCOUNT ON;
GO

IF EXISTS (SELECT 1 FROM dbo.ACCOUNT WHERE Email LIKE 'test06b.%@gmail.com')
    THROW 50998, 'S4-11B test data already exists. Run src/database/run-all.ps1 first, then this file.', 1;

BEGIN TRANSACTION;

DECLARE @hash VARCHAR(255) = (SELECT PasswordHash FROM dbo.ACCOUNT WHERE Email = 'adam.nelson@gmail.com');
DECLARE @today DATE = CAST(GETDATE() AS DATE);
-- First Tuesday on or after today + 5 days (DATEDIFF from a Monday does not depend on SET DATEFIRST).
DECLARE @D DATE = DATEADD(DAY, 5, @today);
SET @D = DATEADD(DAY, (8 - DATEDIFF(DAY, '19000101', @D) % 7) % 7, @D);
DECLARE @bookAt DATETIME = DATEADD(HOUR, 9, CAST(DATEADD(DAY, -3, @D) AS DATETIME)); -- D-3 09:00

DECLARE @inv INT, @pp INT, @memberId INT, @appt INT, @req INT, @ws INT, @emp INT;

-- ---------- 1. PT packages of the seed members M1-M3 ----------
EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = 1, @PaymentMethod = 'Cash',
     @Packages = N'[{"packageId":4}]', @InvoiceID = @inv OUTPUT;                                   -- PP-A
DECLARE @ppA INT = (SELECT PurchasedPackageID FROM dbo.PURCHASED_PACKAGE WHERE InvoiceID = @inv);
UPDATE dbo.PURCHASED_PACKAGE SET PlanURL = 'plans/test06b/' + CAST(@ppA AS VARCHAR(10)) + '.pdf' WHERE PurchasedPackageID = @ppA;

EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = 2, @PaymentMethod = 'Cash',
     @Packages = N'[{"packageId":4}]', @InvoiceID = @inv OUTPUT;                                   -- PP-B
UPDATE dbo.PURCHASED_PACKAGE SET RemainingSessions = 0 WHERE InvoiceID = @inv;

-- PP-C: bought 200 days ago, the 180-day package ended before D
DECLARE @issuedC DATETIME = DATEADD(DAY, -200, GETDATE());
EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = 3, @PaymentMethod = 'Cash',
     @Packages = N'[{"packageId":4}]', @IssuedAt = @issuedC, @InvoiceID = @inv OUTPUT;            -- PP-C

-- ---------- 2. Members M5-M11 with a PT package (M9-M11 also a Group Class package) ----------
DECLARE @people TABLE (Code VARCHAR(5) PRIMARY KEY, Ord INT, FullName NVARCHAR(100), Gender VARCHAR(10),
                       HasPlan BIT, Packages NVARCHAR(100), MemberID INT NULL, PtPackageID INT NULL, GroupPackageID INT NULL);
INSERT INTO @people (Code, Ord, FullName, Gender, HasPlan, Packages) VALUES
('M5' , 5, N'Test06B Member Five'  , 'Female', 1, N'[{"packageId":4}]'),
('M6' , 6, N'Test06B Member Six'   , 'Male'  , 1, N'[{"packageId":4}]'),
('M7' , 7, N'Test06B Member Seven' , 'Female', 0, N'[{"packageId":4}]'),
('M8' , 8, N'Test06B Member Eight' , 'Male'  , 0, N'[{"packageId":4}]'),
('M9' , 9, N'Test06B Member Nine'  , 'Female', 1, N'[{"packageId":4},{"packageId":3}]'),
('M10',10, N'Test06B Member Ten'   , 'Male'  , 1, N'[{"packageId":4},{"packageId":3}]'),
('M11',11, N'Test06B Member Eleven', 'Female', 1, N'[{"packageId":4},{"packageId":3}]');

DECLARE @ord INT = 5, @code VARCHAR(5), @email VARCHAR(100), @name NVARCHAR(100),
        @gender VARCHAR(10), @phone VARCHAR(15), @nid VARCHAR(12), @packages NVARCHAR(100);
WHILE @ord <= 11
BEGIN
    SELECT @code = Code, @name = FullName, @gender = Gender, @packages = Packages FROM @people WHERE Ord = @ord;
    SET @email = 'test06b.' + LOWER(@code) + '@gmail.com';
    SET @phone = '09772000' + RIGHT('0' + CAST(@ord AS VARCHAR(2)), 2);
    SET @nid = '0793002000' + RIGHT('0' + CAST(@ord AS VARCHAR(2)), 2);
    EXEC dbo.sp_CreateMember @Email = @email, @PasswordHash = @hash, @FullName = @name, @PhoneNumber = @phone,
         @NationalID = @nid, @Gender = @gender, @DateOfBirth = '2000-01-01', @RegisteredDate = @today,
         @MemberID = @memberId OUTPUT;
    EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = @memberId, @PaymentMethod = 'Cash',
         @Packages = @packages, @InvoiceID = @inv OUTPUT;
    UPDATE p SET MemberID = @memberId,
           PtPackageID = (SELECT pp.PurchasedPackageID FROM dbo.PURCHASED_PACKAGE pp JOIN dbo.PACKAGE k ON k.PackageID = pp.PackageID
                           WHERE pp.InvoiceID = @inv AND k.PackageType = 'PT'),
           GroupPackageID = (SELECT pp.PurchasedPackageID FROM dbo.PURCHASED_PACKAGE pp JOIN dbo.PACKAGE k ON k.PackageID = pp.PackageID
                              WHERE pp.InvoiceID = @inv AND k.PackageType = 'GroupClass')
    FROM @people p WHERE Code = @code;
    SET @ord = @ord + 1;
END;

UPDATE pp SET PlanURL = 'plans/test06b/' + CAST(pp.PurchasedPackageID AS VARCHAR(10)) + '.pdf'
FROM dbo.PURCHASED_PACKAGE pp JOIN @people p ON p.PtPackageID = pp.PurchasedPackageID
WHERE p.HasPlan = 1;

-- ---------- 3. Work schedules ----------
-- James (3, evening, branch 2) and Olivia (4, morning, branch 1) work every day of the week of D
-- (the seed already adds the next 14 days; a missing day is added here).
DECLARE @day DATE = DATEADD(DAY, -1, @D);                                                     -- Monday of the week of D
WHILE @day <= DATEADD(DAY, 5, @D)
BEGIN
    INSERT INTO dbo.WORK_SCHEDULE (EmployeeID, ShiftID, WorkDate, Status)
    SELECT x.EmployeeID, x.ShiftID, @day, 'Scheduled'
    FROM (VALUES (3, 3), (4, 1)) AS x(EmployeeID, ShiftID)
    WHERE NOT EXISTS (SELECT 1 FROM dbo.WORK_SCHEDULE w WHERE w.EmployeeID = x.EmployeeID AND w.WorkDate = @day
                        AND w.ShiftID = x.ShiftID AND w.Status = 'Scheduled');
    SET @day = DATEADD(DAY, 1, @day);
END;

-- PT-2 Olivia: one CANCELLED schedule on D (afternoon). The trigger accepts only a new Scheduled row.
INSERT INTO dbo.WORK_SCHEDULE (EmployeeID, ShiftID, WorkDate, Status) VALUES (4, 2, @D, 'Scheduled');
UPDATE dbo.WORK_SCHEDULE SET Status = 'Cancelled' WHERE WorkScheduleID = SCOPE_IDENTITY();

-- ---------- 4. Appointments in the week of D (booked on D-3 09:00, PT-1 James; slot id = hour - 5) ----------
DECLARE @james TABLE (WorkDate DATE PRIMARY KEY, WorkScheduleID INT);
INSERT INTO @james SELECT WorkDate, MIN(WorkScheduleID) FROM dbo.WORK_SCHEDULE
WHERE EmployeeID = 3 AND ShiftID = 3 AND Status = 'Scheduled' AND WorkDate BETWEEN DATEADD(DAY, -1, @D) AND DATEADD(DAY, 5, @D)
GROUP BY WorkDate;

DECLARE @m5 INT, @pp5 INT, @m6 INT, @pp6 INT, @m7 INT, @pp7 INT, @m9 INT, @pp9 INT, @m10 INT, @pp10 INT, @m11 INT, @pp11 INT;
SELECT @m5 = MemberID, @pp5 = PtPackageID FROM @people WHERE Code = 'M5';
SELECT @m6 = MemberID, @pp6 = PtPackageID FROM @people WHERE Code = 'M6';
SELECT @m7 = MemberID, @pp7 = PtPackageID FROM @people WHERE Code = 'M7';
SELECT @m9 = MemberID, @pp9 = PtPackageID FROM @people WHERE Code = 'M9';
SELECT @m10 = MemberID, @pp10 = PtPackageID FROM @people WHERE Code = 'M10';
SELECT @m11 = MemberID, @pp11 = PtPackageID FROM @people WHERE Code = 'M11';

-- M5: 3 Booked sessions in the week of D (Mon, Wed, Thu 20:00) -> the weekly limit is reached
SET @ws = (SELECT WorkScheduleID FROM @james WHERE WorkDate = DATEADD(DAY, -1, @D));
EXEC dbo.sp_BookPTAppointment @MemberID = @m5, @PurchasedPackageID = @pp5, @WorkScheduleID = @ws, @TimeSlotID = 15, @Now = @bookAt, @AppointmentID = @appt OUTPUT;
SET @ws = (SELECT WorkScheduleID FROM @james WHERE WorkDate = DATEADD(DAY, 1, @D));
EXEC dbo.sp_BookPTAppointment @MemberID = @m5, @PurchasedPackageID = @pp5, @WorkScheduleID = @ws, @TimeSlotID = 15, @Now = @bookAt, @AppointmentID = @appt OUTPUT;
SET @ws = (SELECT WorkScheduleID FROM @james WHERE WorkDate = DATEADD(DAY, 2, @D));
EXEC dbo.sp_BookPTAppointment @MemberID = @m5, @PurchasedPackageID = @pp5, @WorkScheduleID = @ws, @TimeSlotID = 15, @Now = @bookAt, @AppointmentID = @appt OUTPUT;

-- M6: 1 Booked session on D 18:00 -> the daily limit is reached on D
SET @ws = (SELECT WorkScheduleID FROM @james WHERE WorkDate = @D);
EXEC dbo.sp_BookPTAppointment @MemberID = @m6, @PurchasedPackageID = @pp6, @WorkScheduleID = @ws, @TimeSlotID = 13, @Now = @bookAt, @AppointmentID = @appt OUTPUT;

-- M7: no training plan, 1 Booked assessment session (D+1 19:00) -> PLN-02 refuses a second booking. M8: nothing.
SET @ws = (SELECT WorkScheduleID FROM @james WHERE WorkDate = DATEADD(DAY, 1, @D));
EXEC dbo.sp_BookPTAppointment @MemberID = @m7, @PurchasedPackageID = @pp7, @WorkScheduleID = @ws, @TimeSlotID = 14, @Now = @bookAt, @AppointmentID = @appt OUTPUT;

-- APT-1: M1 with PT-1, Booked, D+1 17:00. APT-2: M9 with PT-1, Booked, D+1 18:00.
EXEC dbo.sp_BookPTAppointment @MemberID = 1, @PurchasedPackageID = @ppA, @WorkScheduleID = @ws, @TimeSlotID = 12, @Now = @bookAt, @AppointmentID = @appt OUTPUT;
EXEC dbo.sp_BookPTAppointment @MemberID = @m9, @PurchasedPackageID = @pp9, @WorkScheduleID = @ws, @TimeSlotID = 13, @Now = @bookAt, @AppointmentID = @appt OUTPUT;

-- ---------- 5. Booking requests for D 10:00-11:00 (slot 5): M9 branch 2 (PT-1), M10 branch 1, M11 any branch ----------
-- A request is accepted only when no PT is free (REQ-01). Branch 2 has no PT in the morning; at branch 1
-- Olivia is taken by APT-FREE (Mia, PP 7). Cancelling APT-FREE frees the slot and emails M10 and M11 (UC 2.48).
SET @ws = (SELECT MIN(WorkScheduleID) FROM dbo.WORK_SCHEDULE WHERE EmployeeID = 4 AND ShiftID = 1 AND WorkDate = @D AND Status = 'Scheduled');
EXEC dbo.sp_BookPTAppointment @MemberID = 4, @PurchasedPackageID = 7, @WorkScheduleID = @ws, @TimeSlotID = 5, @Now = @bookAt, @AppointmentID = @appt OUTPUT;
DECLARE @reqAt DATETIME = DATEADD(MINUTE, 5, @bookAt);
EXEC dbo.sp_CreateBookingRequest @MemberID = @m9, @PurchasedPackageID = @pp9, @RequestedDate = @D, @TimeSlotID = 5, @BranchID = 2, @Now = @reqAt, @RequestID = @req OUTPUT;
EXEC dbo.sp_CreateBookingRequest @MemberID = @m10, @PurchasedPackageID = @pp10, @RequestedDate = @D, @TimeSlotID = 5, @BranchID = 1, @Now = @reqAt, @RequestID = @req OUTPUT;
EXEC dbo.sp_CreateBookingRequest @MemberID = @m11, @PurchasedPackageID = @pp11, @RequestedDate = @D, @TimeSlotID = 5, @Now = @reqAt, @RequestID = @req OUTPUT;

-- ---------- 6. INS-2 and GC-1: a Scheduled session on D 18:00 (Sophia, branch 1) with 3 registrations ----------
EXEC dbo.sp_CreateEmployee @Email = 'test06b.ins2@gmail.com', @PasswordHash = @hash, @FullName = N'Test06B Instructor Two',
     @PhoneNumber = '0977200021', @Role = 'Instructor', @BaseSalary = 8000000, @HireDate = @today, @BranchID = 1,
     @EmployeeID = @emp OUTPUT;
INSERT INTO dbo.GROUP_SESSION (SessionDate, GroupClassID, EmployeeID, TimeSlotID, Capacity, Status)
VALUES (@D, 2, 11, 13, 20, 'Scheduled');
DECLARE @gs INT = SCOPE_IDENTITY(), @gpp INT;
SET @ord = 9;
WHILE @ord <= 11
BEGIN
    SELECT @memberId = MemberID, @gpp = GroupPackageID FROM @people WHERE Ord = @ord;
    EXEC dbo.sp_RegisterGroupSession @MemberID = @memberId, @GroupSessionID = @gs, @PurchasedPackageID = @gpp, @Now = @bookAt;
    SET @ord = @ord + 1;
END;

COMMIT TRANSACTION;
GO

-- =========================================================================
-- Part 2: appointments of TODAY (UC 2.12 AF, 2.13, 2.17). Run on the test day, between 10:00 and 21:00.
--   APT-3 : M1  with PT-2 Olivia, today 07:00 -> started (cannot be cancelled)
--   APT-4 : M10 with Olivia, today 08:00, branch 1 -> started (absence can be recorded)
--   APT-5 : M11 with Olivia, today 09:00, branch 1 -> started
--   APT-6 : M6  with Olivia, today 06:00 -> ended (can be completed). James works evenings, so PT-2 is used.
--   APT-7 : M5  with PT-1 James, today 21:00 -> not ended
-- Booked at 05:00 today, before every slot.
-- =========================================================================
BEGIN TRANSACTION;
DECLARE @today DATE = CAST(GETDATE() AS DATE);
DECLARE @at DATETIME = DATEADD(HOUR, 5, CAST(@today AS DATETIME));
INSERT INTO dbo.WORK_SCHEDULE (EmployeeID, ShiftID, WorkDate, Status)
SELECT x.EmployeeID, x.ShiftID, @today, 'Scheduled'
FROM (VALUES (3, 3), (4, 1)) AS x(EmployeeID, ShiftID)
WHERE NOT EXISTS (SELECT 1 FROM dbo.WORK_SCHEDULE w WHERE w.EmployeeID = x.EmployeeID AND w.WorkDate = @today
                    AND w.ShiftID = x.ShiftID AND w.Status = 'Scheduled');
DECLARE @olivia INT = (SELECT MIN(WorkScheduleID) FROM dbo.WORK_SCHEDULE WHERE EmployeeID = 4 AND ShiftID = 1 AND WorkDate = @today AND Status = 'Scheduled');
DECLARE @james INT = (SELECT MIN(WorkScheduleID) FROM dbo.WORK_SCHEDULE WHERE EmployeeID = 3 AND ShiftID = 3 AND WorkDate = @today AND Status = 'Scheduled');

DECLARE @apt TABLE (Code VARCHAR(5), MemberEmail VARCHAR(100), WorkScheduleID INT, TimeSlotID INT);
INSERT INTO @apt VALUES
('APT-3', 'adam.nelson@gmail.com'    , @olivia, 2),
('APT-4', 'test06b.m10@gmail.com'    , @olivia, 3),
('APT-5', 'test06b.m11@gmail.com'    , @olivia, 4),
('APT-6', 'test06b.m6@gmail.com'     , @olivia, 1),
('APT-7', 'test06b.m5@gmail.com'     , @james , 16);

DECLARE @code VARCHAR(5) = 'APT-3', @memberId INT, @pp INT, @ws INT, @slot INT, @appt INT;
WHILE @code IS NOT NULL
BEGIN
    SELECT @memberId = m.MemberID, @ws = a.WorkScheduleID, @slot = a.TimeSlotID,
           @pp = (SELECT TOP 1 p.PurchasedPackageID FROM dbo.fn_PurchasedPackage_State(@today) p
                   JOIN dbo.PACKAGE k ON k.PackageID = p.PackageID
                  WHERE p.MemberID = m.MemberID AND k.PackageType = 'PT' AND p.PlanURL IS NOT NULL AND p.State = 'Valid'
                  ORDER BY p.PurchasedPackageID DESC)
    FROM @apt a JOIN dbo.ACCOUNT c ON c.Email = a.MemberEmail JOIN dbo.MEMBER m ON m.AccountID = c.AccountID
    WHERE a.Code = @code;
    EXEC dbo.sp_BookPTAppointment @MemberID = @memberId, @PurchasedPackageID = @pp, @WorkScheduleID = @ws,
         @TimeSlotID = @slot, @Now = @at, @AppointmentID = @appt OUTPUT;
    SET @code = (SELECT MIN(Code) FROM @apt WHERE Code > @code);
END;
COMMIT TRANSACTION;
GO

-- Check: the test date D, the new packages and the PT appointments / requests from today on.
DECLARE @D DATE = DATEADD(DAY, 5, CAST(GETDATE() AS DATE));
SET @D = DATEADD(DAY, (8 - DATEDIFF(DAY, '19000101', @D) % 7) % 7, @D);
SELECT @D AS TestDateD, DATEADD(DAY, -1, @D) AS WeekOfD_Monday;

SELECT m.MemberID, m.FullName, a.Email, p.PurchasedPackageID, p.PackageName, p.StartDate, p.EndDate,
       p.RemainingSessions, p.PlanURL, p.State
FROM dbo.fn_PurchasedPackage_State(CAST(GETDATE() AS DATE)) p
JOIN dbo.MEMBER m ON m.MemberID = p.MemberID
JOIN dbo.ACCOUNT a ON a.AccountID = m.AccountID
WHERE a.Email LIKE 'test06b.%' OR (m.MemberID IN (1, 2, 3) AND p.PackageName LIKE N'PT%' AND p.PurchasedPackageID > 7)
ORDER BY m.MemberID, p.PurchasedPackageID;

SELECT d.AppointmentID, d.WorkDate, d.StartTime, d.TrainerName, d.MemberName, d.BranchName, d.Status
FROM dbo.vw_PTAppointment_Detail d
WHERE d.WorkDate >= CAST(GETDATE() AS DATE)
ORDER BY d.WorkDate, d.StartTime;

SELECT r.RequestID, m.FullName, r.RequestedDate, r.TimeSlotID, r.BranchID, r.Status
FROM dbo.BOOKING_REQUEST r
JOIN dbo.PURCHASED_PACKAGE pp ON pp.PurchasedPackageID = r.PurchasedPackageID
JOIN dbo.INVOICE v ON v.InvoiceID = pp.InvoiceID
JOIN dbo.MEMBER m ON m.MemberID = v.MemberID
WHERE r.RequestedDate >= CAST(GETDATE() AS DATE)
ORDER BY r.RequestedDate, r.TimeSlotID;
GO
