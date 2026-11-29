-- =========================================================================
-- FITLife | S4-11A (SCRUM-97) test data for UC 2.2 and UC 2.20
-- Adds the members that the demo seed does not have (Test data sheet of FITLife_S4-06A_Test_Cases.xlsx):
--   M-DIS  test.disabled@gmail.com  Disabled account, Gym 3 Months valid today
--   M6-M8  test.m6/m7/m8@gmail.com  Active, Gym 3 Months valid today (peak-hour test TC-UC2.20-13)
--   M-NOPKG test.expired@gmail.com Active, only a Gym 3 Months bought 200 days ago (expired), TC-UC2.20-04/08
-- Same way as the seed: account and member inserted directly, the package bought through sp_CreateInvoice
-- (branch 1, Receptionist Emily; today, or 200 days ago for M-NOPKG), so points, tier and package dates are computed by the database.
-- Password of the 5 accounts = demo password of the seed (hash copied from Adam's account).
-- Run AFTER src/database/run-all.ps1, once. To run again: run-all.ps1, then this file.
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

IF EXISTS (SELECT 1 FROM dbo.ACCOUNT WHERE Email LIKE 'test.%@gmail.com')
    THROW 50998, 'Test data already exists. Run src/database/run-all.ps1 first, then this file.', 1;

BEGIN TRANSACTION;

DECLARE @hash VARCHAR(255) = (SELECT PasswordHash FROM dbo.ACCOUNT WHERE Email = 'adam.nelson@gmail.com');
DECLARE @people TABLE (Ord INT, FullName NVARCHAR(100), Phone VARCHAR(15), NationalID VARCHAR(12),
                     Gender VARCHAR(10), Email VARCHAR(100), IssuedAt DATETIME);
INSERT INTO @people VALUES
(1, N'Test Disabled', '0977100001', '079300100001', 'Female', 'test.disabled@gmail.com', NULL),
(2, N'Test Member Six', '0977100006', '079300100006', 'Male', 'test.m6@gmail.com', NULL),
(3, N'Test Member Seven', '0977100007', '079300100007', 'Female', 'test.m7@gmail.com', NULL),
(4, N'Test Member Eight', '0977100008', '079300100008', 'Male', 'test.m8@gmail.com', NULL),
(5, N'Test Expired', '0977100009', '079300100009', 'Male', 'test.expired@gmail.com', DATEADD(DAY, -200, GETDATE()));

DECLARE @ord INT = 1, @accountId INT, @memberId INT, @inv INT, @issuedAt DATETIME;
WHILE @ord <= 5
BEGIN
    INSERT INTO dbo.ACCOUNT (Email, PasswordHash, Role, CreatedAt, Status)
    SELECT Email, @hash, 'Member', ISNULL(IssuedAt, GETDATE()), 'Active' FROM @people WHERE Ord = @ord;
    SET @accountId = SCOPE_IDENTITY();

    INSERT INTO dbo.MEMBER (FullName, PhoneNumber, NationalID, Gender, DateOfBirth, RegisteredDate,
                            LoyaltyPoints, PointsYear, TierID, AccountID)
    SELECT FullName, Phone, NationalID, Gender, '2000-01-01', CAST(ISNULL(IssuedAt, GETDATE()) AS DATE),
           0, YEAR(GETDATE()), 1, @accountId
    FROM @people WHERE Ord = @ord;
    SET @memberId = SCOPE_IDENTITY();

    -- Gym 3 Months (PackageID 1) bought at branch 1 by Emily Carter (EmployeeID 2); NULL IssuedAt = now
    SET @issuedAt = (SELECT IssuedAt FROM @people WHERE Ord = @ord);
    EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = @memberId, @PaymentMethod = 'Cash',
         @Packages = N'[{"packageId":1}]', @IssuedAt = @issuedAt, @InvoiceID = @inv OUTPUT;

    SET @ord = @ord + 1;
END;

-- Lock M-DIS after the purchase: the package stays valid, only the account is Disabled (UC 2.5 AF4)
UPDATE dbo.ACCOUNT SET Status = 'Disabled' WHERE Email = 'test.disabled@gmail.com';

COMMIT TRANSACTION;
GO

-- Check: 5 rows, M-DIS Disabled, M-NOPKG Expired, the others Valid today. QR code = FL- + MemberID with 5 digits.
SELECT m.MemberID, 'FL-' + RIGHT('00000' + CAST(m.MemberID AS VARCHAR(10)), 5) AS QrCode,
       m.FullName, m.PhoneNumber, a.Email, a.Status, p.PackageName, p.StartDate, p.EndDate, p.State
FROM dbo.MEMBER m
JOIN dbo.ACCOUNT a ON a.AccountID = m.AccountID
JOIN dbo.fn_PurchasedPackage_State(CAST(GETDATE() AS DATE)) p ON p.MemberID = m.MemberID
WHERE a.Email LIKE 'test.%@gmail.com'
ORDER BY m.MemberID;
GO
