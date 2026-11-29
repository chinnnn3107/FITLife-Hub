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


/*
Manual analytics fixture preparation (Build 2, business date 2026-11-28)
Use a separate disposable QA snapshot per scenario below. Keep the branch,
staff, slot, catalog and tier reference rows. Start with empty transactional
history for the measured branches/periods. A populated demo month will change
the expected totals. Restore the snapshot between scenarios.

GROWTH (UC 2.34)
1. Call sp_CreateMember for G-A, G-B and G-C with distinct email, phone and
   national ID, the seed password hash and @RegisteredDate of Nov 5, 6 and 7
   respectively. Capture each @MemberID OUTPUT. Use November 2026 throughout.
2. For each sale call sp_CreateInvoice with PaymentMethod Cash, one P1
   (Packages JSON [{"packageId":1}]), that member and the stated IssuedAt.
   Use employee 2 at branch 1 and employee 7 at branch 2.
   Issue G-A/B1 Nov 5, G-B/B1 Nov 6 and Nov 20, G-C/B2 Nov 7 and Nov 21.
3. Check November by branch: B1 has two new members and one renewal;
   B2 has one new member and one renewal. Five purchases are valid on Nov 28.

RETENTION (UC 2.34)
1. Create one active member per alias using sp_CreateMember. Buy one P1 per
   member as above. P1 lasts 90 inclusive days: use DATEADD(day,-89,endDate)
   for IssuedAt and register the member on or before that day.
2. At B1 use end dates 2026-11-27 (R-OLD), 2026-11-28 (R-DAY),
   2026-12-28 (R-EDGE) and 2026-12-29 (R-OUT). For 30 days from Nov 28,
   the expiring filter must include R-DAY and R-EDGE.
3. On a fresh snapshot create R-LONG and R-RECENT at B1 ending Dec 28,
   and a B2 member ending Dec 10. Insert one CHECK_IN per member using
   (MemberID, BranchID, CheckInTime, CheckOutTime), 17:00 to 17:15 on
   Oct 28, Nov 26 and Oct 20 respectively. The B1 inactive filter at
   30 days returns R-LONG. Use the controlled reference date above.

REV-MIXED and REV-6M (UC 2.32 and 2.33)
1. Use a fresh Silver member per package invoice to keep the tier discount
   at zero. Create a QA product variant, stock it in both branches and set
   its price before each sale. Use sp_CreateInvoice with explicit IssuedAt,
   a single item per line, Cash, and employee 2 (B1) or 7 (B2).
2. At B1 sell one retail unit for 90000 on Sep 15, 120000 on Oct 15 and
   100000 on Nov 15. On Nov 15 add a B1 mixed sale: a 200000 package and
   a 100000 product, DiscountAmount 30000. At B2 sell one retail unit for
   210000 on Nov 15. Verify B1 Nov 15 totals 370000 across two invoices.
3. For REV-6M restore the empty snapshot. Create two on-sale Gym packages A
   and B. Set PACKAGE.Price before each checkout: B at 900000 on May 27
   (B1), A at 400000 on May 28 (B1), A at 250000 on Nov 1 (B2), B at
   500000 on Nov 15 (B1). Retain the four invoice IDs. With the business
   date Nov 28, A totals 650000 and B totals 500000 in the six-month window.

OCCUPANCY (UC 2.35)
1. Use four distinct active B1 members and one B2 member with valid access.
   In CHECK_IN insert B1 visits on Nov 28 at 17:05, 17:20, 17:45 and 18:00;
   insert the B2 visit at 17:10. Use the same four columns as RETENTION and
   set checkout ten minutes after each arrival.
2. With capacities 300 and 250, B1 counts are 3 at 17:00 and 1 at 18:00.
   B2 has one at 17:00. A visit at exactly 18:00 belongs to the later slot.

RATING (UC 2.36)
1. Create trainer QA Trainer One assigned to B1 and QA Trainer Two assigned
   to B2. Give each a working shift and available PT slot on each date
   below. Sell P4 before Nov 5 to a member for each trainer and book one
   appointment per listed date using the corresponding purchase and shift.
2. For QA Trainer One complete Nov 5, 8, 12 and 20. Leave Nov 13 Booked.
   As the owning member call sp_RatePTAppointment with AppointmentID,
   MemberID and Rating for Nov 5 (5), Nov 8 (3) and Nov 20 (2).
   For QA Trainer Two complete Nov 10 and leave it unrated.
3. In Nov 1-15, B1 has three completed appointments, two ratings and
   average 4; B2 has one completion and no average. In Nov 16-28 B1 has
   one rating and average 2. Use the report branch and date filters.
*/
