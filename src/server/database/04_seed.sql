-- =========================================================================
-- FITLife | 04_seed.sql  (nguon: FITLife_Mock_Data.md, snapshot 2026-11-04)
-- Chay SAU 01, 02, 03 tren CSDL RONG (chay lai 01 de reset truoc khi seed lai).
-- Quy uoc: ID dang chu trong tai lieu -> so nguyen (CN01 -> 1, HD006 -> 6, Invoice/Detail HD006/2 -> 6, 2),
--          giu nguyen ID bang IDENTITY_INSERT.
-- Cot dan xuat khong seed: CurrentCyclePoints, Status goi, LineTotal, SalesCommission,
--          (UsedSessions la cot LUU tu ver 1.3 nen duoc seed: DK1 = 10, DK3 = 1 (ve Spa), DK7 = 2)
--          Totals*, PointsEarned, NetPay, SessionCommission (xem file 03 va phan kiem tra o cuoi).
-- Mat khau demo cua MOI tai khoan: abc123 (bcrypt, chi dung cho moi truong dev).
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
GO

-- Guard va seed nam trong CUNG batch (khong co GO o giua) de THROW dung ca script khi CSDL da co du lieu.
IF EXISTS (SELECT 1 FROM dbo.ACCOUNT)
    THROW 50100, 'The database already contains data. Re-run 01_create_tables.sql (and 02, 03) to reset before seeding.', 1;

BEGIN TRANSACTION;

-- 1. ACCOUNT
SET IDENTITY_INSERT dbo.ACCOUNT ON;
INSERT INTO dbo.ACCOUNT (AccountID, Email, PasswordHash, Role, CreatedAt, Status) VALUES
( 1, 'michael.turner@gmail.com', '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'BranchManager', '2024-03-01T08:00:00', 'Active'),
( 2, 'emily.carter@gmail.com'  , '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'Receptionist' , '2025-01-06T08:00:00', 'Active'),
( 3, 'james.parker@gmail.com'  , '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'PT'           , '2024-08-15T08:00:00', 'Active'),
( 4, 'olivia.bennett@gmail.com', '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'YogaCoach'    , '2025-02-10T08:00:00', 'Active'),
( 5, 'daniel.brooks@gmail.com' , '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'SalesStaff'   , '2025-05-01T08:00:00', 'Active'),
( 6, 'william.hayes@gmail.com' , '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'Admin'        , '2023-01-01T08:00:00', 'Active'),
( 7, 'grace.mitchell@gmail.com', '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'Receptionist' , '2025-03-01T08:00:00', 'Active'),
( 8, 'andrew.collins@gmail.com', '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'PT'           , '2025-06-01T08:00:00', 'Disabled'),
( 9, 'hannah.reed@gmail.com'   , '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'BranchManager', '2024-05-01T08:00:00', 'Active'),
(10, 'linda.morgan@gmail.com'  , '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'SpaStaff'     , '2025-09-01T08:00:00', 'Active'),
(11, 'adam.nelson@gmail.com'   , '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'Member'       , '2026-01-10T10:10:00', 'Active'),
(12, 'betty.thompson@gmail.com', '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'Member'       , '2026-08-01T09:15:00', 'Active'),
(13, 'peter.lewis@gmail.com'   , '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'Member'       , '2026-03-05T18:35:00', 'Active'),
(14, 'mia.palmer@gmail.com'    , '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'Member'       , '2026-09-20T18:25:00', 'Active');
SET IDENTITY_INSERT dbo.ACCOUNT OFF;

-- 2. EMPLOYEE
SET IDENTITY_INSERT dbo.EMPLOYEE ON;
INSERT INTO dbo.EMPLOYEE (EmployeeID, FullName, Phone, Position, HireDate, Status, TerminationDate, AccountID) VALUES
( 1, N'Michael Turner', '0908111001', 'BranchManager', '2024-03-01', 'Working', NULL        ,  1),
( 2, N'Emily Carter'  , '0908111002', 'Receptionist' , '2025-01-06', 'Working', NULL        ,  2),
( 3, N'James Parker'  , '0908111003', 'PT'           , '2024-08-15', 'Working', NULL        ,  3),
( 4, N'Olivia Bennett', '0908111004', 'YogaCoach'    , '2025-02-10', 'Working', NULL        ,  4),
( 5, N'Daniel Brooks' , '0908111005', 'SalesStaff'   , '2025-05-01', 'Working', NULL        ,  5),
( 6, N'William Hayes' , '0908111006', 'Admin'        , '2023-01-01', 'Working', NULL        ,  6),
( 7, N'Grace Mitchell', '0908111007', 'Receptionist' , '2025-03-01', 'Working', NULL        ,  7),
( 8, N'Andrew Collins', '0908111008', 'PT'           , '2025-06-01', 'Left'   , '2026-10-15',  8),
( 9, N'Hannah Reed'   , '0908111009', 'BranchManager', '2024-05-01', 'Working', NULL        ,  9),
(10, N'Linda Morgan'  , '0908111010', 'SpaStaff'     , '2025-09-01', 'Working', NULL        , 10);
SET IDENTITY_INSERT dbo.EMPLOYEE OFF;

-- 3. BRANCH (quan ly: NV01 -> CN01, NV09 -> CN02)
SET IDENTITY_INSERT dbo.BRANCH ON;
INSERT INTO dbo.BRANCH (BranchID, BranchName, Phone, Address, OpenTime, CloseTime, MaxCapacity, Status, ManagerID) VALUES
(1, N'FITLife District 1', '028 3822 1001', N'12 Le Loi Street, Ben Nghe Ward, District 1, Ho Chi Minh City', '06:00', '22:00', 300, 'Active', 1),
(2, N'FITLife Thu Duc'   , '028 3896 2002', N'45 Vo Van Ngan Street, Thu Duc City, Ho Chi Minh City'        , '06:00', '22:00', 250, 'Active', 9);
SET IDENTITY_INSERT dbo.BRANCH OFF;

-- 4. BRANCHASSIGNMENT
SET IDENTITY_INSERT dbo.BRANCHASSIGNMENT ON;
INSERT INTO dbo.BRANCHASSIGNMENT (BranchAssignmentID, EmployeeID, BranchID, StartDate, EndDate) VALUES
( 1,  1, 1, '2024-03-01', NULL),
( 2,  2, 1, '2025-01-06', NULL),
( 3,  3, 1, '2024-08-15', '2026-09-30'),
( 4,  3, 2, '2026-10-01', NULL),
( 5,  4, 1, '2025-02-10', NULL),
( 6,  5, 1, '2025-05-01', NULL),
( 7,  6, 1, '2023-01-01', NULL),
( 8,  7, 2, '2025-03-01', NULL),
( 9,  8, 2, '2025-06-01', '2026-10-15'),
(10,  9, 2, '2024-05-01', NULL),
(11, 10, 2, '2025-09-01', NULL);
SET IDENTITY_INSERT dbo.BRANCHASSIGNMENT OFF;

-- 5. AMENITY, BRANCH_AMENITY
SET IDENTITY_INSERT dbo.AMENITY ON;
INSERT INTO dbo.AMENITY (AmenityID, AmenityName, Description) VALUES
(1, N'Gym Room'     , N'Free weights and cardio machines'),
(2, N'Yoga Room'    , N'Hardwood-floor studio'),
(3, N'Sauna'        , N'Dry sauna room'),
(4, N'Swimming Pool', N'25 m swimming pool');
SET IDENTITY_INSERT dbo.AMENITY OFF;

INSERT INTO dbo.BRANCH_AMENITY (BranchID, AmenityID) VALUES
(1, 1), (1, 2), (1, 3),
(2, 1), (2, 3), (2, 4);

-- 6. TIMESLOT (IsCounted: Co = 1, Khong = 0)
SET IDENTITY_INSERT dbo.TIMESLOT ON;
INSERT INTO dbo.TIMESLOT (TimeSlotID, IsCounted, StartTime, EndTime) VALUES
(1, 1, '06:00', '09:00'),
(2, 1, '09:00', '12:00'),
(3, 1, '12:00', '17:00'),
(4, 1, '17:00', '20:00'),
(5, 0, '20:00', '22:00');
SET IDENTITY_INSERT dbo.TIMESLOT OFF;

-- 7. WORKSCHEDULE
SET IDENTITY_INSERT dbo.WORKSCHEDULE ON;
INSERT INTO dbo.WORKSCHEDULE (WorkScheduleID, BranchAssignmentID, TimeSlotID, WorkDate, Status) VALUES
(1,  2, 1, '2026-11-03', 'Completed'),
(2,  6, 4, '2026-11-03', 'Absent'),
(3,  8, 4, '2026-11-04', 'Scheduled'),
(4,  4, 4, '2026-11-06', 'Scheduled'),
(5, 11, 3, '2026-11-04', 'Cancelled');
SET IDENTITY_INSERT dbo.WORKSCHEDULE OFF;

-- 8. AGREEMENT
SET IDENTITY_INSERT dbo.AGREEMENT ON;
INSERT INTO dbo.AGREEMENT (AgreementID, EmployeeID, AgreementType, Value, EffectiveFrom, EffectiveTo) VALUES
( 1,  1, 'Salary'      , 15000000, '2024-03-01', NULL),
( 2,  2, 'Salary'      ,  8000000, '2025-01-06', NULL),
( 3,  3, 'Salary'      ,  9000000, '2024-08-15', '2025-12-31'),
( 4,  3, 'Salary'      , 10000000, '2026-01-01', NULL),
( 5,  3, 'PTCommission',       30, '2024-08-15', NULL),
( 6,  4, 'YogaFee'     ,   300000, '2025-02-10', NULL),
( 7,  5, 'Salary'      ,  7500000, '2025-05-01', NULL),
( 8,  6, 'Salary'      , 30000000, '2023-01-01', NULL),
( 9,  7, 'Salary'      ,  8000000, '2025-03-01', NULL),
(10,  8, 'Salary'      ,  8500000, '2025-06-01', '2026-10-15'),
(11,  8, 'PTCommission',       25, '2025-06-01', '2026-10-15'),
(12,  9, 'Salary'      , 15000000, '2024-05-01', NULL),
(13, 10, 'Salary'      ,  7000000, '2025-09-01', NULL);
SET IDENTITY_INSERT dbo.AGREEMENT OFF;

-- 9. MEMBERTIER, MEMBER
SET IDENTITY_INSERT dbo.MEMBERTIER ON;
INSERT INTO dbo.MEMBERTIER (TierID, TierName, TierRank, MinCyclePoints, DiscountPercent) VALUES
(1, 'Silver'  , 1,   0,  0),
(2, 'Gold'    , 2, 100,  5),
(3, 'Platinum', 3, 300, 10);
SET IDENTITY_INSERT dbo.MEMBERTIER OFF;

SET IDENTITY_INSERT dbo.MEMBER ON;
INSERT INTO dbo.MEMBER (MemberID, AccountID, TierID, FullName, Phone, NationalID, PhotoUrl, Gender, DateOfBirth, RegisteredDate, TierUpdatedDate) VALUES
(1, 11, 2, N'Adam Nelson'   , '0901234567', '079201001234', '/uploads/members/M001.jpg', 'Male'  , '1998-04-12', '2026-01-10', '2026-06-15'),
(2, 12, 1, N'Betty Thompson', '0912345678', '079302005678', '/uploads/members/M002.jpg', 'Female', '2000-09-23', '2026-08-01', '2026-08-01'),
(3, 13, 1, N'Peter Lewis'   , '0987654321', '079099003456', '/uploads/members/M003.jpg', 'Male'  , '1995-12-01', '2026-03-05', '2026-03-05'),
(4, 14, 2, N'Mia Palmer'    , '0933456789', '079303007890', '/uploads/members/M004.jpg', 'Female', '2003-06-30', '2026-09-20', '2026-09-20');
SET IDENTITY_INSERT dbo.MEMBER OFF;

-- 10. CHECKIN (CI004 dang mo)
SET IDENTITY_INSERT dbo.CHECKIN ON;
INSERT INTO dbo.CHECKIN (CheckInID, MemberID, BranchID, CheckInTime, CheckOutTime) VALUES
(1, 1, 1, '2026-11-02T17:45:00', '2026-11-02T19:10:00'),
(2, 2, 1, '2026-11-03T06:05:00', '2026-11-03T07:30:00'),
(3, 4, 2, '2026-11-03T18:00:00', '2026-11-03T19:30:00'),
(4, 1, 2, '2026-11-04T18:20:00', NULL);
SET IDENTITY_INSERT dbo.CHECKIN OFF;

-- 11. PACKAGE
SET IDENTITY_INSERT dbo.PACKAGE ON;
INSERT INTO dbo.PACKAGE (PackageID, PackageName, ServiceType, DurationMonths, TotalSessions, Price, SalesCommissionRate, Status, Description, ImageUrl) VALUES
(1, N'Gym 3 Months'           , 'Gym' ,    3, NULL, 1800000, 5, 'OnSale'      , N'Unlimited access at all branches'         , '/uploads/packages/P01.jpg'),
(2, N'Gym 12 Months'          , 'Gym' ,   12, NULL, 5500000, 6, 'OnSale'      , N'Best value for long-term members'         , '/uploads/packages/P02.jpg'),
(3, N'Yoga 6 Months'          , 'Yoga',    6, NULL, 3600000, 5, 'OnSale'      , N'Register for scheduled Yoga sessions'     , '/uploads/packages/P03.jpg'),
(4, N'PT 1-on-1 (10 sessions)', 'PT'  ,    6,   10, 4000000, 8, 'OnSale'      , N'10 sessions with a PT, valid for 6 months', '/uploads/packages/P04.jpg'),
(5, N'Single Spa Pass'        , 'Spa' , NULL,    1,  350000, 3, 'OnSale'      , N'One Sauna/Spa visit'                      , '/uploads/packages/P05.jpg'),
(6, N'Gym 6 Months'           , 'Gym' ,    6, NULL, 3200000, 5, 'Discontinued', N'No longer sold'                           , '/uploads/packages/P06.jpg');
SET IDENTITY_INSERT dbo.PACKAGE OFF;

-- 12. PRODUCT, PRODUCTVARIANT
SET IDENTITY_INSERT dbo.PRODUCT ON;
INSERT INTO dbo.PRODUCT (ProductID, ProductName, ProductType, SalesCommissionRate, Description) VALUES
(1, N'Dymatize ISO 100 Hydrolyzed', 'WheyProtein', 3, N'Hydrolyzed whey isolate, 25 g protein per serving'),
(2, N'FITLife Water Bottle'       , 'WaterBottle', 2, N'BPA-free Tritan plastic bottle'),
(3, N'TPE Yoga Mat'               , 'YogaMat'    , 2, N'Double-sided non-slip mat');
SET IDENTITY_INSERT dbo.PRODUCT OFF;

SET IDENTITY_INSERT dbo.PRODUCTVARIANT ON;
INSERT INTO dbo.PRODUCTVARIANT (VariantID, ProductID, Size, Flavour, Colour, Price, ImageUrl, Status) VALUES
(1, 1, '3lbs', 'Gourmet Chocolate', NULL    , 2790000, '/uploads/products/V01.jpg', 'OnSale'),
(2, 1, '3lbs', 'Gourmet Vanilla'  , NULL    , 2790000, '/uploads/products/V02.jpg', 'OnSale'),
(3, 1, '5lbs', 'Gourmet Chocolate', NULL    , 4190000, '/uploads/products/V03.jpg', 'OnSale'),
(4, 1, '5lbs', 'Gourmet Vanilla'  , NULL    , 4190000, '/uploads/products/V04.jpg', 'Discontinued'),
(5, 2, '1L'  , NULL               , 'Black' ,  150000, '/uploads/products/V05.jpg', 'OnSale'),
(6, 3, '6mm' , NULL               , 'Purple',  450000, '/uploads/products/V06.jpg', 'OnSale');
SET IDENTITY_INSERT dbo.PRODUCTVARIANT OFF;

-- 13. INVOICE (HD007 = khach vang lai: MemberID, TierID NULL)
SET IDENTITY_INSERT dbo.INVOICE ON;
INSERT INTO dbo.INVOICE (InvoiceID, MemberID, BranchID, IssuedByID, SoldByID, TierID, TierDiscountPercent, VatPercent, PaymentDate, PaymentMethod) VALUES
(1,    1, 1, 2, 3,    1, 0, 8, '2026-01-10T10:15:00', 'Card'),
(2,    3, 2, 7, 7,    1, 0, 8, '2026-03-05T18:40:00', 'VNPay'),
(3,    1, 1, 2, 5,    1, 0, 8, '2026-06-15T19:05:00', 'VNPay'),
(4,    2, 1, 2, 5,    1, 0, 8, '2026-08-01T09:20:00', 'Cash'),
(5,    1, 1, 2, 2,    2, 5, 8, '2026-09-02T17:50:00', 'Cash'),
(6,    4, 2, 7, 8,    1, 0, 8, '2026-09-20T18:30:00', 'Card'),
(7, NULL, 2, 7, 7, NULL, 0, 8, '2026-10-12T08:10:00', 'Cash');
SET IDENTITY_INSERT dbo.INVOICE OFF;

-- 14. INVOICELINE (khoa gia ghep: khong co IDENTITY)
INSERT INTO dbo.INVOICELINE (InvoiceID, LineID, PackageID, VariantID, Quantity, UnitPriceAtSale, SalesCommissionRateApplied) VALUES
(1, 1,    4, NULL, 1, 4000000, 8),
(1, 2, NULL,    3, 1, 4190000, 3),
(2, 1,    1, NULL, 1, 1800000, 5),
(2, 2,    5, NULL, 1,  350000, 3),
(3, 1,    2, NULL, 1, 5500000, 6),
(4, 1,    3, NULL, 1, 3600000, 5),
(4, 2, NULL,    6, 1,  450000, 2),
(5, 1, NULL,    5, 2,  150000, 2),
(6, 1,    2, NULL, 1, 5500000, 6),
(6, 2,    4, NULL, 1, 4000000, 8),
(6, 3, NULL,    1, 1, 2790000, 3),
(7, 1, NULL,    5, 1,  150000, 2);

-- 15. SUBSCRIPTION
SET IDENTITY_INSERT dbo.SUBSCRIPTION ON;
INSERT INTO dbo.SUBSCRIPTION (SubscriptionID, MemberID, InvoiceID, LineID, StartDate, EndDate, TotalSessions, UsedSessions) VALUES
(1, 1, 1, 1, '2026-01-10', '2026-07-09',   10,   10),
(2, 3, 2, 1, '2026-03-05', '2026-06-04', NULL, NULL),
(3, 3, 2, 2, '2026-03-05', '2026-04-03',    1,    1),
(4, 1, 3, 1, '2026-06-15', '2027-06-14', NULL, NULL),
(5, 2, 4, 1, '2026-08-01', '2027-01-31', NULL, NULL),
(6, 4, 6, 1, '2026-09-20', '2027-09-19', NULL, NULL),
(7, 4, 6, 2, '2026-09-20', '2027-03-19',   10,    2);
SET IDENTITY_INSERT dbo.SUBSCRIPTION OFF;

-- 16. BRANCHSTOCK (ton hien tai, sau moi giao dich) va STOCKTRANSACTION
INSERT INTO dbo.BRANCHSTOCK (BranchID, VariantID, QuantityOnHand, MinimumQuantity) VALUES
(1, 1, 20,  5),
(1, 3,  7,  3),
(1, 5, 46, 10),
(1, 6,  0,  3),
(2, 1, 11,  5),
(2, 5, 29, 10);

SET IDENTITY_INSERT dbo.STOCKTRANSACTION ON;
INSERT INTO dbo.STOCKTRANSACTION (StockTransactionID, BranchID, VariantID, EmployeeID, InvoiceID, LineID, Quantity, TransactionType, TransactionTime) VALUES
( 1, 1, 3, 2, NULL, NULL,  8, 'StockIn' , '2026-01-05T09:00:00'),
( 2, 1, 3, 2,    1,    2,  1, 'StockOut', '2026-01-10T10:15:00'),
( 3, 1, 6, 2, NULL, NULL,  1, 'StockIn' , '2026-07-20T09:00:00'),
( 4, 1, 6, 2,    4,    2,  1, 'StockOut', '2026-08-01T09:20:00'),
( 5, 1, 5, 2, NULL, NULL, 48, 'StockIn' , '2026-08-20T09:00:00'),
( 6, 1, 5, 2,    5,    1,  2, 'StockOut', '2026-09-02T17:50:00'),
( 7, 2, 1, 7, NULL, NULL, 12, 'StockIn' , '2026-09-01T09:00:00'),
( 8, 2, 1, 7,    6,    3,  1, 'StockOut', '2026-09-20T18:30:00'),
( 9, 2, 5, 7, NULL, NULL, 30, 'StockIn' , '2026-10-01T09:00:00'),
(10, 2, 5, 7,    7,    1,  1, 'StockOut', '2026-10-12T08:10:00'),
(11, 1, 1, 2, NULL, NULL, 20, 'StockIn' , '2026-10-20T09:00:00');
SET IDENTITY_INSERT dbo.STOCKTRANSACTION OFF;

-- 17. PTASSIGNMENT
SET IDENTITY_INSERT dbo.PTASSIGNMENT ON;
INSERT INTO dbo.PTASSIGNMENT (PTAssignmentID, SubscriptionID, AssignedPTID, StartDate, EndDate) VALUES
(1, 1, 3, '2026-01-10', '2026-07-09'),
(2, 7, 8, '2026-09-20', '2026-10-15'),
(3, 7, 3, '2026-10-16', NULL);
SET IDENTITY_INSERT dbo.PTASSIGNMENT OFF;

-- 18. PTAPPOINTMENT
-- Tai lieu chi ghi ngay hen + khung gio; AppointmentDate duoc dat = gio bat dau khung gio (KG04 = 17:00).
-- (LH007 dat ngay 02/04 de thang 01/2026 chi co 1 buoi Completed -> hoa hong khop PAYROLL 1.)
-- LH007..LH015: 9 buoi Completed bo sung cho DK001 (tai lieu ghi "DK001's other completed sessions are omitted"),
--   de so lich hen Completed cua DK1 = 10 khop UsedSessions da seed (xem vw_Subscription_UsedSessionsCheck). Xoa neu khong can.
SET IDENTITY_INSERT dbo.PTAPPOINTMENT ON;
INSERT INTO dbo.PTAPPOINTMENT (AppointmentID, PTAssignmentID, BranchID, TimeSlotID, AppointmentDate, Status, Note, CancelledBy, CancelReason, CancelledAt) VALUES
( 1, 1, 1, 4, '2026-01-15T17:00:00', 'Completed', NULL                            , NULL    , NULL                      , NULL),
( 2, 1, 1, 4, '2026-01-22T17:00:00', 'Cancelled', NULL                            , 'Member', N'Away on a business trip', '2026-01-21T20:30:00'),
( 3, 2, 2, 4, '2026-09-25T17:00:00', 'Completed', NULL                            , NULL    , NULL                      , NULL),
( 4, 2, 2, 4, '2026-10-02T17:00:00', 'Completed', NULL                            , NULL    , NULL                      , NULL),
( 5, 3, 2, 4, '2026-11-06T17:00:00', 'Booked'   , N'First session with the new PT', NULL    , NULL                      , NULL),
( 6, 2, 2, 4, '2026-10-20T17:00:00', 'Cancelled', NULL                            , 'System', N'PT changed'             , '2026-10-15T18:00:00'),
( 7, 1, 1, 4, '2026-04-02T17:00:00', 'Completed', NULL                            , NULL    , NULL                      , NULL),
( 8, 1, 1, 4, '2026-02-05T17:00:00', 'Completed', NULL                            , NULL    , NULL                      , NULL),
( 9, 1, 1, 4, '2026-02-12T17:00:00', 'Completed', NULL                            , NULL    , NULL                      , NULL),
(10, 1, 1, 4, '2026-02-19T17:00:00', 'Completed', NULL                            , NULL    , NULL                      , NULL),
(11, 1, 1, 4, '2026-02-26T17:00:00', 'Completed', NULL                            , NULL    , NULL                      , NULL),
(12, 1, 1, 4, '2026-03-05T17:00:00', 'Completed', NULL                            , NULL    , NULL                      , NULL),
(13, 1, 1, 4, '2026-03-12T17:00:00', 'Completed', NULL                            , NULL    , NULL                      , NULL),
(14, 1, 1, 4, '2026-03-19T17:00:00', 'Completed', NULL                            , NULL    , NULL                      , NULL),
(15, 1, 1, 4, '2026-03-26T17:00:00', 'Completed', NULL                            , NULL    , NULL                      , NULL);
SET IDENTITY_INSERT dbo.PTAPPOINTMENT OFF;

-- 19. FEEDBACK
INSERT INTO dbo.FEEDBACK (AppointmentID, Rating, RatedDate, Comment) VALUES
(1, 5, '2026-01-15T00:00:00', N'The PT was thorough and enthusiastic'),
(3, 4, '2026-09-26T00:00:00', NULL);

-- 20. YOGA
SET IDENTITY_INSERT dbo.YOGACLASS ON;
INSERT INTO dbo.YOGACLASS (YogaClassID, ClassName, Level) VALUES
(1, N'Hatha Basics', 'Beginner'),
(2, N'Vinyasa Flow', 'Intermediate');
SET IDENTITY_INSERT dbo.YOGACLASS OFF;

-- DayOfWeek: 3 = Weekday Ba, 5 = Weekday Year
SET IDENTITY_INSERT dbo.YOGACLASSSCHEDULE ON;
INSERT INTO dbo.YOGACLASSSCHEDULE (YogaClassScheduleID, YogaClassID, BranchID, TimeSlotID, DayOfWeek, Capacity) VALUES
(1, 1, 1, 1, 3, 20),
(2, 2, 1, 4, 5, 15);
SET IDENTITY_INSERT dbo.YOGACLASSSCHEDULE OFF;

SET IDENTITY_INSERT dbo.YOGASESSION ON;
INSERT INTO dbo.YOGASESSION (YogaSessionID, YogaClassScheduleID, InstructorID, SessionDate, Status) VALUES
(1, 1, 4, '2026-10-27', 'Completed'),
(2, 1, 4, '2026-11-03', 'Completed'),
(3, 2, 4, '2026-11-05', 'Scheduled');
SET IDENTITY_INSERT dbo.YOGASESSION OFF;

SET IDENTITY_INSERT dbo.YOGAPARTICIPATION ON;
INSERT INTO dbo.YOGAPARTICIPATION (ParticipationID, YogaSessionID, SubscriptionID, Status) VALUES
(1, 1, 5, 'Registered'),
(2, 2, 5, 'Cancelled'),
(3, 3, 5, 'Registered');
SET IDENTITY_INSERT dbo.YOGAPARTICIPATION OFF;

-- 21. PAYROLL (PayMonth dang MM/YYYY nhu tai lieu)
SET IDENTITY_INSERT dbo.PAYROLL ON;
INSERT INTO dbo.PAYROLL (PayrollID, EmployeeID, BranchID, PayMonth, BaseSalary, TotalCommission, Bonus, Deductions, PaymentDate, Status) VALUES
(1, 3, 1, '01/2026', 10000000, 565700,      0, 500000, '2026-02-05', 'Paid'),
(2, 8, 2, '09/2026',  8500000, 833700,      0, 500000, '2026-10-05', 'Paid'),
(3, 4, 1, '10/2026',        0, 300000,      0,      0, NULL        , 'Draft'),
(4, 3, 2, '10/2026', 10000000,      0, 500000, 500000, NULL        , 'Draft');
SET IDENTITY_INSERT dbo.PAYROLL OFF;

-- 22. OCCUPANCYSTAT, DAILYBRANCHREVENUE
INSERT INTO dbo.OCCUPANCYSTAT (BranchID, TimeSlotID, StatDate, PeakCount, OccupancyRate) VALUES
(1, 4, '2026-11-02', 152, 50.67),
(1, 1, '2026-11-03',  64, 21.33),
(2, 4, '2026-11-03', 188, 75.20);

INSERT INTO dbo.DAILYBRANCHREVENUE (BranchID, RevenueDate, TotalRevenue, InvoiceCount, UpdatedAt) VALUES
(1, '2026-01-10',  8190000, 1, '2026-01-10T10:15:00'),
(2, '2026-03-05',  2150000, 1, '2026-03-05T18:40:00'),
(1, '2026-06-15',  5500000, 1, '2026-06-15T19:05:00'),
(1, '2026-08-01',  4050000, 1, '2026-08-01T09:20:00'),
(1, '2026-09-02',   285000, 1, '2026-09-02T17:50:00'),
(2, '2026-09-20', 12290000, 1, '2026-09-20T18:30:00'),
(2, '2026-10-12',   150000, 1, '2026-10-12T08:10:00');

COMMIT TRANSACTION;
GO

-- =========================================================================
-- KIEM TRA: ket qua phai khop Mock Data
-- =========================================================================
-- Points chu ky 2026: HV1 = 138, HV2 = 40, HV3 = 21, HV4 = 122
SELECT MemberID, CurrentCyclePoints, CurrentTierID, TierByPoints FROM dbo.vw_Member_CurrentCyclePoints ORDER BY MemberID;

-- Hoa don: tong tien hang, giam, phai tra, diem
--   HD1 8,190,000 / 0 / 8,845,200 / 81      HD2 2,150,000 / 0 / 2,322,000 / 21
--   HD3 5,500,000 / 0 / 5,940,000 / 55      HD4 4,050,000 / 0 / 4,374,000 / 40
--   HD5   300,000 / 15,000 / 307,800 / 2    HD6 12,290,000 / 0 / 13,273,200 / 122
--   HD7   150,000 / 0 / 162,000 / 0
SELECT InvoiceID, Subtotal, TierDiscountAmount, TotalPayable, PointsEarned FROM dbo.vw_Invoice_Totals ORDER BY InvoiceID;

-- Luong thuc lanh: 10,065,700 / 8,833,700 / 300,000 / 10,000,000
SELECT PayrollID, NetPay FROM dbo.vw_Payroll_NetPay ORDER BY PayrollID;

-- Doi chieu TotalCommission da chot voi nguon tinh (Difference phai = 0 o ca 4 bang luong)
SELECT PayrollID, TotalCommission, RecomputedCommission, Difference FROM dbo.vw_Payroll_Reconciliation ORDER BY PayrollID;

-- Trang thai goi o ngay 2026-11-04: DK1 OutOfSessions(10), DK2 Expired, DK3 OutOfSessions(1, ve Spa), DK4 Valid, DK5 Valid, DK6 Valid, DK7 Valid(2)
--   UsedSessions la cot luu nen ve Spa (DK3) ghi duoc luot dung = 1.
SELECT SubscriptionID, TotalSessions, UsedSessions, Status FROM dbo.fn_Subscription_Status('2026-11-04') ORDER BY SubscriptionID;
GO

-- Doi chieu UsedSessions voi lich hen PT Completed (Difference phai = 0: DK1 = 10, DK7 = 2)
SELECT SubscriptionID, UsedSessions, CompletedAppointments, Difference FROM dbo.vw_Subscription_UsedSessionsCheck ORDER BY SubscriptionID;
GO
