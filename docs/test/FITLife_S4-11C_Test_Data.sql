-- S4-11C fixtures. Part 1: UC 2.30 and UC 2.31. Part 2 (after GO): the analytics, package-state and
-- staff fixtures of UC 2.8, 2.31-2.36 and 2.54. Part 3: the AI assistant fixtures of UC 2.38 (S5-03).
-- Run on an isolated copy of the S4-05 Build 2 test database after loading the S4-01 seed.
-- Example: sqlcmd -S <test-server> -d FITLife_S4_11C_QA -E -C -b -f 65001 -i FITLife_S4-11C_Test_Data.sql
-- Re-running does not reset stock or points consumed by test cases. Start from a clean snapshot.
-- The workbook's Test data sheet lists the seed records and prepared fixtures.
IF DB_NAME() <> N'FITLife_S4_11C_QA'
    THROW 51000, 'Select FITLife_S4_11C_QA before running the S4-11C fixtures.', 1;

SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;

DECLARE @seedHash VARCHAR(255) = (SELECT PasswordHash FROM dbo.ACCOUNT WHERE AccountID = 11 AND Role = 'Member');
DECLARE @silver INT = (SELECT TierID FROM dbo.MEMBER_TIER WHERE TierName = N'Silver' AND MinYearlyPoints = 0);
IF @seedHash IS NULL OR @silver IS NULL
    OR NOT EXISTS (SELECT 1 FROM dbo.MEMBER_TIER WHERE TierName = N'Gold' AND MinYearlyPoints = 100 AND DiscountPercent = 5)
    OR NOT EXISTS (SELECT 1 FROM dbo.PACKAGE WHERE PackageID = 4 AND PackageType = 'PT' AND TotalSessions = 10 AND DurationDays = 180 AND Price = 4000000 AND IsOnSale = 1)
    OR NOT EXISTS (SELECT 1 FROM dbo.PRODUCT_VARIANT WHERE VariantID = 5 AND Price = 150000 AND IsOnSale = 1)
    THROW 51001, 'Load the approved Build 2 schema and S4-01 seed before preparing these fixtures.', 1;

DECLARE @tierMember INT;
IF NOT EXISTS (SELECT 1 FROM dbo.ACCOUNT WHERE Email = 'tier.s411c@fitlife.test')
BEGIN
    EXEC dbo.sp_CreateMember @Email = 'tier.s411c@fitlife.test', @PasswordHash = @seedHash,
        @FullName = N'S4-11C Tier Boundary', @PhoneNumber = '0999008731', @NationalID = '079999908731',
        @Gender = 'Male', @DateOfBirth = '2000-01-01', @MemberID = @tierMember OUTPUT;
    UPDATE dbo.MEMBER
    SET LoyaltyPoints = 99, TierID = @silver, PointsYear = YEAR(GETDATE())
    WHERE MemberID = @tierMember;
END;

IF NOT EXISTS (SELECT 1 FROM dbo.ACCOUNT WHERE Email = 'none.s411c@fitlife.test')
    EXEC dbo.sp_CreateMember @Email = 'none.s411c@fitlife.test', @PasswordHash = @seedHash,
        @FullName = N'S4-11C No Packages', @PhoneNumber = '0999008732', @NationalID = '079999908732',
        @Gender = 'Female', @DateOfBirth = '2000-01-01';

DECLARE @fixtures TABLE (Size VARCHAR(20) PRIMARY KEY, Quantity INT NOT NULL);
INSERT @fixtures VALUES ('QA-Limit', 3), ('QA-Above', 4);

INSERT dbo.PRODUCT_VARIANT (ProductID, Size, Flavour, Colour, Price, IsOnSale)
SELECT 2, f.Size, NULL, 'Teal', 120000, 1
FROM @fixtures f
WHERE NOT EXISTS (
    SELECT 1 FROM dbo.PRODUCT_VARIANT v
    WHERE v.ProductID = 2 AND v.Size = f.Size AND v.Flavour IS NULL AND v.Colour = 'Teal'
);

INSERT dbo.BRANCH_INVENTORY (BranchID, VariantID, QuantityOnHand, MinimumQuantity)
SELECT 1, v.VariantID, f.Quantity, 3
FROM @fixtures f
JOIN dbo.PRODUCT_VARIANT v ON v.ProductID = 2 AND v.Size = f.Size AND v.Flavour IS NULL AND v.Colour = 'Teal'
WHERE NOT EXISTS (SELECT 1 FROM dbo.BRANCH_INVENTORY i WHERE i.BranchID = 1 AND i.VariantID = v.VariantID);

COMMIT TRANSACTION;

SELECT a.Email, m.MemberID, t.TierName, m.LoyaltyPoints, m.PointsYear
FROM dbo.MEMBER m
JOIN dbo.ACCOUNT a ON a.AccountID = m.AccountID
JOIN dbo.MEMBER_TIER t ON t.TierID = m.TierID
WHERE a.Email IN ('tier.s411c@fitlife.test', 'none.s411c@fitlife.test')
ORDER BY m.MemberID;

SELECT i.BranchID, v.VariantID, v.Size, v.Price, i.QuantityOnHand, i.MinimumQuantity
FROM dbo.BRANCH_INVENTORY i JOIN dbo.PRODUCT_VARIANT v ON v.VariantID = i.VariantID
WHERE v.VariantID IN (2, 5, 6) OR (i.BranchID = 1 AND v.ProductID = 2 AND v.Size IN ('QA-Limit', 'QA-Above'))
ORDER BY i.BranchID, v.VariantID;


GO

-- =========================================================================================
-- Part 2: analytics, package-state and staff fixtures (UC 2.8, 2.31-2.36, 2.54).
-- Runs once on the snapshot of Part 1 and creates the rows of REV-MIXED, REV-6M, GROWTH, RETENTION,
-- RATING, UTILISATION, the QA staff, QA-SPA-EXPIRED and the M1 purchases of TC-UC2.8-04.
-- D is the business date the script runs on. Fixture codes follow the Test data sheet of S4-06C.
-- Deviations from the sheet, because every fixture shares one snapshot:
--   * GROWTH is moved from November to August 2026 (November holds REV-MIXED / REV-6M purchases) and uses
--     the 365-day Gym package so the five purchases are still valid on D.
--   * REV-6M is anchored on D: Package A is sold on D-6 months (inside) and Package B at 900,000 on the
--     day before (outside); Package B at 500,000 is sold on 16 Nov (15 Nov belongs to REV-MIXED).
--   * RETENTION is anchored on D with N = 30 (sheet: D = 28 Nov).
-- =========================================================================================
SET QUOTED_IDENTIFIER ON;   -- filtered indexes; sqlcmd starts with it OFF
SET ANSI_NULLS ON;
GO
IF DB_NAME() <> N'FITLife_S4_11C_QA'
    THROW 51000, 'Select FITLife_S4_11C_QA before running the S4-11C fixtures.', 1;
IF NOT EXISTS (SELECT 1 FROM dbo.ACCOUNT WHERE Email = 'tier.s411c@fitlife.test')
    THROW 51001, 'Part 1 of this script did not run.', 1;
IF EXISTS (SELECT 1 FROM dbo.ACCOUNT WHERE Email LIKE 'rt-%@fitlife.test')
    THROW 51002, 'Part 2 is already loaded. Start from a fresh snapshot.', 1;
GO

-- New member with the seed password; key 1-999 gives unique email, phone and national ID.
CREATE PROCEDURE #Member @Key INT, @Name NVARCHAR(100), @Registered DATE, @MemberID INT OUTPUT AS
BEGIN
    DECLARE @hash VARCHAR(255) = (SELECT PasswordHash FROM dbo.ACCOUNT WHERE AccountID = 11);
    -- A temporary procedure lives in tempdb, whose collation differs: name it on every text operand.
    DECLARE @k VARCHAR(3) = RIGHT(CAST(1000 + @Key AS VARCHAR(4)), 3) COLLATE Vietnamese_CI_AS;
    DECLARE @email VARCHAR(100) = 'rt-' COLLATE Vietnamese_CI_AS + @k + '@fitlife.test' COLLATE Vietnamese_CI_AS,
            @phone VARCHAR(15) = '0999009' COLLATE Vietnamese_CI_AS + @k,
            @nid VARCHAR(20) = '079999909' COLLATE Vietnamese_CI_AS + @k;
    EXEC dbo.sp_CreateMember @Email = @email, @PasswordHash = @hash, @FullName = @Name, @PhoneNumber = @phone,
        @NationalID = @nid, @Gender = 'Female', @DateOfBirth = '1995-01-01', @RegisteredDate = @Registered,
        @MemberID = @MemberID OUTPUT;
END;
GO
-- Invoice at a branch on a given time, sold by the seed Receptionist of that branch.
CREATE PROCEDURE #Sell @Branch INT, @At DATETIME, @Member INT = NULL, @Packages NVARCHAR(MAX) = NULL,
    @Products NVARCHAR(MAX) = NULL, @Discount BIGINT = 0, @InvoiceID INT = NULL OUTPUT AS
BEGIN
    DECLARE @employee INT = CASE @Branch WHEN 1 THEN 2 ELSE 7 END;
    EXEC dbo.sp_CreateInvoice @BranchID = @Branch, @EmployeeID = @employee, @MemberID = @Member,
        @PaymentMethod = 'Cash', @DiscountAmount = @Discount, @Products = @Products, @Packages = @Packages,
        @IssuedAt = @At, @InvoiceID = @InvoiceID OUTPUT;
END;
GO
-- The purchased package of a one-package invoice.
CREATE PROCEDURE #Purchase @InvoiceID INT, @PurchasedPackageID INT OUTPUT AS
    SET @PurchasedPackageID = (SELECT PurchasedPackageID FROM dbo.PURCHASED_PACKAGE WHERE InvoiceID = @InvoiceID);
GO
-- One PT session: a member with a fresh PT package (bought 2 Sep 2026) is booked with a PT on a work schedule.
-- @Outcome: Booked, Completed or Cancelled. A completed first session needs the plan (PLN-03).
CREATE PROCEDURE #PtSession @Key INT, @Trainer INT, @Schedule INT, @Slot INT, @Outcome VARCHAR(10),
    @Rating TINYINT = NULL AS
BEGIN
    DECLARE @member INT, @invoice INT, @pp INT, @appt INT, @day DATETIME, @at DATETIME;
    EXEC #Member @Key, N'S4-11C RT PT member', '2026-09-02', @member OUTPUT;
    EXEC #Sell 1, '2026-09-02T10:00:00', @member, N'[{"packageId":4}]', @InvoiceID = @invoice OUTPUT;
    EXEC #Purchase @invoice, @pp OUTPUT;
    SET @day = (SELECT CAST(WorkDate AS DATETIME) FROM dbo.WORK_SCHEDULE WHERE WorkScheduleID = @Schedule);
    SET @at = DATEADD(HOUR, -12, @day);
    EXEC dbo.sp_BookPTAppointment @MemberID = @member, @PurchasedPackageID = @pp, @WorkScheduleID = @Schedule,
        @TimeSlotID = @Slot, @Now = @at, @AppointmentID = @appt OUTPUT;
    IF @Outcome COLLATE Vietnamese_CI_AS = 'Completed' COLLATE Vietnamese_CI_AS
    BEGIN
        SET @at = DATEADD(HOUR, 23, @day);
        EXEC dbo.sp_CompletePTAppointment @AppointmentID = @appt, @TrainerID = @Trainer, @Now = @at,
            @PlanURL = 'plans/qa-s411c.pdf';
        IF @Rating IS NOT NULL
            EXEC dbo.sp_RatePTAppointment @AppointmentID = @appt, @MemberID = @member, @Rating = @Rating;
    END
    ELSE IF @Outcome COLLATE Vietnamese_CI_AS = 'Cancelled' COLLATE Vietnamese_CI_AS
    BEGIN
        SET @at = DATEADD(HOUR, -6, @day);
        EXEC dbo.sp_CancelPTAppointment @AppointmentID = @appt, @CancelledBy = 'Member', @Now = @at;
    END
END;
GO

SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;

DECLARE @D DATE = CAST(GETDATE() AS DATE);
DECLARE @hash VARCHAR(255) = (SELECT PasswordHash FROM dbo.ACCOUNT WHERE AccountID = 11);
DECLARE @m INT, @m2 INT, @inv INT, @pp INT, @e INT, @key INT, @at DATETIME;
DECLARE @out TABLE (Code VARCHAR(30), Item NVARCHAR(100), Id INT, Note NVARCHAR(200));

-- ---------- QA catalogue: package and variant prices the revenue fixtures need ----------
DECLARE @p200 INT, @pA INT, @pB INT, @pSpa INT;
INSERT dbo.PACKAGE (PackageName, DurationDays, TotalSessions, PackageType, Price, IsOnSale)
VALUES (N'QA Package 200k', 30, NULL, 'Gym', 200000, 1);
SET @p200 = SCOPE_IDENTITY();
INSERT dbo.PACKAGE (PackageName, DurationDays, TotalSessions, PackageType, Price, IsOnSale)
VALUES (N'QA Package A', 30, NULL, 'Gym', 400000, 1);
SET @pA = SCOPE_IDENTITY();
INSERT dbo.PACKAGE (PackageName, DurationDays, TotalSessions, PackageType, Price, IsOnSale)
VALUES (N'QA Package B', 30, NULL, 'Gym', 900000, 1);
SET @pB = SCOPE_IDENTITY();
INSERT dbo.PACKAGE (PackageName, DurationDays, TotalSessions, PackageType, Price, IsOnSale)
VALUES (N'QA Spa 30 days x3', 30, 3, 'Spa', 300000, 1);
SET @pSpa = SCOPE_IDENTITY();
INSERT @out VALUES ('REV-MIXED', N'QA Package 200k', @p200, NULL), ('REV-6M', N'QA Package A', @pA, NULL),
                   ('REV-6M', N'QA Package B', @pB, NULL), ('QA-SPA', N'QA Spa 30 days x3', @pSpa, NULL);

DECLARE @variants TABLE (Size VARCHAR(20) PRIMARY KEY, Price BIGINT, VariantID INT);
INSERT @variants (Size, Price) VALUES ('QA-100k', 100000), ('QA-120k', 120000), ('QA-90k', 90000), ('QA-210k', 210000);
INSERT dbo.PRODUCT_VARIANT (ProductID, Size, Flavour, Colour, Price, IsOnSale)
SELECT 2, Size, NULL, 'Grey', Price, 1 FROM @variants;
UPDATE v SET VariantID = pv.VariantID
FROM @variants v JOIN dbo.PRODUCT_VARIANT pv ON pv.ProductID = 2 AND pv.Size = v.Size AND pv.Colour = 'Grey';
INSERT dbo.BRANCH_INVENTORY (BranchID, VariantID, QuantityOnHand, MinimumQuantity)
SELECT b.BranchID, v.VariantID, 50, 5 FROM @variants v CROSS JOIN (VALUES (1), (2)) b(BranchID);
INSERT @out SELECT 'REV-MIXED', N'Variant ' + Size, VariantID, NULL FROM @variants;

DECLARE @v100 INT = (SELECT VariantID FROM @variants WHERE Size = 'QA-100k'),
        @v120 INT = (SELECT VariantID FROM @variants WHERE Size = 'QA-120k'),
        @v90  INT = (SELECT VariantID FROM @variants WHERE Size = 'QA-90k'),
        @v210 INT = (SELECT VariantID FROM @variants WHERE Size = 'QA-210k');
DECLARE @json NVARCHAR(MAX);

-- ---------- REV-MIXED (TC-UC2.32-05, TC-UC2.33-02, TC-UC2.33-05) ----------
-- B1 15 Nov: 100,000 retail-only + 270,000 mixed (200,000 package + 100,000 retail - 30,000). B1 15 Oct 120,000,
-- B1 15 Sep 90,000, B2 15 Nov 210,000. The mixed buyer is Silver (0 %) and registered before the period.
EXEC #Member 1, N'S4-11C RT Mixed buyer', '2026-07-01', @m OUTPUT;
SET @json = N'[{"variantId":' + CAST(@v100 AS NVARCHAR) + N',"quantity":1}]';
EXEC #Sell 1, '2026-11-15T10:00:00', NULL, NULL, @json, 0, @inv OUTPUT;
INSERT @out VALUES ('REV-MIXED', N'B1 15 Nov retail-only', @inv, N'100,000');
SET @json = N'[{"packageId":' + CAST(@p200 AS NVARCHAR) + N'}]';
DECLARE @json2 NVARCHAR(MAX) = N'[{"variantId":' + CAST(@v100 AS NVARCHAR) + N',"quantity":1}]';
EXEC #Sell 1, '2026-11-15T11:00:00', @m, @json, @json2, 30000, @inv OUTPUT;
INSERT @out VALUES ('REV-MIXED', N'B1 15 Nov mixed', @inv, N'270,000');
SET @json = N'[{"variantId":' + CAST(@v120 AS NVARCHAR) + N',"quantity":1}]';
EXEC #Sell 1, '2026-10-15T10:00:00', NULL, NULL, @json, 0, @inv OUTPUT;
INSERT @out VALUES ('REV-MIXED', N'B1 15 Oct', @inv, N'120,000');
SET @json = N'[{"variantId":' + CAST(@v90 AS NVARCHAR) + N',"quantity":1}]';
EXEC #Sell 1, '2026-09-15T10:00:00', NULL, NULL, @json, 0, @inv OUTPUT;
INSERT @out VALUES ('REV-MIXED', N'B1 15 Sep', @inv, N'90,000');
SET @json = N'[{"variantId":' + CAST(@v210 AS NVARCHAR) + N',"quantity":1}]';
EXEC #Sell 2, '2026-11-15T10:00:00', NULL, NULL, @json, 0, @inv OUTPUT;
INSERT @out VALUES ('REV-MIXED', N'B2 15 Nov', @inv, N'210,000');

-- ---------- REV-6M (TC-UC2.33-03), anchored on D ----------
DECLARE @start6m DATE = DATEADD(MONTH, -6, @D);
EXEC #Member 2, N'S4-11C RT Top packages', '2026-05-01', @m OUTPUT;
SET @json = N'[{"packageId":' + CAST(@pB AS NVARCHAR) + N'}]';
SET @at = DATEADD(HOUR, 10, CAST(DATEADD(DAY, -1, @start6m) AS DATETIME));
EXEC #Sell 1, @at, @m, @json, NULL, 0, @inv OUTPUT;
INSERT @out VALUES ('REV-6M', N'B 900,000 outside (D-6m-1)', @inv, CONVERT(NVARCHAR(10), DATEADD(DAY, -1, @start6m), 23));
SET @json = N'[{"packageId":' + CAST(@pA AS NVARCHAR) + N'}]';
SET @at = DATEADD(HOUR, 10, CAST(@start6m AS DATETIME));
EXEC #Sell 1, @at, @m, @json, NULL, 0, @inv OUTPUT;
INSERT @out VALUES ('REV-6M', N'A 400,000 boundary (D-6m)', @inv, CONVERT(NVARCHAR(10), @start6m, 23));
UPDATE dbo.PACKAGE SET Price = 250000 WHERE PackageID = @pA;
EXEC #Sell 2, '2026-11-01T10:00:00', @m, @json, NULL, 0, @inv OUTPUT;
INSERT @out VALUES ('REV-6M', N'A 250,000 B2 1 Nov', @inv, NULL);
UPDATE dbo.PACKAGE SET Price = 500000 WHERE PackageID = @pB;
SET @json = N'[{"packageId":' + CAST(@pB AS NVARCHAR) + N'}]';
EXEC #Sell 1, '2026-11-16T10:00:00', @m, @json, NULL, 0, @inv OUTPUT;
INSERT @out VALUES ('REV-6M', N'B 500,000 B1 16 Nov', @inv, NULL);

-- ---------- GROWTH (TC-UC2.34-08), August 2026, 365-day Gym package ----------
EXEC #Member 10, N'S4-11C RT G-A', '2026-08-05', @m OUTPUT;
EXEC #Sell 1, '2026-08-05T10:00:00', @m, N'[{"packageId":2}]', @InvoiceID = @inv OUTPUT;
INSERT @out VALUES ('GROWTH', N'G-A (B1)', @m, NULL);
EXEC #Member 11, N'S4-11C RT G-B', '2026-08-06', @m OUTPUT;
EXEC #Sell 1, '2026-08-06T10:00:00', @m, N'[{"packageId":2}]', @InvoiceID = @inv OUTPUT;
EXEC #Sell 1, '2026-08-20T10:00:00', @m, N'[{"packageId":2}]', @InvoiceID = @inv OUTPUT;
INSERT @out VALUES ('GROWTH', N'G-B (B1, renewal 20 Aug)', @m, NULL);
EXEC #Member 12, N'S4-11C RT G-C', '2026-08-07', @m OUTPUT;
EXEC #Sell 2, '2026-08-07T10:00:00', @m, N'[{"packageId":2}]', @InvoiceID = @inv OUTPUT;
EXEC #Sell 2, '2026-08-21T10:00:00', @m, N'[{"packageId":2}]', @InvoiceID = @inv OUTPUT;
INSERT @out VALUES ('GROWTH', N'G-C (B2, renewal 21 Aug)', @m, NULL);

-- ---------- RETENTION (TC-UC2.34-02, TC-UC2.34-03), D-relative, 90-day Gym package (end = start + 89) ----------
DECLARE @ret TABLE (K INT, Code NVARCHAR(20), Branch INT, EndOffset INT, LastVisit INT NULL);
INSERT @ret VALUES (20, N'R-OLD', 1, -1, NULL), (21, N'R-DAY', 1, 0, NULL), (22, N'R-EDGE', 1, 30, NULL),
                   (23, N'R-OUT', 1, 31, NULL), (24, N'R-LONG', 1, 30, -31), (25, N'R-RECENT', 1, 30, -2),
                   (26, N'R-B2', 2, 12, -39);
DECLARE @code NVARCHAR(20), @branch INT, @endOffset INT, @visit INT, @buy DATE;
SET @key = (SELECT MIN(K) FROM @ret);
WHILE @key IS NOT NULL
BEGIN
    SELECT @code = Code, @branch = Branch, @endOffset = EndOffset, @visit = LastVisit FROM @ret WHERE K = @key;
    SET @buy = DATEADD(DAY, @endOffset - 89, @D);
    DECLARE @name NVARCHAR(100) = N'S4-11C RT ' + @code;
    EXEC #Member @key, @name, @buy, @m OUTPUT;
    SET @at = DATEADD(HOUR, 9, CAST(@buy AS DATETIME));
    EXEC #Sell @branch, @at, @m, N'[{"packageId":1}]', @InvoiceID = @inv OUTPUT;
    IF @visit IS NOT NULL
    BEGIN
        SET @at = DATEADD(HOUR, 17, CAST(DATEADD(DAY, @visit, @D) AS DATETIME));
        INSERT dbo.CHECK_IN (MemberID, BranchID, CheckInTime, CheckOutTime) VALUES (@m, @branch, @at, DATEADD(MINUTE, 50, @at));
    END
    INSERT @out VALUES ('RETENTION', @code, @m, N'ends ' + CONVERT(NVARCHAR(10), DATEADD(DAY, @endOffset, @D), 23)
        + ISNULL(N', last visit ' + CONVERT(NVARCHAR(10), DATEADD(DAY, @visit, @D), 23), N''));
    SET @key = (SELECT MIN(K) FROM @ret WHERE K > @key);
END

-- ---------- QA trainers, instructor and an unassigned receptionist ----------
DECLARE @pt1 INT, @pt2 INT, @coach INT, @rec INT;
EXEC dbo.sp_CreateEmployee @Email = 'rt-pt1@fitlife.test', @PasswordHash = @hash, @FullName = N'QA Trainer One',
    @PhoneNumber = '0988009001', @Role = 'PT', @BaseSalary = 8000000, @SessionCommission = 150000,
    @HireDate = '2026-08-01', @BranchID = 1, @EmployeeID = @pt1 OUTPUT;
EXEC dbo.sp_CreateEmployee @Email = 'rt-pt2@fitlife.test', @PasswordHash = @hash, @FullName = N'QA Trainer Two',
    @PhoneNumber = '0988009002', @Role = 'PT', @BaseSalary = 8000000, @SessionCommission = 150000,
    @HireDate = '2026-08-01', @BranchID = 2, @EmployeeID = @pt2 OUTPUT;
EXEC dbo.sp_CreateEmployee @Email = 'rt-coach@fitlife.test', @PasswordHash = @hash, @FullName = N'QA Coach A',
    @PhoneNumber = '0988009003', @Role = 'Instructor', @BaseSalary = 7000000,
    @HireDate = '2026-08-01', @BranchID = 1, @EmployeeID = @coach OUTPUT;
SET @at = DATEADD(DAY, -10, @D);
EXEC dbo.sp_CreateEmployee @Email = 'rt-rec@fitlife.test', @PasswordHash = @hash, @FullName = N'QA Unassigned Receptionist',
    @PhoneNumber = '0988009004', @Role = 'Receptionist', @BaseSalary = 6000000,
    @HireDate = @at, @BranchID = 1, @EmployeeID = @rec OUTPUT;
UPDATE dbo.BRANCH_ASSIGNMENT SET EndDate = DATEADD(DAY, -1, @D) WHERE EmployeeID = @rec;   -- half-open: no assignment on D
INSERT @out VALUES ('RATING', N'QA-PT1 (B1) rt-pt1@fitlife.test', @pt1, NULL), ('RATING', N'QA-PT2 (B2) rt-pt2@fitlife.test', @pt2, NULL),
                   ('UTILISATION', N'QA Coach A (B1) rt-coach@fitlife.test', @coach, NULL),
                   ('UNASSIGNED', N'rt-rec@fitlife.test, assignment ended D-1', @rec, NULL);

-- Evening shift (17:00-22:00) on each fixture date.
DECLARE @ws TABLE (Code VARCHAR(10) PRIMARY KEY, Trainer INT, WorkDate DATE, WorkScheduleID INT);
INSERT @ws (Code, Trainer, WorkDate) VALUES
('P1-05', @pt1, '2026-11-05'), ('P1-08', @pt1, '2026-11-08'), ('P1-12', @pt1, '2026-11-12'),
('P1-13', @pt1, '2026-11-13'), ('P1-20', @pt1, '2026-11-20'), ('P1-28', @pt1, '2026-11-28'),
('P2-10', @pt2, '2026-11-10'), ('P2-28', @pt2, '2026-11-28');
INSERT dbo.WORK_SCHEDULE (EmployeeID, ShiftID, WorkDate, Status) SELECT Trainer, 3, WorkDate, 'Scheduled' FROM @ws;
UPDATE w SET WorkScheduleID = s.WorkScheduleID
FROM @ws w JOIN dbo.WORK_SCHEDULE s ON s.EmployeeID = w.Trainer AND s.WorkDate = w.WorkDate AND s.ShiftID = 3;
DECLARE @s INT;

-- ---------- RATING (TC-UC2.36-02): 1-15 Nov and 16-28 Nov ----------
SELECT @s = WorkScheduleID FROM @ws WHERE Code = 'P1-05'; EXEC #PtSession 101, @pt1, @s, 12, 'Completed', 5;
SELECT @s = WorkScheduleID FROM @ws WHERE Code = 'P1-08'; EXEC #PtSession 102, @pt1, @s, 12, 'Completed', 3;
SELECT @s = WorkScheduleID FROM @ws WHERE Code = 'P1-12'; EXEC #PtSession 103, @pt1, @s, 12, 'Completed', NULL;
SELECT @s = WorkScheduleID FROM @ws WHERE Code = 'P1-13'; EXEC #PtSession 104, @pt1, @s, 12, 'Booked', NULL;
SELECT @s = WorkScheduleID FROM @ws WHERE Code = 'P2-10'; EXEC #PtSession 105, @pt2, @s, 12, 'Completed', NULL;
SELECT @s = WorkScheduleID FROM @ws WHERE Code = 'P1-20'; EXEC #PtSession 106, @pt1, @s, 12, 'Completed', 2;

-- ---------- UTILISATION (TC-UC2.35-02) on 28 Nov ----------
SELECT @s = WorkScheduleID FROM @ws WHERE Code = 'P1-28';
EXEC #PtSession 111, @pt1, @s, 12, 'Booked';
EXEC #PtSession 112, @pt1, @s, 13, 'Booked';
EXEC #PtSession 113, @pt1, @s, 14, 'Completed';
EXEC #PtSession 114, @pt1, @s, 15, 'Cancelled';
SELECT @s = WorkScheduleID FROM @ws WHERE Code = 'P2-28';
EXEC #PtSession 115, @pt2, @s, 12, 'Booked';
EXEC #PtSession 116, @pt2, @s, 13, 'Completed';

-- ---------- Booking requests (TC-UC2.35-03) for 28 Nov: B1 2 x 17:00 + 1 x 18:00, B2 1 x 17:00 ----------
DECLARE @req TABLE (K INT, Branch INT, Slot INT);
INSERT @req VALUES (121, 1, 12), (122, 1, 12), (123, 1, 13), (124, 2, 12);
SET @key = (SELECT MIN(K) FROM @req);
WHILE @key IS NOT NULL
BEGIN
    EXEC #Member @key, N'S4-11C RT Request member', '2026-09-02', @m OUTPUT;
    EXEC #Sell 1, '2026-09-02T10:00:00', @m, N'[{"packageId":4}]', @InvoiceID = @inv OUTPUT;
    EXEC #Purchase @inv, @pp OUTPUT;
    -- Direct insert: the procedure refuses a request while a seed PT is free at that hour (REQ-01).
    INSERT dbo.BOOKING_REQUEST (PurchasedPackageID, TimeSlotID, BranchID, RequestedDate, CreatedAt, Status)
    SELECT @pp, Slot, Branch, '2026-11-28', '2026-11-20T09:00:00', 'Pending' FROM @req WHERE K = @key;
    SET @key = (SELECT MIN(K) FROM @req WHERE K > @key);
END

-- ---------- Group fill (TC-UC2.35-04): QA Yoga with QA Coach A on 28 Nov, 8/20 and a cancelled 4/20 ----------
DECLARE @class INT, @g1 INT, @g2 INT;
INSERT dbo.GROUP_CLASS (ClassName, GroupClassCategoryID) VALUES (N'QA Yoga', 1);
SET @class = SCOPE_IDENTITY();
INSERT dbo.GROUP_SESSION (SessionDate, GroupClassID, EmployeeID, TimeSlotID, Capacity, Status)
VALUES ('2026-11-28', @class, @coach, 14, 20, 'Scheduled');
SET @g1 = SCOPE_IDENTITY();
INSERT dbo.GROUP_SESSION (SessionDate, GroupClassID, EmployeeID, TimeSlotID, Capacity, Status)
VALUES ('2026-11-28', @class, @coach, 15, 20, 'Scheduled');
SET @g2 = SCOPE_IDENTITY();
SET @key = 131;
WHILE @key <= 142
BEGIN
    EXEC #Member @key, N'S4-11C RT Group member', '2026-09-02', @m OUTPUT;
    EXEC #Sell 1, '2026-09-02T10:00:00', @m, N'[{"packageId":3}]', @InvoiceID = @inv OUTPUT;
    EXEC #Purchase @inv, @pp OUTPUT;
    SET @s = CASE WHEN @key <= 138 THEN @g1 ELSE @g2 END;
    EXEC dbo.sp_RegisterGroupSession @MemberID = @m, @GroupSessionID = @s, @PurchasedPackageID = @pp, @Now = '2026-11-20T10:00:00';
    SET @key = @key + 1;
END
UPDATE dbo.GROUP_SESSION SET Status = 'Cancelled' WHERE GroupSessionID = @g2;
INSERT @out VALUES ('UTILISATION', N'QA Yoga 8/20 (scheduled)', @g1, NULL), ('UTILISATION', N'QA Yoga 4/20 (cancelled)', @g2, NULL);

-- ---------- QA-SPA-EXPIRED (TC-UC2.54-03): 3 sessions left, ended D-11 ----------
EXEC #Member 150, N'S4-11C RT Spa expired', '2026-09-02', @m OUTPUT;
SET @json = N'[{"packageId":' + CAST(@pSpa AS NVARCHAR) + N'}]';
SET @at = DATEADD(HOUR, 10, CAST(DATEADD(DAY, -40, @D) AS DATETIME));
EXEC #Sell 1, @at, @m, @json, NULL, 0, @inv OUTPUT;
EXEC #Purchase @inv, @pp OUTPUT;
INSERT @out VALUES ('QA-SPA-EXPIRED', N'Member (phone 0999009150)', @m, N'purchase ' + CAST(@pp AS NVARCHAR));

-- ---------- TC-UC2.8-04: M1 (Adam) used-up Spa passes ending D-1 and D ----------
SET @at = DATEADD(HOUR, 9, CAST(DATEADD(DAY, -1, @D) AS DATETIME));
EXEC #Sell 1, @at, 1, N'[{"packageId":5}]', @InvoiceID = @inv OUTPUT;
EXEC #Purchase @inv, @pp OUTPUT;
SET @at = DATEADD(HOUR, 1, @at);
EXEC dbo.sp_ConfirmSpaVisit @MemberID = 1, @PurchasedPackageID = @pp, @Now = @at;
INSERT @out VALUES ('QA-SPA-USED', N'M1 Spa ending D-1', @pp, NULL);
SET @at = DATEADD(MINUTE, -30, GETDATE());
EXEC #Sell 1, @at, 1, N'[{"packageId":5}]', @InvoiceID = @inv OUTPUT;
EXEC #Purchase @inv, @pp OUTPUT;
SET @at = DATEADD(MINUTE, 10, @at);
EXEC dbo.sp_ConfirmSpaVisit @MemberID = 1, @PurchasedPackageID = @pp, @Now = @at;
INSERT @out VALUES ('QA-SPA-USED', N'M1 Spa ending D', @pp, NULL);

COMMIT TRANSACTION;

SELECT Code, Item, Id, Note FROM @out ORDER BY Code, Item;
GO

-- =========================================================================================
-- Part 3: AI assistant fixtures of the S5-03 re-test (UC 2.38): AI-FAQ-BRANCH (TC-UC2.38-18), AI-FAQ-SCHEDULE
-- (TC-UC2.38-20) and AI-FAQ-EXERCISE (TC-UC2.38-21). AI-FAQ-TIERS (TC-UC2.38-19) is the seed of MEMBER_TIER.
-- The class is on D+3, because the assistant answers the timetable of the next 14 days.
-- It adds the branch QA Central: run the report cases of Part 2 first when they list every branch.
-- It does not need Parts 1 and 2. When they are already loaded, run only the statements from here.
-- =========================================================================================
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO
IF DB_NAME() <> N'FITLife_S4_11C_QA'
    THROW 51000, 'Select FITLife_S4_11C_QA before running the S4-11C fixtures.', 1;
IF EXISTS (SELECT 1 FROM dbo.BRANCH WHERE BranchName = N'QA Central')
    THROW 51003, 'Part 3 is already loaded.', 1;
GO

SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;

DECLARE @D DATE = CAST(GETDATE() AS DATE), @branch INT, @coach INT, @class INT;
DECLARE @hash VARCHAR(255) = (SELECT PasswordHash FROM dbo.ACCOUNT WHERE AccountID = 11);   -- seed password
DECLARE @slot INT = (SELECT TimeSlotID FROM dbo.TIME_SLOT WHERE StartTime = '18:00');

INSERT dbo.BRANCH (BranchName, PhoneNumber, Address, OpenTime, CloseTime, MaxCapacity)
VALUES (N'QA Central', '0999008750', N'1 QA Street, S5-03', '06:00', '22:00', 100);
SET @branch = SCOPE_IDENTITY();
INSERT dbo.AMENITY (AmenityName) VALUES (N'Lockers'), (N'Showers');
INSERT dbo.BRANCH_AMENITY (BranchID, AmenityID)
SELECT @branch, AmenityID FROM dbo.AMENITY WHERE AmenityName IN (N'Lockers', N'Showers');

EXEC dbo.sp_CreateEmployee @Email = 's503-coach@fitlife.test', @PasswordHash = @hash, @FullName = N'QA Coach A',
    @PhoneNumber = '0999008751', @Role = 'Instructor', @BaseSalary = 7000000,
    @HireDate = @D, @BranchID = @branch, @EmployeeID = @coach OUTPUT;
INSERT dbo.GROUP_CLASS (ClassName, GroupClassCategoryID)
SELECT N'QA Yoga Basics', GroupClassCategoryID FROM dbo.GROUP_CLASS_CATEGORY WHERE CategoryName = N'Yoga';
SET @class = SCOPE_IDENTITY();
INSERT dbo.GROUP_SESSION (SessionDate, GroupClassID, EmployeeID, TimeSlotID, Capacity)
VALUES (DATEADD(DAY, 3, @D), @class, @coach, @slot, 20);

INSERT dbo.EXERCISE (ExerciseName, Category, Level, Description)
VALUES (N'QA Band Row', 'Gym', 'Beginner', N'Equipment: resistance band. Muscle group: back.');

COMMIT TRANSACTION;

SELECT ClassName, SessionDate, StartTime, EndTime, BranchName, InstructorName, Status
FROM dbo.vw_GroupSession_Detail WHERE ClassName = N'QA Yoga Basics';
GO

/*
Manual analytics fixture preparation (not created by this script)

OCCUPANCY (UC 2.35)
1. Use four distinct active B1 members and one B2 member with valid access.
   In CHECK_IN insert B1 visits on Nov 28 at 17:05, 17:20, 17:45 and 18:00;
   insert the B2 visit at 17:10. Use the same four columns as RETENTION and
   set checkout ten minutes after each arrival.
2. With capacities 300 and 250, B1 counts are 3 at 17:00 and 1 at 18:00.
   B2 has one at 17:00. A visit at exactly 18:00 belongs to the later slot.
*/
