-- S4-11C fixtures for UC 2.30 and UC 2.31.
-- Run on an isolated copy of the S4-05 Build 2 test database after loading the S4-01 seed.
-- Example: sqlcmd -S <test-server> -d FITLife_S4_11C_QA -E -C -b -i FITLife_S4-11C_Test_Data.sql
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

