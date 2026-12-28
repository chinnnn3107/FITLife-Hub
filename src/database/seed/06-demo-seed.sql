-- =========================================================================
-- FITLife | seed/06-demo-seed.sql
-- Du lieu demo tieng Viet (SCRUM-122): dung chung cho demo, test thu cong va test tu dong.
-- Chay SAU schema/, triggers/, views/, procedures/ tren CSDL RONG (chay lai run-all.ps1 de reset).
--
-- NGAY THANG TINH THEO NGAY CHAY SEED: @D = hom nay, "D-200" = 200 ngay truoc, "D+3" = 3 ngay sau.
-- Nho vay goi tap, lich lam, lich hen PT va buoi nhom van con hieu luc vao ngay demo (chay lai seed truoc buoi demo).
-- Diem va hang trong phan kiem tra gia dinh D-200 va hom nay cung mot nam; khac nam thi sp_CreateInvoice tu chot nam (LOY-04).
--
-- Du lieu danh muc / nhan su chen truc tiep (giu ID bang IDENTITY_INSERT). Nghiep vu (hoa don, lich hen PT,
-- dieu chuyen, nghi viec, buoi Spa, buoi nhom, yeu cau dat PT) chay qua procedures/ voi @Now trong qua khu, nen seed
-- cung kiem tra trigger + procedure: ton kho, diem, hang, so buoi con lai, hoa hong deu do he thong tinh, khong nhap tay.
--
-- Ten hang Silver / Gold / Platinum giu nguyen: giao dien dung ten hang lam ma va tu dich (Bac / Vang / Bach kim).
-- Ten danh muc lop (Yoga, Zumba, Boxing) va kich co san pham (3lbs, 1L, 6mm) la ten rieng, giu nguyen.
-- Size / Flavour / Colour la VARCHAR: chi dung chu khong can dau rieng cua tieng Viet (CSDL test co the khong dung collation Vietnamese).
-- Tai khoan demo: README.md muc 7. Mat khau cua MOI tai khoan: abc123 (bcrypt, chi dung cho moi truong dev).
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

-- @D = hom nay (DATE), @T0 = 00:00 hom nay (DATETIME). Mot thoi diem = DATEADD(DAY, -n, @T0) + 'gio:phut'.
DECLARE @D DATE = CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE);
DECLARE @T0 DATETIME = CAST(@D AS DATETIME);
DECLARE @at DATETIME, @inv INT, @appt INT;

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
(1, N'Ca sáng' , '06:00', '12:00'),
(2, N'Ca chiều', '12:00', '17:00'),
(3, N'Ca tối'  , '17:00', '22:00');
SET IDENTITY_INSERT dbo.WORK_SHIFT OFF;

SET IDENTITY_INSERT dbo.BRANCH ON;
INSERT INTO dbo.BRANCH (BranchID, BranchName, PhoneNumber, Address, OpenTime, CloseTime, MaxCapacity) VALUES
(1, N'FITLife Thảo Điền', '028 3822 1001', N'12 Quốc Hương, Phường Thảo Điền, TP. Thủ Đức, TP. Hồ Chí Minh', '06:00', '22:00', 300),
(2, N'FITLife Phú Nhuận', '028 3896 2002', N'45 Phan Xích Long, Phường 2, Quận Phú Nhuận, TP. Hồ Chí Minh' , '06:00', '22:00', 250);
SET IDENTITY_INSERT dbo.BRANCH OFF;

-- Tien ich 5 (San Boxing) chua thuoc chi nhanh nao (BRA-04)
SET IDENTITY_INSERT dbo.AMENITY ON;
INSERT INTO dbo.AMENITY (AmenityID, AmenityName, Description) VALUES
(1, N'Phòng gym'      , N'Tạ tự do và máy tập cardio'),
(2, N'Phòng Yoga'     , N'Sàn gỗ, có sẵn thảm và gạch tập'),
(3, N'Phòng xông hơi' , N'Xông hơi khô sau buổi tập'),
(4, N'Hồ bơi'         , N'Hồ bơi trong nhà dài 25 m'),
(5, N'Sàn Boxing'     , NULL);
SET IDENTITY_INSERT dbo.AMENITY OFF;

INSERT INTO dbo.BRANCH_AMENITY (BranchID, AmenityID) VALUES
(1, 1), (1, 2), (1, 3),
(2, 1), (2, 3), (2, 4);

-- -------------------------------------------------------------------------
-- 2. GOI TAP, SAN PHAM, TON KHO BAN DAU (truoc cac hoa don)
-- -------------------------------------------------------------------------
SET IDENTITY_INSERT dbo.PACKAGE ON;
INSERT INTO dbo.PACKAGE (PackageID, PackageName, DurationDays, TotalSessions, PackageType, Price, IsOnSale, ImageUrl) VALUES
(1, N'Gym 3 tháng'          ,  90, NULL, 'Gym'       , 1800000, 1, '/uploads/packages/P01.jpg'),
(2, N'Gym 12 tháng'         , 365, NULL, 'Gym'       , 5500000, 1, '/uploads/packages/P02.jpg'),
(3, N'Lớp nhóm 6 tháng'     , 180, NULL, 'GroupClass', 3600000, 1, '/uploads/packages/P03.jpg'),
(4, N'PT 1 kèm 1 (10 buổi)' , 180,   10, 'PT'        , 4000000, 1, '/uploads/packages/P04.jpg'),
(5, N'Vé Spa 1 lần'         ,   1,    1, 'Spa'       ,  350000, 1, '/uploads/packages/P05.jpg'),
(6, N'Gym 6 tháng'          , 180, NULL, 'Gym'       , 3200000, 0, '/uploads/packages/P06.jpg');   -- ngung ban
SET IDENTITY_INSERT dbo.PACKAGE OFF;

SET IDENTITY_INSERT dbo.PRODUCT ON;
INSERT INTO dbo.PRODUCT (ProductID, ProductName, ProductType, Description) VALUES
(1, N'Whey Protein Dymatize ISO 100', 'WheyProtein', N'Whey isolate thủy phân, 25 g protein mỗi lần dùng'),
(2, N'Bình nước FITLife'            , 'WaterBottle', N'Nhựa Tritan, không chứa BPA'),
(3, N'Thảm Yoga FITLife'            , 'YogaMat'    , N'Thảm TPE hai mặt, chống trượt');
SET IDENTITY_INSERT dbo.PRODUCT OFF;

SET IDENTITY_INSERT dbo.PRODUCT_VARIANT ON;
INSERT INTO dbo.PRODUCT_VARIANT (VariantID, ProductID, Size, Flavour, Colour, Price, ImageUrl, IsOnSale) VALUES
(1, 1, '3lbs', 'Socola', NULL , 2790000, '/uploads/products/V01.jpg', 1),
(2, 1, '3lbs', 'Vani'  , NULL , 2790000, '/uploads/products/V02.jpg', 1),
(3, 1, '5lbs', 'Socola', NULL , 4190000, '/uploads/products/V03.jpg', 1),
(4, 1, '5lbs', 'Vani'  , NULL , 4190000, '/uploads/products/V04.jpg', 0),
(5, 2, '1L'  , NULL    , 'Xanh',  150000, '/uploads/products/V05.jpg', 1),
(6, 3, '6mm' , NULL    , 'Tím' ,  450000, '/uploads/products/V06.jpg', 1);
SET IDENTITY_INSERT dbo.PRODUCT_VARIANT OFF;

-- Ton ban dau = ton cuoi + so luong ban trong cac hoa don ben duoi (trigger tru khi ban)
INSERT INTO dbo.BRANCH_INVENTORY (BranchID, VariantID, QuantityOnHand, MinimumQuantity) VALUES
(1, 1, 20,  5),
(1, 3,  8,  3),    -- HD1 ban 1 -> 7
(1, 5, 51, 10),    -- HD5 ban 2, HD9 ban 1, HD11 ban 2 -> 46
(1, 6,  1,  3),    -- HD4 ban 1 -> 0 (can nhap hang)
(2, 1, 13,  5),    -- HD6 ban 1, HD10 ban 1 -> 11
(2, 5, 30, 10);    -- HD7 ban 1 -> 29

-- -------------------------------------------------------------------------
-- 3. TAI KHOAN, NHAN VIEN, PHAN CONG (ACC-07)
-- -------------------------------------------------------------------------
SET IDENTITY_INSERT dbo.ACCOUNT ON;
INSERT INTO dbo.ACCOUNT (AccountID, Email, PasswordHash, Role, CreatedAt, Status) VALUES
( 1, 'bao.tran@gmail.com'     , @hash, 'BranchManager', '2024-03-01T08:00:00', 'Active'),
( 2, 'lan.vo@gmail.com'       , @hash, 'Receptionist' , '2025-01-06T08:00:00', 'Active'),
( 3, 'huy.pham@gmail.com'     , @hash, 'PT'           , '2024-08-15T08:00:00', 'Active'),
( 4, 'ha.le@gmail.com'        , @hash, 'PT'           , '2025-02-10T08:00:00', 'Active'),
( 5, 'khoa.do@gmail.com'      , @hash, 'Receptionist' , '2025-05-01T08:00:00', 'Active'),
( 6, 'nam.nguyen@gmail.com'   , @hash, 'Admin'        , '2023-01-01T08:00:00', 'Active'),
( 7, 'linh.tran@gmail.com'    , @hash, 'Receptionist' , '2025-03-01T08:00:00', 'Active'),
( 8, 'tung.pham@gmail.com'    , @hash, 'PT'           , '2025-06-01T08:00:00', 'Active'),   -- khoa khi nghi viec (muc 6)
( 9, 'minhanh.nguyen@gmail.com', @hash, 'BranchManager', '2024-05-01T08:00:00', 'Active'),
(10, 'trang.le@gmail.com'     , @hash, 'Receptionist' , '2025-09-01T08:00:00', 'Active'),
(11, 'hung.hoang@gmail.com'   , @hash, 'Member'       , DATEADD(DAY, -200, @T0) + '10:10', 'Active'),
(12, 'huong.ngo@gmail.com'    , @hash, 'Member'       , DATEADD(DAY,  -60, @T0) + '09:15', 'Active'),
(13, 'giahuy.ly@gmail.com'    , @hash, 'Member'       , DATEADD(DAY, -150, @T0) + '18:35', 'Active'),
(14, 'vy.bui@gmail.com'       , @hash, 'Member'       , DATEADD(DAY,  -40, @T0) + '18:25', 'Active'),
(15, 'chi.huynh@gmail.com'    , @hash, 'Instructor'   , '2025-07-01T08:00:00', 'Active'),
(16, 'han.phan@gmail.com'     , @hash, 'Member'       , DATEADD(DAY,  -45, @T0) + '07:35', 'Active');
SET IDENTITY_INSERT dbo.ACCOUNT OFF;

SET IDENTITY_INSERT dbo.EMPLOYEE ON;
INSERT INTO dbo.EMPLOYEE (EmployeeID, FullName, PhoneNumber, Role, BaseSalary, SessionCommission, HireDate, Status, TerminationDate, AccountID) VALUES
( 1, N'Trần Quốc Bảo'   , '0908111001', 'BranchManager', 15000000,   NULL, '2024-03-01', 'Working', NULL,  1),
( 2, N'Võ Ngọc Lan'     , '0908111002', 'Receptionist' ,  8000000,   NULL, '2025-01-06', 'Working', NULL,  2),
( 3, N'Phạm Đức Huy'    , '0908111003', 'PT'           , 10000000, 200000, '2024-08-15', 'Working', NULL,  3),
( 4, N'Lê Thu Hà'       , '0908111004', 'PT'           ,  9000000, 150000, '2025-02-10', 'Working', NULL,  4),
( 5, N'Đỗ Minh Khoa'    , '0908111005', 'Receptionist' ,  7500000,   NULL, '2025-05-01', 'Working', NULL,  5),
( 6, N'Nguyễn Hoàng Nam', '0908111006', 'Admin'        , 30000000,   NULL, '2023-01-01', 'Working', NULL,  6),
( 7, N'Trần Bảo Linh'   , '0908111007', 'Receptionist' ,  8000000,   NULL, '2025-03-01', 'Working', NULL,  7),
( 8, N'Phạm Thanh Tùng' , '0908111008', 'PT'           ,  8500000, 180000, '2025-06-01', 'Working', NULL,  8),
( 9, N'Nguyễn Minh Anh' , '0908111009', 'BranchManager', 15000000,   NULL, '2024-05-01', 'Working', NULL,  9),
(10, N'Lê Thu Trang'    , '0908111010', 'Receptionist' ,  7000000,   NULL, '2025-09-01', 'Working', NULL, 10),
(11, N'Huỳnh Mai Chi'   , '0908111011', 'Instructor'   ,  8000000,   NULL, '2025-07-01', 'Working', NULL, 15);
SET IDENTITY_INSERT dbo.EMPLOYEE OFF;

-- Quan ly: NV1 Bao -> CN1, NV9 Minh Anh -> CN2 (BRA-03). Huy (3) dieu chuyen, Tung (8) nghi viec: muc 6.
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
-- 4. HOI VIEN: bat dau o Silver, 0 diem, nam diem = nam dang ky (LOY-05); diem va hang do sp_CreateInvoice cap nhat
--    HV1 Hung: goi PT het han, Gym 12 thang con han, hang Gold | HV2 Huong: lop nhom con han
--    HV3 Huy: moi goi da het han (check-in bi tu choi) | HV4 Vy: Gym + PT con han, lich PT sap toi
--    HV5 Han: goi PT con han nhung da dung het 10 buoi (UsedUp)
-- -------------------------------------------------------------------------
SET IDENTITY_INSERT dbo.MEMBER ON;
INSERT INTO dbo.MEMBER (MemberID, FullName, PhoneNumber, NationalID, Gender, DateOfBirth, RegisteredDate, LoyaltyPoints, PointsYear, TierID, AccountID) VALUES
(1, N'Hoàng Gia Hưng' , '0901234567', '079201001234', 'Male'  , '1998-04-12', DATEADD(DAY, -200, @D), 0, YEAR(DATEADD(DAY, -200, @D)), 1, 11),
(2, N'Ngô Thanh Hương', '0912345678', '079302005678', 'Female', '2000-09-23', DATEADD(DAY,  -60, @D), 0, YEAR(DATEADD(DAY,  -60, @D)), 1, 12),
(3, N'Lý Gia Huy'     , '0987654321', '079099003456', 'Male'  , '1995-12-01', DATEADD(DAY, -150, @D), 0, YEAR(DATEADD(DAY, -150, @D)), 1, 13),
(4, N'Bùi Khánh Vy'   , '0933456789', '079303007890', 'Female', '2003-06-30', DATEADD(DAY,  -40, @D), 0, YEAR(DATEADD(DAY,  -40, @D)), 1, 14),
(5, N'Phan Ngọc Hân'  , '0944567890', '079304009876', 'Female', '2001-02-14', DATEADD(DAY,  -45, @D), 0, YEAR(DATEADD(DAY,  -45, @D)), 1, 16);
SET IDENTITY_INSERT dbo.MEMBER OFF;

-- -------------------------------------------------------------------------
-- 5. HOA DON va LICH HEN PT. PurchasedPackageID duoc cap theo thu tu hoa don:
--    HD1 -> PP1 (PT, Hung) | HD2 -> PP2 (Gym 3 thang), PP3 (Spa) cua Huy | HD3 -> PP4 (Gym 12 thang, Hung)
--    HD4 -> PP5 (Lop nhom, Huong) | HD6 -> PP6 (Gym 12 thang), PP7 (PT) cua Vy | HD8 -> PP8 (PT, Han)
-- -------------------------------------------------------------------------
SET @at = DATEADD(DAY, -200, @T0) + '10:15';
EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = 1, @PaymentMethod = 'Card',
     @Packages = N'[{"packageId":4}]', @Products = N'[{"variantId":3,"quantity":1}]',
     @IssuedAt = @at, @InvoiceID = @inv OUTPUT;                                         -- HD1 (D-200)

-- Lich lam cua Huy (PT) tai CN1, ca toi, moi tuan 1 buoi tu D-195 den D-125; Hung dat khung 17:00 (= 12).
SET IDENTITY_INSERT dbo.WORK_SCHEDULE ON;
INSERT INTO dbo.WORK_SCHEDULE (WorkScheduleID, EmployeeID, ShiftID, WorkDate, Status) VALUES
( 1, 3, 3, DATEADD(DAY, -195, @D), 'Scheduled'), ( 2, 3, 3, DATEADD(DAY, -188, @D), 'Scheduled'),
( 3, 3, 3, DATEADD(DAY, -181, @D), 'Scheduled'), ( 4, 3, 3, DATEADD(DAY, -174, @D), 'Scheduled'),
( 5, 3, 3, DATEADD(DAY, -167, @D), 'Scheduled'), ( 6, 3, 3, DATEADD(DAY, -160, @D), 'Scheduled'),
( 7, 3, 3, DATEADD(DAY, -153, @D), 'Scheduled'), ( 8, 3, 3, DATEADD(DAY, -146, @D), 'Scheduled'),
( 9, 3, 3, DATEADD(DAY, -139, @D), 'Scheduled'), (10, 3, 3, DATEADD(DAY, -132, @D), 'Scheduled'),
(11, 3, 3, DATEADD(DAY, -125, @D), 'Scheduled');
SET IDENTITY_INSERT dbo.WORK_SCHEDULE OFF;

-- Dat truoc 1 ngay; buoi 2 hoi vien huy; cac buoi con lai PT xac nhan luc 18:05. Buoi 1 duoc danh gia 5.
-- Buoi 1 la buoi danh gia: Huy tai giao an len cung buoc xac nhan (PLN-02, PLN-03).
DECLARE @plan TABLE (WorkScheduleID INT PRIMARY KEY, Outcome VARCHAR(10) NOT NULL, Rating TINYINT NULL);
INSERT INTO @plan (WorkScheduleID, Outcome, Rating) VALUES
(1, 'Completed', 5), (2, 'Cancelled', NULL), (3, 'Completed', NULL), (4, 'Completed', NULL),
(5, 'Completed', NULL), (6, 'Completed', NULL), (7, 'Completed', NULL), (8, 'Completed', NULL),
(9, 'Completed', NULL), (10, 'Completed', NULL), (11, 'Completed', NULL);

DECLARE @ws INT = (SELECT MIN(WorkScheduleID) FROM @plan), @day DATETIME, @outcome VARCHAR(10), @rating TINYINT;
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
                 @Note = N'Buổi đánh giá: kiểm tra squat, hít đất và plank. Tập trung vào độ ổn định của cơ trung tâm.',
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

SET @at = DATEADD(DAY, -150, @T0) + '18:40';
EXEC dbo.sp_CreateInvoice @BranchID = 2, @EmployeeID = 7, @MemberID = 3, @PaymentMethod = 'VNPay',
     @Packages = N'[{"packageId":1},{"packageId":5}]',
     @IssuedAt = @at, @InvoiceID = @inv OUTPUT;                                         -- HD2 (D-150)

-- Huy dung ve Spa ngay mua (PKG-08): PP3 RemainingSessions 1 -> 0
SET @at = DATEADD(DAY, -150, @T0) + '19:30';
EXEC dbo.sp_ConfirmSpaVisit @MemberID = 3, @PurchasedPackageID = 3, @Now = @at;

SET @at = DATEADD(DAY, -120, @T0) + '19:05';
EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = 1, @PaymentMethod = 'VNPay',
     @Packages = N'[{"packageId":2}]',
     @IssuedAt = @at, @InvoiceID = @inv OUTPUT;                                         -- HD3 (D-120): Hung 136 diem -> Gold

SET @at = DATEADD(DAY, -60, @T0) + '09:20';
EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = 2, @PaymentMethod = 'Cash',
     @Packages = N'[{"packageId":3}]', @Products = N'[{"variantId":6,"quantity":1}]',
     @IssuedAt = @at, @InvoiceID = @inv OUTPUT;                                         -- HD4 (D-60)

SET @at = DATEADD(DAY, -45, @T0) + '17:50';
EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = 1, @PaymentMethod = 'Cash',
     @Products = N'[{"variantId":5,"quantity":2}]',
     @IssuedAt = @at, @InvoiceID = @inv OUTPUT;                                         -- HD5 (D-45): Gold 5% = 15.000

SET @at = DATEADD(DAY, -40, @T0) + '18:30';
EXEC dbo.sp_CreateInvoice @BranchID = 2, @EmployeeID = 7, @MemberID = 4, @PaymentMethod = 'Card',
     @Packages = N'[{"packageId":2},{"packageId":4}]', @Products = N'[{"variantId":1,"quantity":1}]',
     @IssuedAt = @at, @InvoiceID = @inv OUTPUT;                                         -- HD6 (D-40): Vy 122 diem -> Gold

-- -------------------------------------------------------------------------
-- 6. LICH PT CUA VY (Tung, CN2), DIEU CHUYEN HUY, TUNG NGHI VIEC
-- -------------------------------------------------------------------------
SET IDENTITY_INSERT dbo.WORK_SCHEDULE ON;
INSERT INTO dbo.WORK_SCHEDULE (WorkScheduleID, EmployeeID, ShiftID, WorkDate, Status) VALUES
(12, 8, 3, DATEADD(DAY, -35, @D), 'Scheduled'),
(13, 8, 3, DATEADD(DAY, -28, @D), 'Scheduled'),
(14, 8, 3, DATEADD(DAY, -14, @D), 'Scheduled');
SET IDENTITY_INSERT dbo.WORK_SCHEDULE OFF;

SET @at = DATEADD(DAY, -39, @T0) + '09:00';
EXEC dbo.sp_BookPTAppointment @MemberID = 4, @PurchasedPackageID = 7, @WorkScheduleID = 12, @TimeSlotID = 12,
     @Now = @at, @AppointmentID = @appt OUTPUT;
SET @at = DATEADD(DAY, -35, @T0) + '18:10';
EXEC dbo.sp_CompletePTAppointment @AppointmentID = @appt, @TrainerID = 8, @Now = @at,
     @Note = N'Đã đánh giá xong. Mới tập, cần chú ý đầu gối khi tập lunge.', @PlanURL = 'plans/pp7/v1.pdf';
EXEC dbo.sp_RatePTAppointment @AppointmentID = @appt, @MemberID = 4, @Rating = 4;

-- Huy chuyen tu CN1 sang CN2 tu D-30 (ASG-04): phan cong 3 dong lai, phan cong 12 mo
SET @at = DATEADD(DAY, -33, @T0) + '10:00';
DECLARE @transferDate DATE = DATEADD(DAY, -30, @D);
EXEC dbo.sp_TransferEmployee @EmployeeID = 3, @NewBranchID = 2, @TransferDate = @transferDate, @Now = @at;

SET @at = DATEADD(DAY, -34, @T0) + '09:00';
EXEC dbo.sp_BookPTAppointment @MemberID = 4, @PurchasedPackageID = 7, @WorkScheduleID = 13, @TimeSlotID = 12,
     @Now = @at, @AppointmentID = @appt OUTPUT;
SET @at = DATEADD(DAY, -28, @T0) + '18:10';
EXEC dbo.sp_CompletePTAppointment @AppointmentID = @appt, @TrainerID = 8, @Now = @at,
     @Note = N'Buổi 1 của giáo án: thân trên.';

SET @at = DATEADD(DAY, -27, @T0) + '09:00';
EXEC dbo.sp_BookPTAppointment @MemberID = 4, @PurchasedPackageID = 7, @WorkScheduleID = 14, @TimeSlotID = 12,
     @Now = @at, @AppointmentID = @appt OUTPUT;

SET @at = DATEADD(DAY, -24, @T0) + '08:10';
EXEC dbo.sp_CreateInvoice @BranchID = 2, @EmployeeID = 7, @MemberID = NULL, @PaymentMethod = 'Cash',
     @Products = N'[{"variantId":5,"quantity":1}]',
     @IssuedAt = @at, @InvoiceID = @inv OUTPUT;                                         -- HD7 (D-24): khach vang lai

-- Tung nghi tu D-17 (EMP-04): lich D-14 va lich hen D-14 bi huy (System, tra buoi), phan cong 8 dong,
-- tai khoan 8 bi khoa. Goi PT khong gan PT nen Vy dat tiep voi PT khac (PKG-07).
SET @at = DATEADD(DAY, -17, @T0) + '18:00';
DECLARE @leaveDate DATE = DATEADD(DAY, -17, @D);
EXEC dbo.sp_EmployeeLeave @EmployeeID = 8, @TerminationDate = @leaveDate, @Now = @at;

-- -------------------------------------------------------------------------
-- 7. HAN: goi PT 10 buoi voi Ha (PT, CN1, ca sang, khung 08:00 = 3), hoc het 10 buoi -> goi con han nhung UsedUp
--    Lich: 3 buoi / tuan tu D-40 den D-19 (PT-02: toi da 3 buoi / tuan, 1 buoi / ngay)
-- -------------------------------------------------------------------------
SET @at = DATEADD(DAY, -45, @T0) + '07:40';
EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = 5, @PaymentMethod = 'Card',
     @Packages = N'[{"packageId":4}]',
     @IssuedAt = @at, @InvoiceID = @inv OUTPUT;                                         -- HD8 (D-45) -> PP8

SET IDENTITY_INSERT dbo.WORK_SCHEDULE ON;
INSERT INTO dbo.WORK_SCHEDULE (WorkScheduleID, EmployeeID, ShiftID, WorkDate, Status) VALUES
(21, 4, 1, DATEADD(DAY, -40, @D), 'Scheduled'), (22, 4, 1, DATEADD(DAY, -38, @D), 'Scheduled'),
(23, 4, 1, DATEADD(DAY, -36, @D), 'Scheduled'), (24, 4, 1, DATEADD(DAY, -33, @D), 'Scheduled'),
(25, 4, 1, DATEADD(DAY, -31, @D), 'Scheduled'), (26, 4, 1, DATEADD(DAY, -29, @D), 'Scheduled'),
(27, 4, 1, DATEADD(DAY, -26, @D), 'Scheduled'), (28, 4, 1, DATEADD(DAY, -24, @D), 'Scheduled'),
(29, 4, 1, DATEADD(DAY, -22, @D), 'Scheduled'), (30, 4, 1, DATEADD(DAY, -19, @D), 'Scheduled');
SET IDENTITY_INSERT dbo.WORK_SCHEDULE OFF;

-- Dat luc 20:00 ngay hom truoc, Ha xac nhan luc 09:05; buoi 21 la buoi danh gia (co giao an). Danh gia buoi 21, 25, 30.
DECLARE @planHan TABLE (WorkScheduleID INT PRIMARY KEY, Rating TINYINT NULL);
INSERT INTO @planHan (WorkScheduleID, Rating) VALUES
(21, 5), (22, NULL), (23, NULL), (24, NULL), (25, 4), (26, NULL), (27, NULL), (28, NULL), (29, NULL), (30, 5);

SET @ws = (SELECT MIN(WorkScheduleID) FROM @planHan);
WHILE @ws IS NOT NULL
BEGIN
    SELECT @day = CAST(w.WorkDate AS DATETIME), @rating = p.Rating
    FROM @planHan p JOIN dbo.WORK_SCHEDULE w ON w.WorkScheduleID = p.WorkScheduleID
    WHERE p.WorkScheduleID = @ws;

    SET @at = DATEADD(HOUR, -4, @day);                                -- 20:00 ngay hom truoc
    EXEC dbo.sp_BookPTAppointment @MemberID = 5, @PurchasedPackageID = 8, @WorkScheduleID = @ws,
         @TimeSlotID = 3, @Now = @at, @AppointmentID = @appt OUTPUT;

    SET @at = DATEADD(MINUTE, 9 * 60 + 5, @day);                      -- 09:05 cung ngay
    IF @ws = 21
        EXEC dbo.sp_CompletePTAppointment @AppointmentID = @appt, @TrainerID = 4, @Now = @at,
             @Note = N'Buổi đánh giá: mục tiêu giảm mỡ, tăng sức bền. Giáo án 3 buổi mỗi tuần.',
             @PlanURL = 'plans/pp8/v1.pdf';
    ELSE
        EXEC dbo.sp_CompletePTAppointment @AppointmentID = @appt, @TrainerID = 4, @Now = @at;
    IF @rating IS NOT NULL
        EXEC dbo.sp_RatePTAppointment @AppointmentID = @appt, @MemberID = 5, @Rating = @rating;

    SET @ws = (SELECT MIN(WorkScheduleID) FROM @planHan WHERE WorkScheduleID > @ws);
END

-- -------------------------------------------------------------------------
-- 8. LICH LAM GAN DAY, lich hen sap toi cua Vy voi Huy (CN2) va yeu cau dat PT
-- -------------------------------------------------------------------------
SET IDENTITY_INSERT dbo.WORK_SCHEDULE ON;
INSERT INTO dbo.WORK_SCHEDULE (WorkScheduleID, EmployeeID, ShiftID, WorkDate, Status) VALUES
(15,  2, 1, DATEADD(DAY, -7, @D), 'Scheduled'),   -- Lan, CN1, sang
(16,  5, 3, DATEADD(DAY, -7, @D), 'Scheduled'),   -- Khoa, CN1, toi
(17,  7, 3, DATEADD(DAY, -6, @D), 'Scheduled'),   -- Linh, CN2, toi
(18, 10, 2, DATEADD(DAY, -6, @D), 'Scheduled'),   -- Trang, CN2, chieu (huy ben duoi)
(19,  3, 3, DATEADD(DAY,  3, @D), 'Scheduled'),   -- Huy, CN2, toi
(20,  4, 1, DATEADD(DAY,  5, @D), 'Scheduled');   -- Ha, CN1, sang
SET IDENTITY_INSERT dbo.WORK_SCHEDULE OFF;

UPDATE dbo.WORK_SCHEDULE SET Status = 'Cancelled' WHERE WorkScheduleID = 18;

SET @at = DATEADD(DAY, -1, @T0) + '09:00';
EXEC dbo.sp_BookPTAppointment @MemberID = 4, @PurchasedPackageID = 7, @WorkScheduleID = 19, @TimeSlotID = 12,
     @Now = @at, @AppointmentID = @appt OUTPUT;

-- D+16 17:00 chua co PT nao co lich o CN2 (lich muc 11 chi toi D+14) -> Vy tao yeu cau dat PT (REQ-01)
DECLARE @req INT, @requestDate DATE = DATEADD(DAY, 16, @D);
SET @at = DATEADD(DAY, -1, @T0) + '09:05';
EXEC dbo.sp_CreateBookingRequest @MemberID = 4, @PurchasedPackageID = 7, @RequestedDate = @requestDate, @TimeSlotID = 12,
     @BranchID = 2, @Now = @at, @RequestID = @req OUTPUT;

-- -------------------------------------------------------------------------
-- 9. LOP NHOM: danh muc, lop, buoi cua Instructor Chi (CN1); Huong dang ky bang PP5
--    Buoi 1 da xong (D-5), buoi 2-5 sap toi; Huong dang ky buoi 2, dang ky roi huy buoi 3
-- -------------------------------------------------------------------------
SET IDENTITY_INSERT dbo.GROUP_CLASS_CATEGORY ON;
INSERT INTO dbo.GROUP_CLASS_CATEGORY (GroupClassCategoryID, CategoryName) VALUES
(1, N'Yoga'), (2, N'Zumba'), (3, N'Boxing');
SET IDENTITY_INSERT dbo.GROUP_CLASS_CATEGORY OFF;

SET IDENTITY_INSERT dbo.GROUP_CLASS ON;
INSERT INTO dbo.GROUP_CLASS (GroupClassID, ClassName, GroupClassCategoryID) VALUES
(1, N'Hatha Yoga buổi sáng'  , 1),
(2, N'Vinyasa Flow buổi tối' , 1),
(3, N'Zumba sôi động'        , 2);
SET IDENTITY_INSERT dbo.GROUP_CLASS OFF;

SET IDENTITY_INSERT dbo.GROUP_SESSION ON;
INSERT INTO dbo.GROUP_SESSION (GroupSessionID, SessionDate, GroupClassID, EmployeeID, TimeSlotID, Capacity, Status) VALUES
(1, DATEADD(DAY, -5, @D), 2, 11, 13, 20, 'Scheduled'),    -- 18:00
(2, DATEADD(DAY,  2, @D), 2, 11, 13, 20, 'Scheduled'),    -- 18:00
(3, DATEADD(DAY,  4, @D), 3, 11,  4, 25, 'Scheduled'),    -- 09:00
(4, DATEADD(DAY,  7, @D), 1, 11,  2, 15, 'Scheduled'),    -- 07:00
(5, DATEADD(DAY,  9, @D), 3, 11, 13, 25, 'Scheduled');    -- 18:00
SET IDENTITY_INSERT dbo.GROUP_SESSION OFF;

SET @at = DATEADD(DAY, -8, @T0) + '10:00';
EXEC dbo.sp_RegisterGroupSession @MemberID = 2, @GroupSessionID = 1, @PurchasedPackageID = 5, @Now = @at;
SET @at = DATEADD(DAY, -5, @T0) + '19:05';
EXEC dbo.sp_CompleteGroupSession @GroupSessionID = 1, @Now = @at;
SET @at = DATEADD(DAY, -1, @T0) + '10:00';
EXEC dbo.sp_RegisterGroupSession @MemberID = 2, @GroupSessionID = 2, @PurchasedPackageID = 5, @Now = @at;
SET @at = DATEADD(DAY, -1, @T0) + '10:01';
EXEC dbo.sp_RegisterGroupSession @MemberID = 2, @GroupSessionID = 3, @PurchasedPackageID = 5, @Now = @at;
SET @at = DATEADD(DAY, -1, @T0) + '12:00';
EXEC dbo.sp_CancelGroupRegistration @MemberID = 2, @GroupSessionID = 3, @Now = @at;

-- -------------------------------------------------------------------------
-- 10. CHI SO CO THE (Receptionist ghi, BOD-01) va THU VIEN BAI TAP (EXE-01)
-- -------------------------------------------------------------------------
INSERT INTO dbo.BODY_MEASUREMENT (MemberID, MeasureDate, Weight, Height, WaistSize, BodyFatPercent, MuscleMass) VALUES
(1, DATEADD(DAY, -200, @D), 82.50, 175.00, 92.00, 24.50, 35.20),
(1, DATEADD(DAY, -125, @D), 78.00, 175.00, 87.50, 20.10, 36.40),
(4, DATEADD(DAY,  -40, @D), 55.00, 162.00, NULL , NULL , NULL );

SET IDENTITY_INSERT dbo.EXERCISE ON;
INSERT INTO dbo.EXERCISE (ExerciseID, ExerciseName, Category, Level, Description) VALUES
(1, N'Squat với tạ đòn'   , 'Gym'       , 'Intermediate', N'Đặt tạ trên lưng trên, hạ người đến khi đùi song song với sàn.'),
(2, N'Deadlift'           , 'Gym'       , 'Advanced'    , N'Kéo tạ từ sàn lên, giữ lưng thẳng suốt động tác.'),
(3, N'Đẩy ngực với tạ đòn', 'Gym'       , 'Intermediate', NULL),
(4, N'Tư thế chó úp mặt'  , 'Yoga'      , 'Beginner'    , N'Nâng hông lên cao, gót chân hướng xuống sàn, duỗi dài cột sống.'),
(5, N'Nhảy dây'           , 'Cardio'    , 'Beginner'    , N'Bật nhẹ bằng mũi chân, giữ nhịp đều.'),
(6, N'Giãn cơ đùi sau'    , 'Stretching', 'Beginner'    , NULL);
SET IDENTITY_INSERT dbo.EXERCISE OFF;

-- -------------------------------------------------------------------------
-- 11. CHECK-IN 4 tuan gan day (da check-out), sau do luot dang mo hom nay.
--     Luot da dong chen truoc, nen CheckInID 4 da co CheckOutTime.
-- -------------------------------------------------------------------------
INSERT INTO dbo.CHECK_IN (MemberID, BranchID, CheckInTime, CheckOutTime) VALUES
(3, 2, DATEADD(DAY, -140, @T0) + '19:00', DATEADD(DAY, -140, @T0) + '20:30'),   -- Huy, khi Gym 3 thang con han
(3, 2, DATEADD(DAY, -120, @T0) + '19:05', DATEADD(DAY, -120, @T0) + '20:20'),
(3, 2, DATEADD(DAY, -100, @T0) + '18:55', DATEADD(DAY, -100, @T0) + '20:10'),
(3, 2, DATEADD(DAY,  -80, @T0) + '19:10', DATEADD(DAY,  -80, @T0) + '20:40'),
(5, 1, DATEADD(DAY,  -40, @T0) + '07:45', DATEADD(DAY,  -40, @T0) + '09:10'),   -- Han, ngay tap PT
(5, 1, DATEADD(DAY,  -33, @T0) + '07:50', DATEADD(DAY,  -33, @T0) + '09:15'),
(5, 1, DATEADD(DAY,  -26, @T0) + '07:40', DATEADD(DAY,  -26, @T0) + '09:05'),
(5, 1, DATEADD(DAY,  -19, @T0) + '07:45', DATEADD(DAY,  -19, @T0) + '09:20'),
(1, 1, DATEADD(DAY,  -27, @T0) + '17:45', DATEADD(DAY,  -27, @T0) + '19:10'),   -- Hung
(1, 1, DATEADD(DAY,  -20, @T0) + '17:40', DATEADD(DAY,  -20, @T0) + '19:00'),
(1, 1, DATEADD(DAY,  -13, @T0) + '17:50', DATEADD(DAY,  -13, @T0) + '19:15'),
(1, 2, DATEADD(DAY,   -9, @T0) + '18:20', DATEADD(DAY,   -9, @T0) + '19:40'),
(1, 1, DATEADD(DAY,   -6, @T0) + '17:45', DATEADD(DAY,   -6, @T0) + '19:05'),
(1, 1, DATEADD(DAY,   -2, @T0) + '17:55', DATEADD(DAY,   -2, @T0) + '19:20'),
(2, 1, DATEADD(DAY,  -26, @T0) + '06:05', DATEADD(DAY,  -26, @T0) + '07:30'),   -- Huong
(2, 1, DATEADD(DAY,  -19, @T0) + '06:10', DATEADD(DAY,  -19, @T0) + '07:25'),
(2, 1, DATEADD(DAY,  -12, @T0) + '06:00', DATEADD(DAY,  -12, @T0) + '07:35'),
(2, 1, DATEADD(DAY,   -5, @T0) + '17:40', DATEADD(DAY,   -5, @T0) + '19:15'),
(4, 2, DATEADD(DAY,  -25, @T0) + '18:00', DATEADD(DAY,  -25, @T0) + '19:30'),   -- Vy
(4, 2, DATEADD(DAY,  -18, @T0) + '18:05', DATEADD(DAY,  -18, @T0) + '19:25'),
(4, 2, DATEADD(DAY,  -11, @T0) + '17:55', DATEADD(DAY,  -11, @T0) + '19:30'),
(4, 2, DATEADD(DAY,   -3, @T0) + '18:10', DATEADD(DAY,   -3, @T0) + '19:40');

-- Luot dang mo hom nay (chi nhanh co nguoi dang tap): chi khi seed chay trong gio mo cua
IF CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS TIME) >= '06:30' AND CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS TIME) < '21:30'
    INSERT INTO dbo.CHECK_IN (MemberID, BranchID, CheckInTime, CheckOutTime) VALUES
    (1, 1, DATEADD(MINUTE, -25, DATEADD(HOUR, 7, GETUTCDATE())), NULL),
    (4, 2, DATEADD(MINUTE, -15, DATEADD(HOUR, 7, GETUTCDATE())), NULL);

-- -------------------------------------------------------------------------
-- 12. HOA DON KHACH VANG LAI GAN DAY (doanh thu hom nay va tuan nay khong trong)
-- -------------------------------------------------------------------------
SET @at = DATEADD(DAY, -3, @T0) + '10:20';
EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 5, @MemberID = NULL, @PaymentMethod = 'Cash',
     @Products = N'[{"variantId":5,"quantity":1}]',
     @IssuedAt = @at, @InvoiceID = @inv OUTPUT;                                         -- HD9 (D-3)

SET @at = DATEADD(DAY, -1, @T0) + '16:45';
EXEC dbo.sp_CreateInvoice @BranchID = 2, @EmployeeID = 10, @MemberID = NULL, @PaymentMethod = 'Card',
     @Products = N'[{"variantId":1,"quantity":1}]',
     @IssuedAt = @at, @InvoiceID = @inv OUTPUT;                                         -- HD10 (D-1)

SET @at = DATEADD(MINUTE, -10, DATEADD(HOUR, 7, GETUTCDATE()));
EXEC dbo.sp_CreateInvoice @BranchID = 1, @EmployeeID = 2, @MemberID = NULL, @PaymentMethod = 'Cash',
     @Products = N'[{"variantId":5,"quantity":2}]',
     @IssuedAt = @at, @InvoiceID = @inv OUTPUT;                                         -- HD11 (hom nay)

-- -------------------------------------------------------------------------
-- 13. LICH LAM tu D-7 den D+14: Huy (PT, CN2) ca toi, Ha (PT, CN1) ca sang, Lan (Le tan, CN1) ca sang,
--     Linh (Le tan, CN2) ca toi. Dat CUOI seed: cac dong tren chen WorkScheduleID co dinh;
--     dong nao da co (cung NV, ngay, ca) thi bo qua.
-- -------------------------------------------------------------------------
DECLARE @dayOffset INT = -7, @scheduleDay DATE;
WHILE @dayOffset <= 14
BEGIN
    SET @scheduleDay = DATEADD(DAY, @dayOffset, @D);
    INSERT INTO dbo.WORK_SCHEDULE (EmployeeID, ShiftID, WorkDate, Status)
    SELECT x.EmployeeID, x.ShiftID, @scheduleDay, 'Scheduled'
    FROM (VALUES (3, 3), (4, 1), (2, 1), (7, 3)) AS x(EmployeeID, ShiftID)
    WHERE NOT EXISTS (SELECT 1 FROM dbo.WORK_SCHEDULE w
                      WHERE w.EmployeeID = x.EmployeeID AND w.WorkDate = @scheduleDay
                        AND w.ShiftID = x.ShiftID AND w.Status = 'Scheduled');
    SET @dayOffset = @dayOffset + 1;
END;

COMMIT TRANSACTION;
GO

-- =========================================================================
-- KIEM TRA: ket qua mong doi ghi trong README.md muc 5 (ngay ghi theo D = ngay chay seed)
-- =========================================================================
SET NOCOUNT ON;

-- Diem: HV1 138 Gold, HV2 40 Silver, HV3 21 Silver, HV4 122 Gold, HV5 40 Silver; Difference = 0
SELECT MemberID, LoyaltyPoints, PointsYear, TierName, PointsFromInvoices, Difference, TierNameByPoints
FROM dbo.vw_Member_Loyalty ORDER BY MemberID;

-- Hoa don (TotalAmount): HD1 8.190.000  HD2 2.150.000  HD3 5.500.000  HD4 4.050.000  HD5 285.000 (Gold -15.000)
--   HD6 12.290.000  HD7 150.000  HD8 4.000.000  HD9 150.000  HD10 2.790.000  HD11 300.000
SELECT InvoiceID, IssuedAt, Subtotal, TierDiscountAmount, TotalAmount, ComputedTotal, PointsEarned
FROM dbo.vw_Invoice_Totals ORDER BY InvoiceID;

-- Phai rong
SELECT 'Inconsistent invoice' AS Problem, InvoiceID FROM dbo.vw_Invoice_Inconsistent
UNION ALL
SELECT 'Account without owner', AccountID FROM dbo.vw_Account_Owner WHERE OwnerType IN ('None','Both');

-- Goi hom nay: PP1-3 Expired, PP4-7 Valid, PP8 UsedUp; RemainingSessions PP1 = 0, PP3 = 0, PP7 = 7, PP8 = 0;
-- PlanURL PP1, PP7, PP8
SELECT PurchasedPackageID, MemberID, PackageName, StartDate, EndDate, RemainingSessions, PlanURL, State
FROM dbo.vw_PurchasedPackage_Today ORDER BY PurchasedPackageID;

-- Ton kho: (1,1)20 (1,3)7 (1,5)46 (1,6)0 (2,1)11 (2,5)29
SELECT BranchID, VariantID, QuantityOnHand, MinimumQuantity, NeedsRestock FROM dbo.vw_Inventory_Status ORDER BY BranchID, VariantID;

-- Hoa hong PT (cong moi thang): Huy CN1 10 buoi = 2.000.000; Ha CN1 10 buoi = 1.500.000; Tung CN2 2 buoi = 360.000
SELECT TrainerID, BranchID, SUM(CompletedSessions) AS CompletedSessions, SUM(TotalCommission) AS TotalCommission
FROM dbo.vw_PT_MonthlyCommission GROUP BY TrainerID, BranchID ORDER BY TrainerID;

-- Doanh thu hom nay: CN1 300.000 (HD11)
SELECT BranchID, RevenueDate, TotalRevenue, InvoiceCount FROM dbo.vw_Revenue_ByDay
WHERE RevenueDate = CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE) ORDER BY BranchID;

-- Lich lam D-7..D+14 (muc 13): Lan, Huy, Ha, Linh moi nguoi 22 dong Scheduled
SELECT EmployeeID, COUNT(*) AS Shifts FROM dbo.WORK_SCHEDULE
WHERE EmployeeID IN (2, 3, 4, 7) AND Status = 'Scheduled'
  AND WorkDate >= DATEADD(DAY, -7, CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE)) AND WorkDate <= DATEADD(DAY, 14, CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE))
GROUP BY EmployeeID ORDER BY EmployeeID;

-- Quan ly: CN1 Tran Quoc Bao, CN2 Nguyen Minh Anh. Phan cong: Huy 3 (dong D-30) + 12 (CN2), Tung 8 dong D-17
SELECT BranchID, BranchName, ManagerID, ManagerName FROM dbo.vw_Branch_Manager ORDER BY BranchID;
SELECT BranchAssignmentID, EmployeeID, BranchID, StartDate, EndDate FROM dbo.BRANCH_ASSIGNMENT WHERE EmployeeID IN (3, 8) ORDER BY BranchAssignmentID;

-- Lich hen cua Vy: D-35 Completed (4 sao), D-28 Completed, D-14 Cancelled by System, D+3 Booked voi Huy
SELECT AppointmentID, MemberID, TrainerID, WorkDate, StartTime, BranchID, Status, Rating, CancelledBy, CommissionAmount, Note
FROM dbo.vw_PTAppointment_Detail WHERE MemberID = 4 ORDER BY WorkDate;

-- Yeu cau dat PT: 1 dong Pending (Vy, D+16, khung 12, CN2)
SELECT RequestID, MemberID, RequestedDate, TimeSlotID, BranchID, Status FROM dbo.vw_BookingRequest_Detail;

-- Buoi nhom: 1 Completed 1 dang ky, 2 Scheduled 1 dang ky, 3 Scheduled 0 (Huong da huy), 4 va 5 Scheduled 0; chi nhanh 1
SELECT GroupSessionID, SessionDate, ClassName, InstructorName, BranchID, Capacity, RegisteredCount, Status
FROM dbo.vw_GroupSession_Detail ORDER BY GroupSessionID;

-- BMI: Hung 26.94 -> 25.47, Vy 20.96
SELECT MemberID, MeasureDate, Weight, Height, BMI FROM dbo.vw_BodyMeasurement ORDER BY MemberID, MeasureDate;
GO
