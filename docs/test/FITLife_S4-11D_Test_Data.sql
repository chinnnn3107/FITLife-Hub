-- =========================================================================
-- FITLife | docs/test/FITLife_S4-11D_Test_Data.sql
-- SCRUM-99 (S4-06D): test data for the test cases in FITLife_S4-06D_Test_Cases.xlsx
-- (UC 2.6, 2.22, 2.23, 2.40, 2.41, 2.42, 2.43, 2.44, 2.45, 2.46, 2.50, 2.51, 2.52, 2.53).
--
-- STATUS: written from the schema, procedures and seed in the repo, NOT YET EXECUTED. Run it once on a
--         TEST database that was built by run-all.ps1 (schema + triggers + views + procedures + 06-demo-seed.sql)
--         and where nobody has run the cases yet. Read the notes below first.
--
-- HOW TO RUN: SSMS / sqlcmd, one run. Set @D in section 1 (the test day of the group-session cases).
--             Everything is one transaction: if a step fails nothing is saved. Running it twice is refused.
--             Do NOT run it on a database with real data.
--
-- WHAT IT CREATES (codes = "Test data" sheet of the workbook):
--   2  INS-2 (Noah Fischer, branch 1) and an instructor of branch 2 (Lucas Hart, for GS-E)
--   3  M-Exp, M-New, M-Body, M-Tier, M-Dis, LY-1..LY-10 (members)
--   4  M-Exp expired GroupClass package, PP-M (GroupClass package of M-Mia, valid today), PP-Dis (GroupClass package of M-Dis),
--      CR-1..CR-4 (four members with a valid package: the people who stay checked in at branch 2)
--   5  GS-A, GS-B, GS-C, GS-E, GS-F, GS-X, GS-P (past session, Scheduled, slot ended) + M-Mia PT appointment on D 17:00-18:00
--   6  BODY-H (3 measurements of M-Body) and one measurement of M-Betty
--   8  (separate batch at the end) the 4 open check-ins of CR-1..CR-4 at branch 2 and the closing of CI4: the crowd of branch 2 is
--      exactly 4 people. Run it on the day of the UC 2.22 / UC 2.6-02 cases (see the note in section 8).
--   UC 2.40 and UC 2.23 need no extra rows: they use the seed tiers / branches / amenities and create their own
--   rows (Diamond tier, test branch, Massage Room). Section 7 only CHECKS that those names are free.
--
-- NOT CREATED HERE (done by the cases themselves): BR-T, AM-T, TIER-T, new registrations.
-- GS-S1 (seed) is already Completed (06-demo-seed.sql calls sp_CompleteGroupSession); GS-S2 and GS-S3 are Scheduled and ended.
-- All demo accounts use the seed password hash (abc123, dev only).
-- =========================================================================
USE FITLifeDB;          -- change if your test database has another name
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

-- Guards (same batch as the data, so THROW stops the whole script)
IF NOT EXISTS (SELECT 1 FROM dbo.ACCOUNT WHERE Email = 'sophia.ramirez@gmail.com')
    THROW 51000, 'The demo seed (06-demo-seed.sql) is not loaded: sophia.ramirez@gmail.com is missing.', 1;
IF EXISTS (SELECT 1 FROM dbo.ACCOUNT WHERE Email = 'noah.fischer@gmail.com')
    THROW 51001, 'This script has already been run on this database (noah.fischer@gmail.com exists).', 1;

BEGIN TRANSACTION;

-- -------------------------------------------------------------------------
-- 1. PARAMETERS
--    @D = test day of the group-session cases (D in the workbook). It must be AFTER today (the cases need a
--    future, not yet started session). @T = today = the day of testing, used only for body measurements
--    because CK_BM_Date forbids future dates.
-- -------------------------------------------------------------------------
DECLARE @T DATE = CAST(GETDATE() AS DATE);
DECLARE @D DATE = DATEADD(DAY, 1, @T);          -- <== CHANGE to the real test day if it is not tomorrow
IF @D <= @T THROW 51002, '@D must be after today.', 1;

DECLARE @hash VARCHAR(255) = '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u';   -- abc123, dev only
DECLARE @id INT, @inv INT;

-- -------------------------------------------------------------------------
-- 2. INSTRUCTORS: INS-2 (branch 1) and one Instructor of branch 2 (for GS-E)
-- -------------------------------------------------------------------------
DECLARE @Ins2 INT, @InsB2 INT;
EXEC dbo.sp_CreateEmployee @Email = 'noah.fischer@gmail.com', @PasswordHash = @hash, @FullName = N'Noah Fischer',
     @PhoneNumber = '0908111012', @Role = 'Instructor', @BaseSalary = 8000000, @SessionCommission = NULL,
     @HireDate = '2025-08-01', @BranchID = 1, @EmployeeID = @Ins2 OUTPUT;
EXEC dbo.sp_CreateEmployee @Email = 'lucas.hart@gmail.com', @PasswordHash = @hash, @FullName = N'Lucas Hart',
     @PhoneNumber = '0908111013', @Role = 'Instructor', @BaseSalary = 8000000, @SessionCommission = NULL,
     @HireDate = '2025-08-01', @BranchID = 2, @EmployeeID = @InsB2 OUTPUT;

-- -------------------------------------------------------------------------
-- 3. MEMBERS (sp_CreateMember: Silver, 0 points, PointsYear = year of RegisteredDate)
-- -------------------------------------------------------------------------
DECLARE @MExp INT, @MNew INT, @MBody INT, @MTier INT, @MDis INT;
EXEC dbo.sp_CreateMember @Email = 'edward.cole@gmail.com', @PasswordHash = @hash, @FullName = N'Edward Cole',
     @PhoneNumber = '0955000001', @NationalID = '079200000001', @Gender = 'Male', @DateOfBirth = '1996-02-14',
     @RegisteredDate = '2026-03-01', @MemberID = @MExp OUTPUT;
EXEC dbo.sp_CreateMember @Email = 'nora.hill@gmail.com', @PasswordHash = @hash, @FullName = N'Nora Hill',
     @PhoneNumber = '0955000002', @NationalID = '079200000002', @Gender = 'Female', @DateOfBirth = '1999-07-21',
     @RegisteredDate = @T, @MemberID = @MNew OUTPUT;
EXEC dbo.sp_CreateMember @Email = 'brian.walker@gmail.com', @PasswordHash = @hash, @FullName = N'Brian Walker',
     @PhoneNumber = '0944000111', @NationalID = '079200000003', @Gender = 'Male', @DateOfBirth = '1994-10-05',
     @RegisteredDate = '2026-05-01', @MemberID = @MBody OUTPUT;

-- M-Tier: only for TC-UC2.40-10 (Silver, 40 points, PointsYear 2026), so that the case does not change M-Betty.
EXEC dbo.sp_CreateMember @Email = 'tyler.brooks@gmail.com', @PasswordHash = @hash, @FullName = N'Tyler Brooks',
     @PhoneNumber = '0955000003', @NationalID = '079200000004', @Gender = 'Male', @DateOfBirth = '1997-03-09',
     @RegisteredDate = '2026-01-05', @MemberID = @MTier OUTPUT;
UPDATE dbo.MEMBER SET LoyaltyPoints = 40 WHERE MemberID = @MTier;     -- Silver (0) stays; PointsYear = 2026

-- M-Dis: only for TC-UC2.42-11 (the case locks the account of this Member and unlocks it again).
EXEC dbo.sp_CreateMember @Email = 'dana.price@gmail.com', @PasswordHash = @hash, @FullName = N'Dana Price',
     @PhoneNumber = '0955000004', @NationalID = '079200000005', @Gender = 'Female', @DateOfBirth = '1998-11-30',
     @RegisteredDate = @T, @MemberID = @MDis OUTPUT;

-- LY-1..LY-10: members for the year-end job (UC 2.41). PointsYear 2026, points and tier set directly
-- (the point counter is derived data; there is no trigger that forbids setting it in a test database).
-- TierID: 1 = Silver (0), 2 = Gold (100), 3 = Platinum (300) in the demo seed.
DECLARE @ly TABLE (n INT, Points INT, TierID INT);
INSERT INTO @ly (n, Points, TierID) VALUES
 (1,  99, 1), (2, 100, 1), (3, 299, 1), (4, 300, 1),     -- boundaries (case 02), all Silver before the job
 (5, 150, 2), (6,  80, 2), (7, 320, 1),                   -- kept / lowered / raised (case 03)
 (8,   0, 1), (9,   0, 2),                                -- 0 points (case 04)
 (10, 140, 1);                                            -- invoice before the job (case 05)

DECLARE @n INT = 1, @lyId INT, @mail VARCHAR(100), @phone VARCHAR(15), @nid VARCHAR(20), @name NVARCHAR(100);
WHILE @n <= 10
BEGIN
    SET @mail  = 'loyalty' + RIGHT('0' + CAST(@n AS VARCHAR(2)), 2) + '@gmail.com';
    SET @phone = '09660000' + RIGHT('0' + CAST(@n AS VARCHAR(2)), 2);
    SET @nid   = '0792000100' + RIGHT('0' + CAST(@n AS VARCHAR(2)), 2);
    SET @name  = N'Loyalty Test ' + RIGHT('0' + CAST(@n AS NVARCHAR(2)), 2);
    EXEC dbo.sp_CreateMember @Email = @mail, @PasswordHash = @hash, @FullName = @name,
         @PhoneNumber = @phone, @NationalID = @nid, @Gender = 'Male', @DateOfBirth = '1999-01-01',
         @RegisteredDate = '2026-01-05', @MemberID = @lyId OUTPUT;
    UPDATE m SET LoyaltyPoints = l.Points, TierID = l.TierID, PointsYear = 2026
    FROM dbo.MEMBER m JOIN @ly l ON l.n = @n WHERE m.MemberID = @lyId;
    SET @n = @n + 1;
END;

-- -------------------------------------------------------------------------
-- 4. PACKAGES
--    M-Exp: Group Class 6 Months (PackageID 3, 180 days) bought on 01/03/2026 -> ended on 28/08/2026 (before D).
--    PP-M : the same package sold to M-Mia (MemberID 4) today -> valid on D and D+1. Adds 36 points to M-Mia.
--    PP-Dis: the same package sold to M-Dis today -> valid on D and D+1 (TC-UC2.42-11 needs a valid package, so that
--            the account is the only reason for the refusal).
--    Staff of the invoices: Emily Carter (EmployeeID 2, Receptionist of branch 1).
-- -------------------------------------------------------------------------
EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = @MExp, @PaymentMethod = 'Cash',
     @Packages = N'[{"packageId":3}]', @IssuedAt = '2026-03-01T10:00:00', @InvoiceID = @inv OUTPUT;
EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = 4, @PaymentMethod = 'Cash',
     @Packages = N'[{"packageId":3}]', @InvoiceID = @inv OUTPUT;
EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = @MDis, @PaymentMethod = 'Cash',
     @Packages = N'[{"packageId":3}]', @InvoiceID = @inv OUTPUT;

-- CR-1..CR-4: members who stay checked in at branch 2 (section 8). Each one gets a GroupClass package today because the
-- check-in trigger needs a package valid on the check-in date (CHK-03). Their loyalty year is 2026 like every other member.
DECLARE @c INT = 1, @crId INT, @crMail VARCHAR(100), @crPhone VARCHAR(15), @crNid VARCHAR(20), @crName NVARCHAR(100);
WHILE @c <= 4
BEGIN
    SET @crMail  = 'crowd' + RIGHT('0' + CAST(@c AS VARCHAR(2)), 2) + '@gmail.com';
    SET @crPhone = '09770000' + RIGHT('0' + CAST(@c AS VARCHAR(2)), 2);
    SET @crNid   = '0792000200' + RIGHT('0' + CAST(@c AS VARCHAR(2)), 2);
    SET @crName  = N'Crowd Test ' + RIGHT('0' + CAST(@c AS NVARCHAR(2)), 2);
    EXEC dbo.sp_CreateMember @Email = @crMail, @PasswordHash = @hash, @FullName = @crName,
         @PhoneNumber = @crPhone, @NationalID = @crNid, @Gender = 'Female', @DateOfBirth = '1999-01-01',
         @RegisteredDate = '2026-06-01', @MemberID = @crId OUTPUT;
    EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = @crId, @PaymentMethod = 'Cash',
         @Packages = N'[{"packageId":3}]', @InvoiceID = @inv OUTPUT;
    SET @c = @c + 1;
END;

-- -------------------------------------------------------------------------
-- 5. GROUP SESSIONS (direct insert; TR_GroupSession_Rules checks instructor, branch hours, capacity)
--    TimeSlotID = start hour - 5: 09:00 = 4, 10:00 = 5, 17:00 = 12, 18:00 = 13.
--    GS-P is dated T-3 (already ended) and stays Scheduled: UC 2.44 cases 05-09 need an ended Scheduled session that
--    the earlier cases have not completed (GS-S2 and GS-S3 become Completed in TC-UC2.44-01 and 02).
--    GroupClassID: 1 Morning Hatha Yoga, 2 Evening Vinyasa Flow, 3 Zumba Party. INS-1 = EmployeeID 11.
-- -------------------------------------------------------------------------
INSERT INTO dbo.GROUP_SESSION (SessionDate, GroupClassID, EmployeeID, TimeSlotID, Capacity, Status) VALUES
(@D,                  2, 11,     13, 20, 'Scheduled'),   -- GS-A  Evening Vinyasa Flow, D 18:00, INS-1, branch 1
(@D,                  3, @Ins2,  13, 20, 'Scheduled'),   -- GS-B  Zumba Party, D 18:00, INS-2 (same slot as GS-A)
(DATEADD(DAY, 1, @D), 3, 11,      5,  1, 'Scheduled'),   -- GS-C  Zumba Party, D+1 10:00, capacity 1
(@D,                  3, @InsB2,  4, 20, 'Scheduled'),   -- GS-E  Zumba Party, D 09:00, branch 2
(@D,                  1, 11,     12, 20, 'Scheduled'),   -- GS-F  Morning Hatha Yoga, D 17:00, INS-1
(DATEADD(DAY, 2, @D), 2, 11,     13, 20, 'Scheduled');   -- GS-X  (cancelled just below)

UPDATE dbo.GROUP_SESSION SET Status = 'Cancelled'
WHERE SessionDate = DATEADD(DAY, 2, @D) AND GroupClassID = 2 AND EmployeeID = 11 AND TimeSlotID = 13;

INSERT INTO dbo.GROUP_SESSION (SessionDate, GroupClassID, EmployeeID, TimeSlotID, Capacity, Status) VALUES
(DATEADD(DAY, -3, @T), 3, 11, 5, 20, 'Scheduled');   -- GS-P  Zumba Party, T-3 10:00-11:00, INS-1, branch 1, slot ended, still Scheduled

-- M-Mia (MemberID 4, PT package PurchasedPackageID 7) books James Parker (EmployeeID 3, evening shift 3) on D 17:00-18:00,
-- the same slot as GS-F (case TC-UC2.43 overlap). James has no schedule row for D unless the seed loop reached it.
IF NOT EXISTS (SELECT 1 FROM dbo.WORK_SCHEDULE WHERE EmployeeID = 3 AND ShiftID = 3 AND WorkDate = @D AND Status = 'Scheduled')
    INSERT INTO dbo.WORK_SCHEDULE (EmployeeID, ShiftID, WorkDate, Status) VALUES (3, 3, @D, 'Scheduled');
DECLARE @ws INT = (SELECT TOP (1) WorkScheduleID FROM dbo.WORK_SCHEDULE
                   WHERE EmployeeID = 3 AND ShiftID = 3 AND WorkDate = @D AND Status = 'Scheduled' ORDER BY WorkScheduleID);
DECLARE @appt INT;
EXEC dbo.sp_BookPTAppointment @MemberID = 4, @PurchasedPackageID = 7, @WorkScheduleID = @ws, @TimeSlotID = 12,
     @AppointmentID = @appt OUTPUT;

-- -------------------------------------------------------------------------
-- 6. BODY MEASUREMENTS (dates relative to today; CK_BM_Date: MeasureDate <= today)
--    BODY-H: M-Body at T-60, T-30, T-2 (BMI 26.1, 25.5, 24.8). M-Betty: one measurement at T-5 (UC 2.51 case 05).
--    M-Adam, M-Peter, M-Mia, M-Betty must have NO measurement dated today (UC 2.50 creates it).
-- -------------------------------------------------------------------------
INSERT INTO dbo.BODY_MEASUREMENT (MemberID, MeasureDate, Weight, Height, WaistSize, BodyFatPercent, MuscleMass) VALUES
(@MBody, DATEADD(DAY, -60, @T), 80.00, 175.00, 90.00, 22.00, 60.00),
(@MBody, DATEADD(DAY, -30, @T), 78.00, 175.00, 88.00, 21.00, 60.50),
(@MBody, DATEADD(DAY,  -2, @T), 76.00, 175.00, 86.00, 20.00, 61.00),
(2,      DATEADD(DAY,  -5, @T), 58.00, 165.00, 70.00, 25.00, 40.00);

COMMIT TRANSACTION;

-- -------------------------------------------------------------------------
-- 7. CHECKS (read-only). Compare with the "expected" notes. Send the output to the team if something differs.
-- -------------------------------------------------------------------------
PRINT '--- 7.1 Names the UC 2.40 / UC 2.23 cases will create must be free: expect 0 rows';
SELECT 'tier' AS Kind, TierName AS Name FROM dbo.MEMBER_TIER WHERE TierName = N'Diamond'
UNION ALL SELECT 'branch', BranchName FROM dbo.BRANCH WHERE BranchName = N'FITLife Test Branch'
UNION ALL SELECT 'amenity', AmenityName FROM dbo.AMENITY WHERE AmenityName = N'Massage Room';

PRINT '--- 7.2 Tiers (UC 2.40): expect Silver 0, Gold 100, Platinum 300';
SELECT t.TierID, t.TierName, t.TierRank, t.MinYearlyPoints, t.DiscountPercent, COUNT(m.MemberID) AS Members
FROM dbo.MEMBER_TIER t LEFT JOIN dbo.MEMBER m ON m.TierID = t.TierID
GROUP BY t.TierID, t.TierName, t.TierRank, t.MinYearlyPoints, t.DiscountPercent ORDER BY t.TierRank;

PRINT '--- 7.3 Members of the script: expect LY-1..10 with the points of section 3, M-Tier with 40 points, CR-1..4 with 36 points (GroupClass package), all PointsYear 2026';
SELECT m.MemberID, m.FullName, m.PhoneNumber, m.LoyaltyPoints, m.PointsYear, t.TierName
FROM dbo.MEMBER m JOIN dbo.MEMBER_TIER t ON t.TierID = m.TierID
WHERE m.MemberID <= 4 OR m.FullName LIKE N'Loyalty Test %' OR m.FullName LIKE N'Crowd Test %' OR m.FullName IN (N'Edward Cole', N'Nora Hill', N'Brian Walker', N'Tyler Brooks', N'Dana Price')
ORDER BY m.MemberID;

PRINT '--- 7.4 Group sessions: expect GS-S1 (Completed) and GS-S2, GS-S3 (Scheduled) from the seed + 7 new rows (GS-A, B, C, E, F, X Cancelled, P Scheduled in the past)';
SELECT gs.GroupSessionID, gs.SessionDate, c.ClassName, e.FullName AS Instructor, ts.StartTime, gs.Capacity, gs.Status
FROM dbo.GROUP_SESSION gs
JOIN dbo.GROUP_CLASS c ON c.GroupClassID = gs.GroupClassID
JOIN dbo.EMPLOYEE e ON e.EmployeeID = gs.EmployeeID
JOIN dbo.TIME_SLOT ts ON ts.TimeSlotID = gs.TimeSlotID
ORDER BY gs.GroupSessionID;

PRINT '--- 7.5 M-Mia: Booked PT appointment on D 17:00 and the new GroupClass package';
SELECT a.AppointmentID, ws.WorkDate, ts.StartTime, a.Status
FROM dbo.PT_APPOINTMENT a
JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = a.WorkScheduleID
JOIN dbo.TIME_SLOT ts ON ts.TimeSlotID = a.TimeSlotID
WHERE a.PurchasedPackageID = 7 AND a.Status = 'Booked';

PRINT '--- 7.6 Body measurements: expect M-Body 3 rows (T-60, T-30, T-2), M-Betty 1 row, M-Adam 2 seed rows';
SELECT MemberID, MeasureDate, Weight, Height, WaistSize, BodyFatPercent, MuscleMass
FROM dbo.BODY_MEASUREMENT WHERE MemberID IN (1, 2) OR MemberID IN (SELECT MemberID FROM dbo.MEMBER WHERE FullName = N'Brian Walker')
ORDER BY MemberID, MeasureDate;

PRINT '--- 7.7 M-Dis (TC-UC2.42-11): expect 1 GroupClass package valid on D, an Active account and no participation';
SELECT m.MemberID, m.FullName, a.Status AS AccountStatus, pp.PurchasedPackageID AS PP_Dis,
       (SELECT COUNT(*) FROM dbo.GROUP_PARTICIPATION gp WHERE gp.PurchasedPackageID = pp.PurchasedPackageID) AS Participations
FROM dbo.MEMBER m
JOIN dbo.ACCOUNT a ON a.AccountID = m.AccountID
JOIN dbo.INVOICE v ON v.MemberID = m.MemberID
JOIN dbo.PURCHASED_PACKAGE pp ON pp.InvoiceID = v.InvoiceID
WHERE m.FullName = N'Dana Price';

PRINT '--- 7.8 Members still in loyalty year 2026: expect 23 (4 seed + M-Exp, M-New, M-Body, M-Tier, M-Dis + LY-1..10 + CR-1..4)';
SELECT COUNT(*) AS MembersPointsYear2026 FROM dbo.MEMBER WHERE PointsYear < 2027;
GO

-- -------------------------------------------------------------------------
-- 8. OPEN CHECK-INS AT BRANCH 2 (UC 2.22 cases 01-04, UC 2.6 case 02): the crowd of branch 2 must be exactly 4 people.
--    WHY A SEPARATE BATCH: the auto check-out job of UC 2.21 closes every open check-in of a branch at its closing time (22:00)
--    and once at API start-up, so open check-ins of an earlier day do not survive; the seed check-in CI4 (04/11/2026) is closed
--    by that job as soon as the API starts. This batch closes CI4 the same way and opens one check-in per CR member.
--    WHEN: on the day of the UC 2.22 cases, between 06:10 and 21:30 (branch hours 06:00-22:00; the check-in time is the
--    current time minus 1..4 minutes). It can be run again: it only opens a check-in for a CR member who has no open one.
-- -------------------------------------------------------------------------
USE FITLifeDB;          -- change if your test database has another name
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
DECLARE @now DATETIME = GETDATE();
IF CAST(DATEADD(MINUTE, -4, @now) AS TIME) < '06:00' OR CAST(@now AS TIME) >= '21:30'
    PRINT 'SKIPPED: run section 8 between 06:10 and 21:30 (the check-in time must be inside the opening hours of branch 2).';
ELSE
BEGIN
    BEGIN TRANSACTION;
    UPDATE dbo.CHECK_IN SET CheckOutTime = '2026-11-04T22:00:00' WHERE CheckInID = 4 AND CheckOutTime IS NULL;   -- CI4, as the job does
    INSERT INTO dbo.CHECK_IN (MemberID, BranchID, CheckInTime)
    SELECT m.MemberID, 2, DATEADD(MINUTE, -CAST(ROW_NUMBER() OVER (ORDER BY m.MemberID) AS INT), @now)
    FROM dbo.MEMBER m
    WHERE m.FullName LIKE N'Crowd Test %'
      AND NOT EXISTS (SELECT 1 FROM dbo.CHECK_IN c WHERE c.MemberID = m.MemberID AND c.CheckOutTime IS NULL);
    COMMIT TRANSACTION;
END;

PRINT '--- 8.1 Open check-ins now: expect branch 2 = 4 (CR-1..CR-4) and no row for branch 1';
SELECT c.BranchID, COUNT(*) AS OpenCheckIns
FROM dbo.CHECK_IN c WHERE c.CheckOutTime IS NULL AND c.CheckInTime <= GETDATE() GROUP BY c.BranchID;
GO
