-- =========================================================================
-- FITLife | seed/06-demo-seed.sql
-- Du lieu demo theo FITLife Mock Data (snapshot 2026-11-04), chuyen sang schema v1.2 (27 bang).
-- Chay SAU schema/, triggers/, views/, procedures/ tren CSDL RONG (chay lai run-all.ps1 de reset).
--
-- Du lieu danh muc / nhan su chen truc tiep (giu ID bang IDENTITY_INSERT). Nghiep vu (hoa don, lich hen PT,
-- dieu chuyen, nghi viec, buoi Spa, buoi nhom, yeu cau dat PT) chay qua procedures/ voi @Now trong qua khu, nen seed
-- cung kiem tra trigger + procedure:
-- ton kho, diem, hang, so buoi con lai, hoa hong deu do he thong tinh, khong nhap tay.
--
-- Doi so voi Mock Data cu: vai tro YogaCoach / SalesStaff / SpaStaff bo khoi thiet ke ->
--   Olivia Bennett = PT, Daniel Brooks va Linda Morgan = Receptionist. Goi Yoga -> GroupClass, them Instructor
--   Sophia Ramirez day lop nhom. Goi PT khong gan PT (v1.2). Khong con payroll, VAT.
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
SET NOCOUNT ON;
GO

-- Guard va seed nam trong CUNG batch (khong co GO o giua) de THROW dung ca script khi CSDL da co du lieu.
IF EXISTS (SELECT 1 FROM dbo.ACCOUNT)
    THROW 50999, 'The database already contains data. Run src/database/run-all.ps1 to rebuild the database before seeding.', 1;

BEGIN TRANSACTION;

DECLARE @hash VARCHAR(255) = '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u';

-- -------------------------------------------------------------------------
-- 1. DANH MUC: hang, khung gio, ca, chi nhanh, tien ich
-- -------------------------------------------------------------------------
SET IDENTITY_INSERT dbo.MEMBER_TIER ON;
INSERT INTO dbo.MEMBER_TIER (TierID, TierName, TierRank, MinYearlyPoints, DiscountPercent) VALUES
(1, N'Silver'  , 1,   0,  0),
(2, N'Gold'    , 2, 100,  5),
(3, N'Platinum', 3, 300, 10);     -- LOY-01
SET IDENTITY_INSERT dbo.MEMBER_TIER OFF;

-- 16 khung 1 tieng 06:00-22:00: TimeSlotID = gio bat dau - 5 (17:00-18:00 = 12)
SET IDENTITY_INSERT dbo.TIME_SLOT ON;
INSERT INTO dbo.TIME_SLOT (TimeSlotID, StartTime, EndTime)
SELECT h - 5, TIMEFROMPARTS(h, 0, 0, 0, 0), TIMEFROMPARTS(h + 1, 0, 0, 0, 0)
FROM (VALUES (6),(7),(8),(9),(10),(11),(12),(13),(14),(15),(16),(17),(18),(19),(20),(21)) v(h);
SET IDENTITY_INSERT dbo.TIME_SLOT OFF;

SET IDENTITY_INSERT dbo.WORK_SHIFT ON;
INSERT INTO dbo.WORK_SHIFT (ShiftID, ShiftName, StartTime, EndTime) VALUES
(1, N'Morning'  , '06:00', '12:00'),
(2, N'Afternoon', '12:00', '17:00'),
(3, N'Evening'  , '17:00', '22:00');
SET IDENTITY_INSERT dbo.WORK_SHIFT OFF;

SET IDENTITY_INSERT dbo.BRANCH ON;
INSERT INTO dbo.BRANCH (BranchID, BranchName, PhoneNumber, Address, OpenTime, CloseTime, MaxCapacity) VALUES
(1, N'FITLife District 1', '028 3822 1001', N'12 Le Loi Street, Ben Nghe Ward, District 1, Ho Chi Minh City', '06:00', '22:00', 300),
(2, N'FITLife Thu Duc'   , '028 3896 2002', N'45 Vo Van Ngan Street, Thu Duc City, Ho Chi Minh City'        , '06:00', '22:00', 250);
SET IDENTITY_INSERT dbo.BRANCH OFF;

-- Tien ich 5 (Boxing Ring) chua thuoc chi nhanh nao (BRA-04)
SET IDENTITY_INSERT dbo.AMENITY ON;
INSERT INTO dbo.AMENITY (AmenityID, AmenityName, Description) VALUES
(1, N'Gym Room'     , N'Free weights and cardio machines'),
(2, N'Yoga Room'    , N'Hardwood-floor studio'),
(3, N'Sauna'        , N'Dry sauna room'),
(4, N'Swimming Pool', N'25 m swimming pool'),
(5, N'Boxing Ring'  , NULL);
SET IDENTITY_INSERT dbo.AMENITY OFF;

INSERT INTO dbo.BRANCH_AMENITY (BranchID, AmenityID) VALUES
(1, 1), (1, 2), (1, 3),
(2, 1), (2, 3), (2, 4);

-- -------------------------------------------------------------------------
-- 2. GOI TAP, SAN PHAM, TON KHO BAN DAU (truoc cac hoa don)
-- -------------------------------------------------------------------------
SET IDENTITY_INSERT dbo.PACKAGE ON;
INSERT INTO dbo.PACKAGE (PackageID, PackageName, DurationDays, TotalSessions, PackageType, Price, IsOnSale, ImageUrl) VALUES
(1, N'Gym 3 Months'           ,  90, NULL, 'Gym' , 1800000, 1, '/uploads/packages/P01.jpg'),
(2, N'Gym 12 Months'          , 365, NULL, 'Gym' , 5500000, 1, '/uploads/packages/P02.jpg'),
(3, N'Group Class 6 Months'   , 180, NULL, 'GroupClass', 3600000, 1, '/uploads/packages/P03.jpg'),
(4, N'PT 1-on-1 (10 sessions)', 180,   10, 'PT'  , 4000000, 1, '/uploads/packages/P04.jpg'),
(5, N'Single Spa Pass'        ,   1,    1, 'Spa' ,  350000, 1, '/uploads/packages/P05.jpg'),
(6, N'Gym 6 Months'           , 180, NULL, 'Gym' , 3200000, 0, '/uploads/packages/P06.jpg');   -- ngung ban
SET IDENTITY_INSERT dbo.PACKAGE OFF;

SET IDENTITY_INSERT dbo.PRODUCT ON;
INSERT INTO dbo.PRODUCT (ProductID, ProductName, ProductType, Description) VALUES
(1, N'Dymatize ISO 100 Hydrolyzed', 'WheyProtein', N'Hydrolyzed whey isolate, 25 g protein per serving'),
(2, N'FITLife Water Bottle'       , 'WaterBottle', N'BPA-free Tritan plastic bottle'),
(3, N'TPE Yoga Mat'               , 'YogaMat'    , N'Double-sided non-slip mat');
SET IDENTITY_INSERT dbo.PRODUCT OFF;

SET IDENTITY_INSERT dbo.PRODUCT_VARIANT ON;
INSERT INTO dbo.PRODUCT_VARIANT (VariantID, ProductID, Size, Flavour, Colour, Price, ImageUrl, IsOnSale) VALUES
(1, 1, '3lbs', 'Gourmet Chocolate', NULL    , 2790000, '/uploads/products/V01.jpg', 1),
(2, 1, '3lbs', 'Gourmet Vanilla'  , NULL    , 2790000, '/uploads/products/V02.jpg', 1),
(3, 1, '5lbs', 'Gourmet Chocolate', NULL    , 4190000, '/uploads/products/V03.jpg', 1),
(4, 1, '5lbs', 'Gourmet Vanilla'  , NULL    , 4190000, '/uploads/products/V04.jpg', 0),
(5, 2, '1L'  , NULL               , 'Black' ,  150000, '/uploads/products/V05.jpg', 1),
(6, 3, '6mm' , NULL               , 'Purple',  450000, '/uploads/products/V06.jpg', 1);
SET IDENTITY_INSERT dbo.PRODUCT_VARIANT OFF;

-- Ton ban dau = ton cuoi + so luong ban trong cac hoa don ben duoi (trigger tru khi ban)
INSERT INTO dbo.BRANCH_INVENTORY (BranchID, VariantID, QuantityOnHand, MinimumQuantity) VALUES
(1, 1, 20,  5),
(1, 3,  8,  3),    -- HD1 ban 1 -> 7
(1, 5, 48, 10),    -- HD5 ban 2 -> 46
(1, 6,  1,  3),    -- HD4 ban 1 -> 0
(2, 1, 12,  5),    -- HD6 ban 1 -> 11
(2, 5, 30, 10);    -- HD7 ban 1 -> 29

-- -------------------------------------------------------------------------
-- 3. TAI KHOAN, NHAN VIEN, PHAN CONG (ACC-07)
-- -------------------------------------------------------------------------
SET IDENTITY_INSERT dbo.ACCOUNT ON;
INSERT INTO dbo.ACCOUNT (AccountID, Email, PasswordHash, Role, CreatedAt, Status) VALUES
( 1, 'michael.turner@gmail.com', @hash, 'BranchManager', '2024-03-01T08:00:00', 'Active'),
( 2, 'emily.carter@gmail.com'  , @hash, 'Receptionist' , '2025-01-06T08:00:00', 'Active'),
( 3, 'james.parker@gmail.com'  , @hash, 'PT'           , '2024-08-15T08:00:00', 'Active'),
( 4, 'olivia.bennett@gmail.com', @hash, 'PT'           , '2025-02-10T08:00:00', 'Active'),
( 5, 'daniel.brooks@gmail.com' , @hash, 'Receptionist' , '2025-05-01T08:00:00', 'Active'),
( 6, 'william.hayes@gmail.com' , @hash, 'Admin'        , '2023-01-01T08:00:00', 'Active'),
( 7, 'grace.mitchell@gmail.com', @hash, 'Receptionist' , '2025-03-01T08:00:00', 'Active'),
( 8, 'andrew.collins@gmail.com', @hash, 'PT'           , '2025-06-01T08:00:00', 'Active'),   -- khoa khi nghi viec (buoc 8)
( 9, 'hannah.reed@gmail.com'   , @hash, 'BranchManager', '2024-05-01T08:00:00', 'Active'),
(10, 'linda.morgan@gmail.com'  , @hash, 'Receptionist' , '2025-09-01T08:00:00', 'Active'),
(11, 'adam.nelson@gmail.com'   , @hash, 'Member'       , '2026-01-10T10:10:00', 'Active'),
(12, 'betty.thompson@gmail.com', @hash, 'Member'       , '2026-08-01T09:15:00', 'Active'),
(13, 'peter.lewis@gmail.com'   , @hash, 'Member'       , '2026-03-05T18:35:00', 'Active'),
(14, 'mia.palmer@gmail.com'    , @hash, 'Member'       , '2026-09-20T18:25:00', 'Active'),
(15, 'sophia.ramirez@gmail.com', @hash, 'Instructor'   , '2025-07-01T08:00:00', 'Active');
SET IDENTITY_INSERT dbo.ACCOUNT OFF;

SET IDENTITY_INSERT dbo.EMPLOYEE ON;
INSERT INTO dbo.EMPLOYEE (EmployeeID, FullName, PhoneNumber, Role, BaseSalary, SessionCommission, HireDate, Status, TerminationDate, AccountID) VALUES
( 1, N'Michael Turner', '0908111001', 'BranchManager', 15000000,   NULL, '2024-03-01', 'Working', NULL,  1),
( 2, N'Emily Carter'  , '0908111002', 'Receptionist' ,  8000000,   NULL, '2025-01-06', 'Working', NULL,  2),
( 3, N'James Parker'  , '0908111003', 'PT'           , 10000000, 200000, '2024-08-15', 'Working', NULL,  3),
( 4, N'Olivia Bennett', '0908111004', 'PT'           ,  9000000, 150000, '2025-02-10', 'Working', NULL,  4),
( 5, N'Daniel Brooks' , '0908111005', 'Receptionist' ,  7500000,   NULL, '2025-05-01', 'Working', NULL,  5),
( 6, N'William Hayes' , '0908111006', 'Admin'        , 30000000,   NULL, '2023-01-01', 'Working', NULL,  6),
( 7, N'Grace Mitchell', '0908111007', 'Receptionist' ,  8000000,   NULL, '2025-03-01', 'Working', NULL,  7),
( 8, N'Andrew Collins', '0908111008', 'PT'           ,  8500000, 180000, '2025-06-01', 'Working', NULL,  8),
( 9, N'Hannah Reed'   , '0908111009', 'BranchManager', 15000000,   NULL, '2024-05-01', 'Working', NULL,  9),
(10, N'Linda Morgan'  , '0908111010', 'Receptionist' ,  7000000,   NULL, '2025-09-01', 'Working', NULL, 10),
(11, N'Sophia Ramirez', '0908111011', 'Instructor'   ,  8000000,   NULL, '2025-07-01', 'Working', NULL, 15);
SET IDENTITY_INSERT dbo.EMPLOYEE OFF;

-- Quan ly: NV01 -> CN01, NV09 -> CN02 (BRA-03). James (3) dieu chuyen, Andrew (8) nghi viec: buoc 6, 8.
SET IDENTITY_INSERT dbo.BRANCH_ASSIGNMENT ON;
INSERT INTO dbo.BRANCH_ASSIGNMENT (BranchAssignmentID, EmployeeID, BranchID, StartDate, EndDate) VALUES
( 1,  1, 1, '2024-03-01', NULL),
( 2,  2, 1, '2025-01-06', NULL),
( 3,  3, 1, '2024-08-15', NULL),
( 4,  4, 1, '2025-02-10', NULL),
( 5,  5, 1, '2025-05-01', NULL),
( 6,  6, 1, '2023-01-01', NULL),
( 7,  7, 2, '2025-03-01', NULL),
( 8,  8, 2, '2025-06-01', NULL),
( 9,  9, 2, '2024-05-01', NULL),
(10, 10, 2, '2025-09-01', NULL),
(11, 11, 1, '2025-07-01', NULL);
SET IDENTITY_INSERT dbo.BRANCH_ASSIGNMENT OFF;

-- -------------------------------------------------------------------------
-- 4. HOI VIEN: bat dau o Silver, 0 diem (LOY-05); diem va hang do sp_CreateInvoice cap nhat
-- -------------------------------------------------------------------------
SET IDENTITY_INSERT dbo.MEMBER ON;
INSERT INTO dbo.MEMBER (MemberID, FullName, PhoneNumber, NationalID, Gender, DateOfBirth, RegisteredDate, LoyaltyPoints, PointsYear, TierID, AccountID) VALUES
(1, N'Adam Nelson'   , '0901234567', '079201001234', 'Male'  , '1998-04-12', '2026-01-10', 0, 2026, 1, 11),
(2, N'Betty Thompson', '0912345678', '079302005678', 'Female', '2000-09-23', '2026-08-01', 0, 2026, 1, 12),
(3, N'Peter Lewis'   , '0987654321', '079099003456', 'Male'  , '1995-12-01', '2026-03-05', 0, 2026, 1, 13),
(4, N'Mia Palmer'    , '0933456789', '079303007890', 'Female', '2003-06-30', '2026-09-20', 0, 2026, 1, 14);
SET IDENTITY_INSERT dbo.MEMBER OFF;

-- -------------------------------------------------------------------------
-- 5. HOA DON (sp_CreateInvoice, theo thu tu thoi gian). PurchasedPackageID duoc cap theo thu tu:
--    HD1 -> PP1 (PT, Adam) | HD2 -> PP2 (Gym 3M), PP3 (Spa) | HD3 -> PP4 (Gym 12M)
--    HD4 -> PP5 (GroupClass, Betty) | HD6 -> PP6 (Gym 12M), PP7 (PT, Mia)
-- -------------------------------------------------------------------------
DECLARE @inv INT, @appt INT;

EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = 1, @PaymentMethod = 'Card',
     @Packages = N'[{"packageId":4}]', @Products = N'[{"variantId":3,"quantity":1}]',
     @IssuedAt = '2026-01-10T10:15:00', @InvoiceID = @inv OUTPUT;                      -- HD1

-- -------------------------------------------------------------------------
-- 6. LICH LAM + LICH HEN PT cua Adam voi James tai CN01 (ca toi, khung 17:00 = 12)
-- -------------------------------------------------------------------------
SET IDENTITY_INSERT dbo.WORK_SCHEDULE ON;
INSERT INTO dbo.WORK_SCHEDULE (WorkScheduleID, EmployeeID, ShiftID, WorkDate, Status) VALUES
( 1, 3, 3, '2026-01-15', 'Scheduled'), ( 2, 3, 3, '2026-01-22', 'Scheduled'),
( 3, 3, 3, '2026-02-05', 'Scheduled'), ( 4, 3, 3, '2026-02-12', 'Scheduled'),
( 5, 3, 3, '2026-02-19', 'Scheduled'), ( 6, 3, 3, '2026-02-26', 'Scheduled'),
( 7, 3, 3, '2026-03-05', 'Scheduled'), ( 8, 3, 3, '2026-03-12', 'Scheduled'),
( 9, 3, 3, '2026-03-19', 'Scheduled'), (10, 3, 3, '2026-03-26', 'Scheduled'),
(11, 3, 3, '2026-04-02', 'Scheduled');
SET IDENTITY_INSERT dbo.WORK_SCHEDULE OFF;

-- Dat truoc 1 ngay; buoi 2 (22/01) hoi vien huy; cac buoi con lai PT xac nhan luc 18:05. Buoi 1 duoc danh gia 5.
-- Buoi 1 la buoi danh gia: James tai giao an len cung buoc xac nhan (PLN-02, PLN-03).
DECLARE @plan TABLE (WorkScheduleID INT PRIMARY KEY, Outcome VARCHAR(10) NOT NULL, Rating TINYINT NULL);
INSERT INTO @plan (WorkScheduleID, Outcome, Rating) VALUES
(1, 'Completed', 5), (2, 'Cancelled', NULL), (3, 'Completed', NULL), (4, 'Completed', NULL),
(5, 'Completed', NULL), (6, 'Completed', NULL), (7, 'Completed', NULL), (8, 'Completed', NULL),
(9, 'Completed', NULL), (10, 'Completed', NULL), (11, 'Completed', NULL);

DECLARE @ws INT = (SELECT MIN(WorkScheduleID) FROM @plan), @day DATETIME, @at DATETIME, @outcome VARCHAR(10), @rating TINYINT;
WHILE @ws IS NOT NULL
BEGIN
    SELECT @day = CAST(w.WorkDate AS DATETIME), @outcome = p.Outcome, @rating = p.Rating
    FROM @plan p JOIN dbo.WORK_SCHEDULE w ON w.WorkScheduleID = p.WorkScheduleID
    WHERE p.WorkScheduleID = @ws;

    SET @at = DATEADD(HOUR, -12, @day);                               -- 12:00 ngay hom truoc
    EXEC dbo.sp_BookPTAppointment @MemberID = 1, @PurchasedPackageID = 1, @WorkScheduleID = @ws,
         @TimeSlotID = 12, @Now = @at, @AppointmentID = @appt OUTPUT;

    IF @outcome = 'Completed'
    BEGIN
        SET @at = DATEADD(MINUTE, 18 * 60 + 5, @day);                 -- 18:05 cung ngay
        IF @ws = 1
        BEGIN
            EXEC dbo.sp_CompletePTAppointment @AppointmentID = @appt, @TrainerID = 3, @Now = @at,
                 @Note = N'Assessment: squat, push-up and plank tests. Focus on core stability.',
                 @PlanURL = 'plans/pp1/v1.pdf';
        END
        ELSE
            EXEC dbo.sp_CompletePTAppointment @AppointmentID = @appt, @TrainerID = 3, @Now = @at;
        IF @rating IS NOT NULL
            EXEC dbo.sp_RatePTAppointment @AppointmentID = @appt, @MemberID = 1, @Rating = @rating;
    END
    ELSE
    BEGIN
        SET @at = DATEADD(MINUTE, -(3 * 60 + 30), @day);              -- 20:30 ngay hom truoc
        EXEC dbo.sp_CancelPTAppointment @AppointmentID = @appt, @CancelledBy = 'Member', @Now = @at;
    END

    SET @ws = (SELECT MIN(WorkScheduleID) FROM @plan WHERE WorkScheduleID > @ws);
END

-- -------------------------------------------------------------------------
-- 7. CAC HOA DON TIEP THEO
-- -------------------------------------------------------------------------
EXEC dbo.sp_CreateInvoice @BranchID = 2, @EmployeeID = 7, @MemberID = 3, @PaymentMethod = 'VNPay',
     @Packages = N'[{"packageId":1},{"packageId":5}]',
     @IssuedAt = '2026-03-05T18:40:00', @InvoiceID = @inv OUTPUT;                      -- HD2

-- Peter dung ve Spa ngay mua (PKG-08): PP3 RemainingSessions 1 -> 0
EXEC dbo.sp_ConfirmSpaVisit @MemberID = 3, @PurchasedPackageID = 3, @Now = '2026-03-05T19:30:00';

EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = 1, @PaymentMethod = 'VNPay',
     @Packages = N'[{"packageId":2}]',
     @IssuedAt = '2026-06-15T19:05:00', @InvoiceID = @inv OUTPUT;                      -- HD3: Adam 136 diem -> Gold

EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = 2, @PaymentMethod = 'Cash',
     @Packages = N'[{"packageId":3}]', @Products = N'[{"variantId":6,"quantity":1}]',
     @IssuedAt = '2026-08-01T09:20:00', @InvoiceID = @inv OUTPUT;                      -- HD4

EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = 1, @PaymentMethod = 'Cash',
     @Products = N'[{"variantId":5,"quantity":2}]',
     @IssuedAt = '2026-09-02T17:50:00', @InvoiceID = @inv OUTPUT;                      -- HD5: Gold 5% = 15,000

EXEC dbo.sp_CreateInvoice @BranchID = 2, @EmployeeID = 7, @MemberID = 4, @PaymentMethod = 'Card',
     @Packages = N'[{"packageId":2},{"packageId":4}]', @Products = N'[{"variantId":1,"quantity":1}]',
     @IssuedAt = '2026-09-20T18:30:00', @InvoiceID = @inv OUTPUT;                      -- HD6: Mia 122 diem -> Gold

-- -------------------------------------------------------------------------
-- 8. LICH PT CUA MIA (Andrew, CN02), DIEU CHUYEN JAMES, ANDREW NGHI VIEC
-- -------------------------------------------------------------------------
SET IDENTITY_INSERT dbo.WORK_SCHEDULE ON;
INSERT INTO dbo.WORK_SCHEDULE (WorkScheduleID, EmployeeID, ShiftID, WorkDate, Status) VALUES
(12, 8, 3, '2026-09-25', 'Scheduled'),
(13, 8, 3, '2026-10-02', 'Scheduled'),
(14, 8, 3, '2026-10-20', 'Scheduled');
SET IDENTITY_INSERT dbo.WORK_SCHEDULE OFF;

EXEC dbo.sp_BookPTAppointment @MemberID = 4, @PurchasedPackageID = 7, @WorkScheduleID = 12, @TimeSlotID = 12,
     @Now = '2026-09-21T09:00:00', @AppointmentID = @appt OUTPUT;
EXEC dbo.sp_CompletePTAppointment @AppointmentID = @appt, @TrainerID = 8, @Now = '2026-09-25T18:10:00',
     @Note = N'Assessment done. Beginner level, knee care on lunges.', @PlanURL = 'plans/pp7/v1.pdf';
EXEC dbo.sp_RatePTAppointment @AppointmentID = @appt, @MemberID = 4, @Rating = 4;

-- James chuyen tu CN01 sang CN02 tu 01/10 (ASG-04): phan cong 3 dong lai, phan cong 12 mo
EXEC dbo.sp_TransferEmployee @EmployeeID = 3, @NewBranchID = 2, @TransferDate = '2026-10-01', @Now = '2026-09-28T10:00:00';

EXEC dbo.sp_BookPTAppointment @MemberID = 4, @PurchasedPackageID = 7, @WorkScheduleID = 13, @TimeSlotID = 12,
     @Now = '2026-09-26T09:00:00', @AppointmentID = @appt OUTPUT;
EXEC dbo.sp_CompletePTAppointment @AppointmentID = @appt, @TrainerID = 8, @Now = '2026-10-02T18:10:00',
     @Note = N'Upper body day 1 of the plan.';

EXEC dbo.sp_BookPTAppointment @MemberID = 4, @PurchasedPackageID = 7, @WorkScheduleID = 14, @TimeSlotID = 12,
     @Now = '2026-10-03T09:00:00', @AppointmentID = @appt OUTPUT;

EXEC dbo.sp_CreateInvoice @BranchID = 2, @EmployeeID = 7, @MemberID = NULL, @PaymentMethod = 'Cash',
     @Products = N'[{"variantId":5,"quantity":1}]',
     @IssuedAt = '2026-10-12T08:10:00', @InvoiceID = @inv OUTPUT;                      -- HD7: khach vang lai

-- Andrew nghi tu 15/10 (EMP-04): lich 20/10 va lich hen 20/10 bi huy (System, tra buoi), phan cong 8 dong,
-- tai khoan 8 bi khoa. Goi PT khong gan PT nen Mia dat tiep voi PT khac (PKG-07).
EXEC dbo.sp_EmployeeLeave @EmployeeID = 8, @TerminationDate = '2026-10-15', @Now = '2026-10-15T18:00:00';

-- -------------------------------------------------------------------------
-- 9. LICH LAM THANG 11 va lich hen sap toi cua Mia voi James (CN02)
-- -------------------------------------------------------------------------
SET IDENTITY_INSERT dbo.WORK_SCHEDULE ON;
INSERT INTO dbo.WORK_SCHEDULE (WorkScheduleID, EmployeeID, ShiftID, WorkDate, Status) VALUES
(15,  2, 1, '2026-11-03', 'Scheduled'),   -- Emily, CN01, sang
(16,  5, 3, '2026-11-03', 'Scheduled'),   -- Daniel, CN01, toi
(17,  7, 3, '2026-11-04', 'Scheduled'),   -- Grace, CN02, toi
(18, 10, 2, '2026-11-04', 'Scheduled'),   -- Linda, CN02, chieu (huy ben duoi)
(19,  3, 3, '2026-11-20', 'Scheduled'),   -- James, CN02, toi
(20,  4, 1, '2026-11-24', 'Scheduled');   -- Olivia, CN01, sang
SET IDENTITY_INSERT dbo.WORK_SCHEDULE OFF;

UPDATE dbo.WORK_SCHEDULE SET Status = 'Cancelled' WHERE WorkScheduleID = 18;

EXEC dbo.sp_BookPTAppointment @MemberID = 4, @PurchasedPackageID = 7, @WorkScheduleID = 19, @TimeSlotID = 12,
     @Now = '2026-11-10T09:00:00', @AppointmentID = @appt OUTPUT;

-- 27/11 17:00 khong co PT nao trong o CN02 -> Mia tao yeu cau dat PT (REQ-01)
DECLARE @req INT;
EXEC dbo.sp_CreateBookingRequest @MemberID = 4, @PurchasedPackageID = 7, @RequestedDate = '2026-11-27', @TimeSlotID = 12,
     @BranchID = 2, @Now = '2026-11-10T09:05:00', @RequestID = @req OUTPUT;

-- -------------------------------------------------------------------------
-- 9b. LOP NHOM: danh muc, lop, buoi cua Instructor Sophia (CN01, khung 18:00 = 13); Betty dang ky bang PP5
-- -------------------------------------------------------------------------
SET IDENTITY_INSERT dbo.GROUP_CLASS_CATEGORY ON;
INSERT INTO dbo.GROUP_CLASS_CATEGORY (GroupClassCategoryID, CategoryName) VALUES
(1, N'Yoga'), (2, N'Zumba'), (3, N'Boxing');
SET IDENTITY_INSERT dbo.GROUP_CLASS_CATEGORY OFF;

SET IDENTITY_INSERT dbo.GROUP_CLASS ON;
INSERT INTO dbo.GROUP_CLASS (GroupClassID, ClassName, GroupClassCategoryID) VALUES
(1, N'Morning Hatha Yoga', 1),
(2, N'Evening Vinyasa Flow', 1),
(3, N'Zumba Party', 2);
SET IDENTITY_INSERT dbo.GROUP_CLASS OFF;

SET IDENTITY_INSERT dbo.GROUP_SESSION ON;
INSERT INTO dbo.GROUP_SESSION (GroupSessionID, SessionDate, GroupClassID, EmployeeID, TimeSlotID, Capacity, Status) VALUES
(1, '2026-11-05', 2, 11, 13, 20, 'Scheduled'),
(2, '2026-11-21', 2, 11, 13, 20, 'Scheduled'),
(3, '2026-11-22', 3, 11,  4, 25, 'Scheduled');
SET IDENTITY_INSERT dbo.GROUP_SESSION OFF;

EXEC dbo.sp_RegisterGroupSession @MemberID = 2, @GroupSessionID = 1, @PurchasedPackageID = 5, @Now = '2026-11-01T10:00:00';
EXEC dbo.sp_CompleteGroupSession @GroupSessionID = 1, @Now = '2026-11-05T19:05:00';
EXEC dbo.sp_RegisterGroupSession @MemberID = 2, @GroupSessionID = 2, @PurchasedPackageID = 5, @Now = '2026-11-10T10:00:00';
EXEC dbo.sp_RegisterGroupSession @MemberID = 2, @GroupSessionID = 3, @PurchasedPackageID = 5, @Now = '2026-11-10T10:01:00';
EXEC dbo.sp_CancelGroupRegistration @MemberID = 2, @GroupSessionID = 3, @Now = '2026-11-12T08:00:00';

-- -------------------------------------------------------------------------
-- 9c. CHI SO CO THE (Receptionist ghi, BOD-01) va THU VIEN BAI TAP (EXE-01)
-- -------------------------------------------------------------------------
INSERT INTO dbo.BODY_MEASUREMENT (MemberID, MeasureDate, Weight, Height, WaistSize, BodyFatPercent, MuscleMass) VALUES
(1, '2026-01-10', 82.50, 175.00, 92.00, 24.50, 35.20),
(1, '2026-04-02', 78.00, 175.00, 87.50, 20.10, 36.40),
(4, '2026-09-20', 55.00, 162.00, NULL , NULL , NULL );

SET IDENTITY_INSERT dbo.EXERCISE ON;
INSERT INTO dbo.EXERCISE (ExerciseID, ExerciseName, Category, Level, Description) VALUES
(1, N'Barbell Back Squat', 'Gym'       , 'Intermediate', N'Bar on upper back, squat until thighs are parallel to the floor.'),
(2, N'Deadlift'          , 'Gym'       , 'Advanced'    , N'Lift the bar from the floor with a neutral spine.'),
(3, N'Bench Press'       , 'Gym'       , 'Intermediate', NULL),
(4, N'Downward Dog'      , 'Yoga'      , 'Beginner'    , N'Hips up, heels toward the floor, long spine.'),
(5, N'Jump Rope'         , 'Cardio'    , 'Beginner'    , N'Light jumps on the balls of the feet.'),
(6, N'Hamstring Stretch' , 'Stretching', 'Beginner'    , NULL);
SET IDENTITY_INSERT dbo.EXERCISE OFF;

-- -------------------------------------------------------------------------
-- 10. CHECK-IN (CI4 dang mo)
-- -------------------------------------------------------------------------
SET IDENTITY_INSERT dbo.CHECK_IN ON;
INSERT INTO dbo.CHECK_IN (CheckInID, MemberID, BranchID, CheckInTime, CheckOutTime) VALUES
(1, 1, 1, '2026-11-02T17:45:00', '2026-11-02T19:10:00'),
(2, 2, 1, '2026-11-03T06:05:00', '2026-11-03T07:30:00'),
(3, 4, 2, '2026-11-03T18:00:00', '2026-11-03T19:30:00'),
(4, 1, 2, '2026-11-04T18:20:00', NULL);
SET IDENTITY_INSERT dbo.CHECK_IN OFF;

-- -------------------------------------------------------------------------
-- 11. LICH LAM 14 NGAY TOI, tinh tu ngay chay seed (khong co ngay co dinh), de demo dat lich PT luon co ca:
--     James (PT, CN02) ca toi, Olivia (PT, CN01) ca sang, Emily (Le tan, CN01) ca sang.
--     Dat CUOI seed: cac dong tren chen WorkScheduleID co dinh; dong nao da co (cung NV, ngay, ca) thi bo qua.
-- -------------------------------------------------------------------------
DECLARE @dayOffset INT = 1, @upcomingDay DATE;
WHILE @dayOffset <= 14
BEGIN
    SET @upcomingDay = DATEADD(DAY, @dayOffset, CAST(GETDATE() AS DATE));
    INSERT INTO dbo.WORK_SCHEDULE (EmployeeID, ShiftID, WorkDate, Status)
    SELECT x.EmployeeID, x.ShiftID, @upcomingDay, 'Scheduled'
    FROM (VALUES (3, 3), (4, 1), (2, 1)) AS x(EmployeeID, ShiftID)
    WHERE NOT EXISTS (SELECT 1 FROM dbo.WORK_SCHEDULE w
                      WHERE w.EmployeeID = x.EmployeeID AND w.WorkDate = @upcomingDay
                        AND w.ShiftID = x.ShiftID AND w.Status = 'Scheduled');
    SET @dayOffset = @dayOffset + 1;
END;

COMMIT TRANSACTION;
GO

-- =========================================================================
-- KIEM TRA: ket qua mong doi ghi trong README.md muc 5
-- =========================================================================
SET NOCOUNT ON;

-- Diem 2026: HV1 138 Gold, HV2 40 Silver, HV3 21 Silver, HV4 122 Gold; Difference = 0
SELECT MemberID, LoyaltyPoints, PointsYear, TierName, PointsFromInvoices, Difference, TierNameByPoints
FROM dbo.vw_Member_Loyalty ORDER BY MemberID;

-- Hoa don: Subtotal / giam theo hang / TotalAmount / diem
--   HD1 8,190,000/0/8,190,000/81   HD2 2,150,000/0/2,150,000/21   HD3 5,500,000/0/5,500,000/55
--   HD4 4,050,000/0/4,050,000/40   HD5 300,000/15,000/285,000/2   HD6 12,290,000/0/12,290,000/122
--   HD7 150,000/0/150,000/0
SELECT InvoiceID, Subtotal, TierDiscountAmount, TotalAmount, ComputedTotal, PointsEarned
FROM dbo.vw_Invoice_Totals ORDER BY InvoiceID;

-- Phai rong
SELECT 'Inconsistent invoice' AS Problem, InvoiceID FROM dbo.vw_Invoice_Inconsistent
UNION ALL
SELECT 'Account without owner', AccountID FROM dbo.vw_Account_Owner WHERE OwnerType IN ('None','Both');

-- Goi ngay 2026-11-15: PP1-3 Expired, PP4-7 Valid; RemainingSessions PP1 = 0, PP3 = 0, PP7 = 7; PlanURL PP1, PP7
SELECT PurchasedPackageID, MemberID, PackageName, StartDate, EndDate, RemainingSessions, PlanURL, State
FROM dbo.fn_PurchasedPackage_State('2026-11-15') ORDER BY PurchasedPackageID;

-- Ton kho: (1,1)20 (1,3)7 (1,5)46 (1,6)0 (2,1)11 (2,5)29
SELECT BranchID, VariantID, QuantityOnHand, MinimumQuantity, NeedsRestock FROM dbo.vw_Inventory_Status ORDER BY BranchID, VariantID;

-- Hoa hong PT: James CN01 2026-01 1/200,000, 02 4/800,000, 03 4/800,000, 04 1/200,000; Andrew CN02 09 1/180,000, 10 1/180,000
SELECT TrainerID, BranchID, [Year], [Month], CompletedSessions, TotalCommission, AverageRating
FROM dbo.vw_PT_MonthlyCommission ORDER BY TrainerID, [Year], [Month];

-- Doanh thu theo ngay: CN01 8,190,000 / 5,500,000 / 4,050,000 / 285,000; CN02 2,150,000 / 12,290,000 / 150,000
SELECT BranchID, RevenueDate, TotalRevenue, InvoiceCount FROM dbo.vw_Revenue_ByDay ORDER BY BranchID, RevenueDate;

-- Lich lam 14 ngay toi (muc 11): moi NV 14 dong Scheduled (James ca toi CN02, Olivia va Emily ca sang CN01)
SELECT EmployeeID, COUNT(*) AS UpcomingShifts FROM dbo.WORK_SCHEDULE
WHERE WorkDate > CAST(GETDATE() AS DATE) AND WorkDate <= DATEADD(DAY, 14, CAST(GETDATE() AS DATE)) AND Status = 'Scheduled'
GROUP BY EmployeeID ORDER BY EmployeeID;

-- Quan ly: CN01 Michael Turner, CN02 Hannah Reed. Phan cong: James 3 (dong 2026-10-01) + 12 (CN02), Andrew 8 dong 2026-10-15
SELECT BranchID, BranchName, ManagerID, ManagerName FROM dbo.vw_Branch_Manager ORDER BY BranchID;
SELECT BranchAssignmentID, EmployeeID, BranchID, StartDate, EndDate FROM dbo.BRANCH_ASSIGNMENT WHERE EmployeeID IN (3, 8) ORDER BY BranchAssignmentID;

-- Lich hen cua Mia: 25/09 Completed (4 sao), 02/10 Completed, 20/10 Cancelled by System, 20/11 Booked voi James
SELECT AppointmentID, MemberID, TrainerID, WorkDate, StartTime, BranchID, Status, Rating, CancelledBy, CommissionAmount, Note
FROM dbo.vw_PTAppointment_Detail WHERE MemberID = 4 ORDER BY WorkDate;

-- Yeu cau dat PT: 1 dong Pending (Mia, 27/11, khung 12, CN02)
SELECT RequestID, MemberID, RequestedDate, TimeSlotID, BranchID, Status FROM dbo.vw_BookingRequest_Detail;

-- Buoi nhom: 1 Completed 1 dang ky, 2 Scheduled 1 dang ky, 3 Scheduled 0 (Betty da huy); chi nhanh 1
SELECT GroupSessionID, SessionDate, ClassName, InstructorName, BranchID, Capacity, RegisteredCount, Status
FROM dbo.vw_GroupSession_Detail ORDER BY GroupSessionID;

-- BMI: Adam 26.94 -> 25.47, Mia 20.96
SELECT MemberID, MeasureDate, Weight, Height, BMI FROM dbo.vw_BodyMeasurement ORDER BY MemberID, MeasureDate;
GO
