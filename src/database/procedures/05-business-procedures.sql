-- =========================================================================
-- FITLife | procedures/05-business-procedures.sql
-- Giao dich nghiep vu chay trong MOT transaction (Table 26 "Trigger / transaction", INV-10, ASG-04, EMP-04...).
-- Chay SAU views/04. Chay lai nhieu lan duoc (CREATE OR ALTER).
--
-- Moi procedure: SET XACT_ABORT ON + TRY/CATCH; loi -> ROLLBACK va THROW lai (ma goc giu nguyen).
-- Goi duoc ben trong transaction cua service (vd ACC-04: sp_CreateMember roi sp_CreateInvoice).
-- Tham so @Now chi de seed / test du lieu qua khu; API de NULL (= gio Viet Nam hien tai).
--
-- Ma loi 50100-50199 (backend doi thanh 409 BUSINESS_RULE_VIOLATION):
--  50100 hoa don khong co dong nao        50101 goi tren hoa don khach vang lai   50102 goi / bien the khong ban
--  50103 TotalAmount am                   50104 hoi vien khong ton tai             50105 JSON khong hop le
--  50110 goi khong thuoc hoi vien         50111 khung gio da bat dau               50112 lich hen khong o trang thai Booked
--  50113 sau gio bat dau chi Receptionist / System duoc huy                         50114 khong phai PT cua lich hen
--  50115 khung gio chua ket thuc          50116 khong duoc danh gia                50117 NoShow chi sau gio bat dau
--  50118 chi PT da day 1 buoi Completed cua goi PT moi doi giao an
--  50120 dieu chuyen khong hop le         50122 nghi viec khong hop le
--  50130 buoi nhom da bat dau             50131 goi khong thuoc hoi vien / khong co dang ky
--  50132 buoi nhom chua ket thuc / khong Scheduled
--  50140 con PT trong (dat lich truc tiep) 50141 yeu cau khong o trang thai Pending
--  50150-50154 khong xac nhan duoc buoi Spa (khong tim thay, sai loai, tai khoan khoa, het han, het buoi)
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
-- 1. LOYALTY: dau nam (LOY-06, F2). Goi khong tham so @MemberID = job dau nam cho moi hoi vien.
--    Hang moi lay tu diem cua nam TRUOC (@Year - 1): giu, len hoac xuong; diem ve 0; PointsYear = @Year.
-- =========================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ApplyLoyaltyYearStart
    @Year     INT,
    @MemberID INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        BEGIN TRANSACTION;

        UPDATE m
           SET TierID        = nt.TierID,
               LoyaltyPoints = 0,
               PointsYear    = @Year
        FROM dbo.MEMBER m WITH (UPDLOCK)
        CROSS APPLY (
            SELECT TOP (1) t.TierID FROM dbo.MEMBER_TIER t
            WHERE t.MinYearlyPoints <= CASE WHEN m.PointsYear = @Year - 1 THEN m.LoyaltyPoints ELSE 0 END
            ORDER BY t.MinYearlyPoints DESC
        ) nt
        WHERE m.PointsYear < @Year
          AND (@MemberID IS NULL OR m.MemberID = @MemberID);

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- =========================================================================
-- 2. TAO HOI VIEN + TAI KHOAN (ACC-02, ACC-04, LOY-05: bat dau o hang thap nhat, 0 diem)
-- =========================================================================
CREATE OR ALTER PROCEDURE dbo.sp_CreateMember
    @Email          VARCHAR(100),
    @PasswordHash   VARCHAR(255),
    @FullName       NVARCHAR(100),
    @PhoneNumber    VARCHAR(15),
    @NationalID     VARCHAR(20),
    @Gender         VARCHAR(10),
    @DateOfBirth    DATE,
    @RegisteredDate DATE = NULL,
    @MemberID       INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @RegisteredDate = ISNULL(@RegisteredDate, CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE));
        BEGIN TRANSACTION;

        INSERT INTO dbo.ACCOUNT (Email, PasswordHash, Role, CreatedAt, Status)
        VALUES (@Email, @PasswordHash, 'Member', DATEADD(HOUR, 7, GETUTCDATE()), 'Active');
        DECLARE @AccountID INT = SCOPE_IDENTITY();

        INSERT INTO dbo.MEMBER (FullName, PhoneNumber, NationalID, Gender, DateOfBirth, RegisteredDate,
                                LoyaltyPoints, PointsYear, TierID, AccountID)
        SELECT @FullName, @PhoneNumber, @NationalID, @Gender, @DateOfBirth, @RegisteredDate,
               0, YEAR(@RegisteredDate),
               (SELECT TOP (1) TierID FROM dbo.MEMBER_TIER ORDER BY MinYearlyPoints, TierRank),
               @AccountID;
        SET @MemberID = SCOPE_IDENTITY();

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- =========================================================================
-- 3. TAO NHAN VIEN + TAI KHOAN + PHAN CONG DAU TIEN (ACC-07, chi Admin; quyen kiem o service)
-- =========================================================================
CREATE OR ALTER PROCEDURE dbo.sp_CreateEmployee
    @Email             VARCHAR(100),
    @PasswordHash      VARCHAR(255),
    @FullName          NVARCHAR(100),
    @PhoneNumber       VARCHAR(15),
    @Role              VARCHAR(20),
    @BaseSalary        BIGINT = NULL,
    @SessionCommission BIGINT = NULL,
    @HireDate          DATE,
    @BranchID          INT,
    @EmployeeID        INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        BEGIN TRANSACTION;

        INSERT INTO dbo.ACCOUNT (Email, PasswordHash, Role, CreatedAt, Status)
        VALUES (@Email, @PasswordHash, @Role, DATEADD(HOUR, 7, GETUTCDATE()), 'Active');
        DECLARE @AccountID INT = SCOPE_IDENTITY();

        INSERT INTO dbo.EMPLOYEE (FullName, PhoneNumber, Role, BaseSalary, SessionCommission, HireDate, Status, AccountID)
        VALUES (@FullName, @PhoneNumber, @Role, @BaseSalary, @SessionCommission, @HireDate, 'Working', @AccountID);
        SET @EmployeeID = SCOPE_IDENTITY();

        INSERT INTO dbo.BRANCH_ASSIGNMENT (EmployeeID, BranchID, StartDate, EndDate)
        VALUES (@EmployeeID, @BranchID, @HireDate, NULL);

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- =========================================================================
-- 4. TAO HOA DON (INV-01..INV-10, PKG-04, PKG-05, LOY-02..LOY-05, STK-02)
--    @Products: [{"variantId":3,"quantity":1}, ...]
--    @Packages: [{"packageId":4}, ...]  (goi kich hoat ngay mua, khong gan PT: PKG-04, PKG-07)
--    Mot transaction: nam moi (LOY-04) -> hoa don -> dong san pham (trigger tru kho) -> goi da mua
--    -> cong diem -> nang hang. Loi o bat ky buoc nao: khong luu gi.
-- =========================================================================
CREATE OR ALTER PROCEDURE dbo.sp_CreateInvoice
    @BranchID       INT,
    @EmployeeID     INT,
    @MemberID       INT           = NULL,
    @PaymentMethod  VARCHAR(10),
    @DiscountAmount BIGINT        = 0,
    @Products       NVARCHAR(MAX) = NULL,
    @Packages       NVARCHAR(MAX) = NULL,
    @IssuedAt       DATETIME      = NULL,
    @InvoiceID      INT           = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @IssuedAt       = ISNULL(@IssuedAt, DATEADD(HOUR, 7, GETUTCDATE()));
        SET @DiscountAmount = ISNULL(@DiscountAmount, 0);

        IF (@Products IS NOT NULL AND ISJSON(@Products) = 0) OR (@Packages IS NOT NULL AND ISJSON(@Packages) = 0)
            THROW 50105, 'Products and Packages must be JSON arrays.', 1;

        DECLARE @lines TABLE (VariantID INT PRIMARY KEY, Quantity INT NOT NULL, UnitPrice BIGINT NULL);
        INSERT INTO @lines (VariantID, Quantity)
        SELECT j.variantId, SUM(j.quantity)
        FROM OPENJSON(ISNULL(@Products, N'[]')) WITH (variantId INT '$.variantId', quantity INT '$.quantity') j
        GROUP BY j.variantId;

        DECLARE @pkgs TABLE (Ord INT PRIMARY KEY, PackageID INT NOT NULL,
                             Price BIGINT NULL, TotalSessions INT NULL, PackageType VARCHAR(10) NULL);
        INSERT INTO @pkgs (Ord, PackageID)
        SELECT CAST(o.[key] AS INT), j.packageId
        FROM OPENJSON(ISNULL(@Packages, N'[]')) o
        CROSS APPLY OPENJSON(o.value) WITH (packageId INT '$.packageId') j;

        IF NOT EXISTS (SELECT 1 FROM @lines) AND NOT EXISTS (SELECT 1 FROM @pkgs)
            THROW 50100, 'An invoice has at least one line: a product or a package (INV-07).', 1;
        IF @MemberID IS NULL AND EXISTS (SELECT 1 FROM @pkgs)
            THROW 50101, 'Walk-in customers cannot buy packages (INV-06).', 1;

        BEGIN TRANSACTION;

        -- Hoi vien: khoa dong, ap dung nam moi neu can (LOY-04), lay % giam cua hang hien tai (INV-09)
        DECLARE @TierDiscountPercent INT = 0;
        IF @MemberID IS NOT NULL
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM dbo.MEMBER WITH (UPDLOCK, HOLDLOCK) WHERE MemberID = @MemberID)
                THROW 50104, 'The member does not exist.', 1;

            IF (SELECT PointsYear FROM dbo.MEMBER WHERE MemberID = @MemberID) < YEAR(@IssuedAt)
            BEGIN
                DECLARE @y INT = YEAR(@IssuedAt);
                EXEC dbo.sp_ApplyLoyaltyYearStart @Year = @y, @MemberID = @MemberID;
            END

            SELECT @TierDiscountPercent = t.DiscountPercent
            FROM dbo.MEMBER m JOIN dbo.MEMBER_TIER t ON t.TierID = m.TierID
            WHERE m.MemberID = @MemberID;
        END

        -- Gia hien tai (PRC-01..03)
        UPDATE l SET UnitPrice = v.Price
        FROM @lines l JOIN dbo.PRODUCT_VARIANT v ON v.VariantID = l.VariantID AND v.IsOnSale = 1;

        UPDATE k SET Price = p.Price, TotalSessions = p.TotalSessions, PackageType = p.PackageType
        FROM @pkgs k JOIN dbo.PACKAGE p ON p.PackageID = k.PackageID AND p.IsOnSale = 1;

        IF EXISTS (SELECT 1 FROM @lines WHERE UnitPrice IS NULL) OR EXISTS (SELECT 1 FROM @pkgs WHERE Price IS NULL)
            THROW 50102, 'A package or product variant does not exist or is not on sale (PRC-03).', 1;

        -- Tong tien (INV-08)
        DECLARE @Subtotal BIGINT =
              ISNULL((SELECT SUM(Price) FROM @pkgs), 0)
            + ISNULL((SELECT SUM(CAST(Quantity AS BIGINT) * UnitPrice) FROM @lines), 0);
        DECLARE @TotalAmount BIGINT = @Subtotal - dbo.fn_TierDiscountAmount(@Subtotal, @TierDiscountPercent) - @DiscountAmount;
        IF @TotalAmount < 0
            THROW 50103, 'TotalAmount must not be negative (INV-08).', 1;

        INSERT INTO dbo.INVOICE (BranchID, EmployeeID, MemberID, IssuedAt, TierDiscountPercent, DiscountAmount, TotalAmount, PaymentMethod)
        VALUES (@BranchID, @EmployeeID, @MemberID, @IssuedAt, @TierDiscountPercent, @DiscountAmount, @TotalAmount, @PaymentMethod);
        SET @InvoiceID = SCOPE_IDENTITY();

        INSERT INTO dbo.INVOICE_PRODUCT_LINE (InvoiceID, VariantID, Quantity, UnitPrice)
        SELECT @InvoiceID, VariantID, Quantity, UnitPrice FROM @lines;

        INSERT INTO dbo.PURCHASED_PACKAGE (InvoiceID, PackageID, PricePaid, RemainingSessions)
        SELECT @InvoiceID, PackageID, Price,
               CASE WHEN PackageType IN ('PT','Spa') THEN TotalSessions END   -- PKG-05
        FROM @pkgs
        ORDER BY Ord;

        -- Diem va nang hang ngay (LOY-02, LOY-04, LOY-05: co the vuot hang, khong ha hang trong nam)
        IF @MemberID IS NOT NULL
        BEGIN
            UPDATE dbo.MEMBER
               SET LoyaltyPoints = LoyaltyPoints + dbo.fn_InvoicePoints(@TotalAmount)
            WHERE MemberID = @MemberID;

            UPDATE m
               SET TierID = nt.TierID
            FROM dbo.MEMBER m
            JOIN dbo.MEMBER_TIER cur ON cur.TierID = m.TierID
            CROSS APPLY (
                SELECT TOP (1) t.TierID, t.TierRank FROM dbo.MEMBER_TIER t
                WHERE t.MinYearlyPoints <= m.LoyaltyPoints
                ORDER BY t.MinYearlyPoints DESC
            ) nt
            WHERE m.MemberID = @MemberID AND nt.TierRank > cur.TierRank;
        END

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- =========================================================================
-- 5. LICH HEN PT (PT-01..PT-09, PLN-01..PLN-04, REQ-05)
-- =========================================================================

-- Dat lich voi bat ky PT dang lam (UC 2.11). Khoa dong goi de 2 lan dat cung luc dem gioi han dung (PT-02).
-- Dong yeu cau Pending trung ngay + khung gio truoc khi them, de gioi han khong dem 2 lan (REQ-05).
-- Trigger kiem tra PT, lich, ca, han goi, gioi han, giao an va tru 1 buoi; index chan trung lich (PT-03).
CREATE OR ALTER PROCEDURE dbo.sp_BookPTAppointment
    @MemberID           INT,
    @PurchasedPackageID INT,
    @WorkScheduleID     INT,
    @TimeSlotID         INT,
    @Now                DATETIME = NULL,
    @AppointmentID      INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, DATEADD(HOUR, 7, GETUTCDATE()));

        IF NOT EXISTS (SELECT 1 FROM dbo.PURCHASED_PACKAGE pp JOIN dbo.INVOICE v ON v.InvoiceID = pp.InvoiceID
                       WHERE pp.PurchasedPackageID = @PurchasedPackageID AND v.MemberID = @MemberID)
            THROW 50110, 'The package does not belong to this member.', 1;

        IF EXISTS (SELECT 1 FROM dbo.WORK_SCHEDULE ws, dbo.TIME_SLOT t
                   WHERE ws.WorkScheduleID = @WorkScheduleID AND t.TimeSlotID = @TimeSlotID
                     AND CAST(ws.WorkDate AS DATETIME) + CAST(t.StartTime AS DATETIME) <= @Now)
            THROW 50111, 'The time slot has already started (PT-02).', 1;

        BEGIN TRANSACTION;
        DECLARE @lock INT = (SELECT PurchasedPackageID FROM dbo.PURCHASED_PACKAGE WITH (UPDLOCK, HOLDLOCK)
                             WHERE PurchasedPackageID = @PurchasedPackageID);

        UPDATE r SET Status = 'Closed'
        FROM dbo.BOOKING_REQUEST r
        JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = @WorkScheduleID
        WHERE r.PurchasedPackageID = @PurchasedPackageID AND r.Status = 'Pending'
          AND r.RequestedDate = ws.WorkDate AND r.TimeSlotID = @TimeSlotID;

        INSERT INTO dbo.PT_APPOINTMENT (PurchasedPackageID, WorkScheduleID, TimeSlotID, Status)
        VALUES (@PurchasedPackageID, @WorkScheduleID, @TimeSlotID, 'Booked');
        SET @AppointmentID = SCOPE_IDENTITY();
        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- Huy lich (UC 2.12, PT-06): Member / PT truoc gio bat dau; sau gio bat dau chi Receptionist (PT vang) hoac System.
-- Trigger tra lai 1 buoi. Service thong bao yeu cau trung khop qua vw_BookingRequest_Open (REQ-05).
CREATE OR ALTER PROCEDURE dbo.sp_CancelPTAppointment
    @AppointmentID INT,
    @CancelledBy   VARCHAR(20),
    @Now           DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, DATEADD(HOUR, 7, GETUTCDATE()));
        BEGIN TRANSACTION;

        DECLARE @Status VARCHAR(20), @StartsAt DATETIME;
        SELECT @Status = a.Status, @StartsAt = CAST(ws.WorkDate AS DATETIME) + CAST(t.StartTime AS DATETIME)
        FROM dbo.PT_APPOINTMENT a WITH (UPDLOCK)
        JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = a.WorkScheduleID
        JOIN dbo.TIME_SLOT t      ON t.TimeSlotID = a.TimeSlotID
        WHERE a.AppointmentID = @AppointmentID;

        IF ISNULL(@Status, '') <> 'Booked'
            THROW 50112, 'Only a Booked appointment can be cancelled, completed or marked NoShow (PT-05).', 1;
        IF @Now >= @StartsAt AND @CancelledBy NOT IN ('Receptionist','System')
            THROW 50113, 'After the start time only the Receptionist can cancel an appointment (PT-06).', 1;

        UPDATE dbo.PT_APPOINTMENT
           SET Status = 'Cancelled', CancelledBy = @CancelledBy, CancelledAt = @Now
        WHERE AppointmentID = @AppointmentID;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- Hoi vien vang mat (UC 2.13, PT-06): Receptionist danh dau NoShow sau gio bat dau; mat buoi, khong hoa hong.
-- Quyen Receptionist kiem o service.
CREATE OR ALTER PROCEDURE dbo.sp_MarkPTNoShow
    @AppointmentID INT,
    @Now           DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, DATEADD(HOUR, 7, GETUTCDATE()));
        BEGIN TRANSACTION;

        DECLARE @Status VARCHAR(20), @StartsAt DATETIME;
        SELECT @Status = a.Status, @StartsAt = CAST(ws.WorkDate AS DATETIME) + CAST(t.StartTime AS DATETIME)
        FROM dbo.PT_APPOINTMENT a WITH (UPDLOCK)
        JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = a.WorkScheduleID
        JOIN dbo.TIME_SLOT t      ON t.TimeSlotID = a.TimeSlotID
        WHERE a.AppointmentID = @AppointmentID;

        IF ISNULL(@Status, '') <> 'Booked'
            THROW 50112, 'Only a Booked appointment can be cancelled, completed or marked NoShow (PT-05).', 1;
        IF @Now < @StartsAt
            THROW 50117, 'An appointment can be marked NoShow only after its start time (PT-06).', 1;

        UPDATE dbo.PT_APPOINTMENT SET Status = 'NoShow' WHERE AppointmentID = @AppointmentID;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- Xac nhan hoan thanh (UC 2.17, PT-07): chi PT cua buoi, sau khi khung gio ket thuc, 1 lan; Note tuy chon.
-- Buoi danh gia (goi chua co PlanURL) phai gui @PlanURL cung buoc (PLN-03); @PlanURL khac NULL cung thay giao an
-- (PLN-04). CommissionAmount = SessionCommission hien tai (snapshot).
CREATE OR ALTER PROCEDURE dbo.sp_CompletePTAppointment
    @AppointmentID INT,
    @TrainerID     INT,
    @Note          NVARCHAR(1000) = NULL,
    @PlanURL       VARCHAR(255)   = NULL,
    @Now           DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, DATEADD(HOUR, 7, GETUTCDATE()));
        BEGIN TRANSACTION;

        DECLARE @Status VARCHAR(20), @EndsAt DATETIME, @PT INT;
        SELECT @Status = a.Status, @PT = ws.EmployeeID,
               @EndsAt = CAST(ws.WorkDate AS DATETIME) + CAST(t.EndTime AS DATETIME)
        FROM dbo.PT_APPOINTMENT a WITH (UPDLOCK)
        JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = a.WorkScheduleID
        JOIN dbo.TIME_SLOT t      ON t.TimeSlotID = a.TimeSlotID
        WHERE a.AppointmentID = @AppointmentID;

        IF ISNULL(@Status, '') <> 'Booked'
            THROW 50112, 'Only a Booked appointment can be cancelled, completed or marked NoShow (PT-05).', 1;
        IF @PT <> @TrainerID
            THROW 50114, 'Only the PT of the appointment can confirm completion (PT-07).', 1;
        IF @Now < @EndsAt
            THROW 50115, 'An appointment can be completed only after its time slot ends (PT-07).', 1;

        IF @PlanURL IS NOT NULL
            UPDATE pp SET PlanURL = @PlanURL
            FROM dbo.PURCHASED_PACKAGE pp
            JOIN dbo.PT_APPOINTMENT a ON a.PurchasedPackageID = pp.PurchasedPackageID
            WHERE a.AppointmentID = @AppointmentID;

        UPDATE a
           SET Status = 'Completed', CommissionAmount = e.SessionCommission, Note = @Note
        FROM dbo.PT_APPOINTMENT a
        JOIN dbo.EMPLOYEE e ON e.EmployeeID = @TrainerID
        WHERE a.AppointmentID = @AppointmentID;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- Danh gia (B10, PT-09): buoi Completed, cua chinh hoi vien, toi da 1 lan, 1..5
CREATE OR ALTER PROCEDURE dbo.sp_RatePTAppointment
    @AppointmentID INT,
    @MemberID      INT,
    @Rating        TINYINT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        BEGIN TRANSACTION;

        UPDATE a SET Rating = @Rating
        FROM dbo.PT_APPOINTMENT a
        JOIN dbo.PURCHASED_PACKAGE pp ON pp.PurchasedPackageID = a.PurchasedPackageID
        JOIN dbo.INVOICE v            ON v.InvoiceID = pp.InvoiceID
        WHERE a.AppointmentID = @AppointmentID AND v.MemberID = @MemberID
          AND a.Status = 'Completed' AND a.Rating IS NULL;

        IF @@ROWCOUNT = 0
            THROW 50116, 'Only a completed appointment of this member that has not been rated can be rated (PT-09).', 1;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- Thay giao an (UC 2.49, PLN-04): PT da day it nhat 1 buoi Completed cua goi PT; moi phien ban co storage key moi.
CREATE OR ALTER PROCEDURE dbo.sp_UploadTrainingPlan
    @PurchasedPackageID INT,
    @TrainerID          INT,
    @PlanURL            VARCHAR(255)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        BEGIN TRANSACTION;

        UPDATE pp SET PlanURL = @PlanURL
        FROM dbo.PURCHASED_PACKAGE pp
        WHERE pp.PurchasedPackageID = @PurchasedPackageID AND @PlanURL IS NOT NULL
          AND EXISTS (SELECT 1 FROM dbo.PT_APPOINTMENT a
                      JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = a.WorkScheduleID
                      WHERE a.PurchasedPackageID = pp.PurchasedPackageID AND a.Status = 'Completed'
                        AND ws.EmployeeID = @TrainerID);

        IF @@ROWCOUNT = 0
            THROW 50118, 'Only a PT who has taught a completed session of the PT package can replace its training plan (PLN-04).', 1;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- =========================================================================
-- 6. NHAN SU (ASG-04, EMP-03, EMP-04)
-- =========================================================================

-- Dieu chuyen ngay D (UC 2.25, ASG-04): huy lich hen Booked va lich lam tu ngay D, dong phan cong cu (EndDate = D),
-- mo phan cong moi (StartDate = D). Instructor: service giao buoi nhom Scheduled tu ngay D cho Instructor khac
-- (UPDATE GROUP_SESSION.EmployeeID) hoac huy (Status = 'Cancelled') TRUOC, neu khong trigger tra loi 50091 (GRP-06).
CREATE OR ALTER PROCEDURE dbo.sp_TransferEmployee
    @EmployeeID   INT,
    @NewBranchID  INT,
    @TransferDate DATE,
    @Now          DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, DATEADD(HOUR, 7, GETUTCDATE()));
        BEGIN TRANSACTION;

        DECLARE @AssignmentID INT, @OldBranchID INT, @StartDate DATE;
        SELECT @AssignmentID = BranchAssignmentID, @OldBranchID = BranchID, @StartDate = StartDate
        FROM dbo.BRANCH_ASSIGNMENT WITH (UPDLOCK)
        WHERE EmployeeID = @EmployeeID AND EndDate IS NULL;

        IF @AssignmentID IS NULL OR @OldBranchID = @NewBranchID OR @TransferDate <= @StartDate
            THROW 50120, 'The employee needs an active assignment at another branch that started before the transfer date (ASG-01).', 1;

        UPDATE a
           SET Status = 'Cancelled', CancelledBy = 'System', CancelledAt = @Now
        FROM dbo.PT_APPOINTMENT a
        JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = a.WorkScheduleID
        WHERE ws.EmployeeID = @EmployeeID AND ws.WorkDate >= @TransferDate AND a.Status = 'Booked';

        UPDATE dbo.WORK_SCHEDULE SET Status = 'Cancelled'
        WHERE EmployeeID = @EmployeeID AND WorkDate >= @TransferDate AND Status = 'Scheduled';

        UPDATE dbo.BRANCH_ASSIGNMENT SET EndDate = @TransferDate WHERE BranchAssignmentID = @AssignmentID;

        INSERT INTO dbo.BRANCH_ASSIGNMENT (EmployeeID, BranchID, StartDate, EndDate)
        VALUES (@EmployeeID, @NewBranchID, @TransferDate, NULL);

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- Nghi viec (UC 2.37, EMP-03, EMP-04): huy lich hen Booked (tra buoi) va lich lam tu TerminationDate, dong phan cong,
-- khoa tai khoan, Status = Left. Goi PT khong gan PT nen khong can chuyen goi (PKG-07). Instructor: nhu dieu chuyen.
CREATE OR ALTER PROCEDURE dbo.sp_EmployeeLeave
    @EmployeeID      INT,
    @TerminationDate DATE,
    @Now             DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, DATEADD(HOUR, 7, GETUTCDATE()));
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.EMPLOYEE WITH (UPDLOCK) WHERE EmployeeID = @EmployeeID AND Status = 'Working')
            THROW 50122, 'Only a working employee can leave (EMP-03).', 1;

        UPDATE a
           SET Status = 'Cancelled', CancelledBy = 'System', CancelledAt = @Now
        FROM dbo.PT_APPOINTMENT a
        JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = a.WorkScheduleID
        WHERE ws.EmployeeID = @EmployeeID AND ws.WorkDate >= @TerminationDate AND a.Status = 'Booked';

        UPDATE dbo.WORK_SCHEDULE SET Status = 'Cancelled'
        WHERE EmployeeID = @EmployeeID AND WorkDate >= @TerminationDate AND Status = 'Scheduled';

        UPDATE dbo.BRANCH_ASSIGNMENT SET EndDate = @TerminationDate
        WHERE EmployeeID = @EmployeeID AND EndDate IS NULL;

        UPDATE a SET Status = 'Disabled'
        FROM dbo.ACCOUNT a JOIN dbo.EMPLOYEE e ON e.AccountID = a.AccountID
        WHERE e.EmployeeID = @EmployeeID;

        UPDATE dbo.EMPLOYEE SET Status = 'Left', TerminationDate = @TerminationDate
        WHERE EmployeeID = @EmployeeID;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- =========================================================================
-- 7. CHECK-IN: dong luot dang mo khi chi nhanh dong cua (CHK-04, F1)
-- =========================================================================
CREATE OR ALTER PROCEDURE dbo.sp_CloseOpenCheckIns
    @Now DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, DATEADD(HOUR, 7, GETUTCDATE()));
        BEGIN TRANSACTION;

        UPDATE c
           SET CheckOutTime = x.ClosesAt
        FROM dbo.CHECK_IN c
        JOIN dbo.BRANCH b ON b.BranchID = c.BranchID
        CROSS APPLY (SELECT CAST(CAST(c.CheckInTime AS DATE) AS DATETIME) + CAST(b.CloseTime AS DATETIME) AS ClosesAt) x
        WHERE c.CheckOutTime IS NULL AND x.ClosesAt <= @Now AND x.ClosesAt > c.CheckInTime;

        SELECT @@ROWCOUNT AS ClosedCheckIns;
        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- =========================================================================
-- 8. YEU CAU DAT PT (UC 2.47, REQ-01..REQ-06)
-- =========================================================================

-- Chi tao khi khong PT dang lam nao (tai @BranchID neu co) con khung trong ngay + khung gio do (REQ-01).
-- Trigger kiem tra goi, so buoi va gioi han tuan / ngay (REQ-02, REQ-03); index chan trung (REQ-04).
CREATE OR ALTER PROCEDURE dbo.sp_CreateBookingRequest
    @MemberID           INT,
    @PurchasedPackageID INT,
    @RequestedDate      DATE,
    @TimeSlotID         INT,
    @BranchID           INT = NULL,
    @Now                DATETIME = NULL,
    @RequestID          INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, DATEADD(HOUR, 7, GETUTCDATE()));

        IF NOT EXISTS (SELECT 1 FROM dbo.PURCHASED_PACKAGE pp JOIN dbo.INVOICE v ON v.InvoiceID = pp.InvoiceID
                       WHERE pp.PurchasedPackageID = @PurchasedPackageID AND v.MemberID = @MemberID)
            THROW 50110, 'The package does not belong to this member.', 1;

        IF EXISTS (SELECT 1 FROM dbo.TIME_SLOT t
                   WHERE t.TimeSlotID = @TimeSlotID
                     AND CAST(@RequestedDate AS DATETIME) + CAST(t.StartTime AS DATETIME) <= @Now)
            THROW 50111, 'The time slot has already started (REQ-02).', 1;

        BEGIN TRANSACTION;
        DECLARE @lock INT = (SELECT PurchasedPackageID FROM dbo.PURCHASED_PACKAGE WITH (UPDLOCK, HOLDLOCK)
                             WHERE PurchasedPackageID = @PurchasedPackageID);

        IF EXISTS (SELECT 1 FROM dbo.vw_PT_FreeSlot f
                   WHERE f.WorkDate = @RequestedDate AND f.TimeSlotID = @TimeSlotID
                     AND (@BranchID IS NULL OR f.BranchID = @BranchID))
            THROW 50140, 'A PT is free on this date and time slot; book the session directly (REQ-01).', 1;

        INSERT INTO dbo.BOOKING_REQUEST (PurchasedPackageID, TimeSlotID, BranchID, RequestedDate, CreatedAt, Status)
        VALUES (@PurchasedPackageID, @TimeSlotID, @BranchID, @RequestedDate, @Now, 'Pending');
        SET @RequestID = SCOPE_IDENTITY();

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- Dong yeu cau Pending (hoi vien, Admin hoac Branch Manager; quyen kiem o service) (REQ-06)
CREATE OR ALTER PROCEDURE dbo.sp_CloseBookingRequest
    @RequestID INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        BEGIN TRANSACTION;
        UPDATE dbo.BOOKING_REQUEST SET Status = 'Closed' WHERE RequestID = @RequestID AND Status = 'Pending';
        IF @@ROWCOUNT = 0
            THROW 50141, 'Only a Pending booking request can be closed (REQ-06).', 1;
        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- =========================================================================
-- 9. BUOI NHOM (UC 2.10, 2.42..2.44, GRP-06..GRP-11)
--    Tao / sua / giao lai / huy buoi la INSERT / UPDATE GROUP_SESSION truc tiep; trigger kiem tra va huy dang ky.
-- =========================================================================

-- Dang ky (UC 2.42): khoa dong buoi truoc khi dem cho (GRP-09); dang ky lai = dua dong cu ve Registered (GRP-11).
CREATE OR ALTER PROCEDURE dbo.sp_RegisterGroupSession
    @MemberID           INT,
    @GroupSessionID     INT,
    @PurchasedPackageID INT,
    @Now                DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, DATEADD(HOUR, 7, GETUTCDATE()));

        IF NOT EXISTS (SELECT 1 FROM dbo.PURCHASED_PACKAGE pp JOIN dbo.INVOICE v ON v.InvoiceID = pp.InvoiceID
                       WHERE pp.PurchasedPackageID = @PurchasedPackageID AND v.MemberID = @MemberID)
            THROW 50131, 'The package does not belong to this member.', 1;

        BEGIN TRANSACTION;

        DECLARE @StartsAt DATETIME;
        SELECT @StartsAt = CAST(gs.SessionDate AS DATETIME) + CAST(t.StartTime AS DATETIME)
        FROM dbo.GROUP_SESSION gs WITH (UPDLOCK, HOLDLOCK)
        JOIN dbo.TIME_SLOT t ON t.TimeSlotID = gs.TimeSlotID
        WHERE gs.GroupSessionID = @GroupSessionID;

        IF @StartsAt IS NULL OR @Now >= @StartsAt
            THROW 50130, 'The group session does not exist or has already started (GRP-08).', 1;

        UPDATE dbo.GROUP_PARTICIPATION SET Status = 'Registered'
        WHERE GroupSessionID = @GroupSessionID AND PurchasedPackageID = @PurchasedPackageID AND Status = 'Cancelled';

        IF @@ROWCOUNT = 0
            INSERT INTO dbo.GROUP_PARTICIPATION (GroupSessionID, PurchasedPackageID, Status)
            VALUES (@GroupSessionID, @PurchasedPackageID, 'Registered');

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- Huy dang ky truoc gio bat dau (UC 2.43, GRP-11)
CREATE OR ALTER PROCEDURE dbo.sp_CancelGroupRegistration
    @MemberID       INT,
    @GroupSessionID INT,
    @Now            DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, DATEADD(HOUR, 7, GETUTCDATE()));
        BEGIN TRANSACTION;

        IF EXISTS (SELECT 1 FROM dbo.GROUP_SESSION gs JOIN dbo.TIME_SLOT t ON t.TimeSlotID = gs.TimeSlotID
                   WHERE gs.GroupSessionID = @GroupSessionID
                     AND CAST(gs.SessionDate AS DATETIME) + CAST(t.StartTime AS DATETIME) <= @Now)
            THROW 50130, 'The group session does not exist or has already started (GRP-11).', 1;

        UPDATE gp SET Status = 'Cancelled'
        FROM dbo.GROUP_PARTICIPATION gp
        JOIN dbo.PURCHASED_PACKAGE pp ON pp.PurchasedPackageID = gp.PurchasedPackageID
        JOIN dbo.INVOICE v            ON v.InvoiceID = pp.InvoiceID
        WHERE gp.GroupSessionID = @GroupSessionID AND v.MemberID = @MemberID AND gp.Status = 'Registered';

        IF @@ROWCOUNT = 0
            THROW 50131, 'The member has no registration for this group session.', 1;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- Hoan thanh buoi sau khi khung gio ket thuc (UC 2.44, GRP-07); Instructor hoac Branch Manager, quyen kiem o service
CREATE OR ALTER PROCEDURE dbo.sp_CompleteGroupSession
    @GroupSessionID INT,
    @Now            DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, DATEADD(HOUR, 7, GETUTCDATE()));
        BEGIN TRANSACTION;

        UPDATE gs SET Status = 'Completed'
        FROM dbo.GROUP_SESSION gs
        JOIN dbo.TIME_SLOT t ON t.TimeSlotID = gs.TimeSlotID
        WHERE gs.GroupSessionID = @GroupSessionID AND gs.Status = 'Scheduled'
          AND CAST(gs.SessionDate AS DATETIME) + CAST(t.EndTime AS DATETIME) <= @Now;

        IF @@ROWCOUNT = 0
            THROW 50132, 'Only a Scheduled group session whose time slot has ended can be completed (GRP-07).', 1;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- =========================================================================
-- 10. XAC NHAN BUOI SPA (UC 2.54, PKG-08): tai khoan Active, goi Spa con han hom nay va con buoi -> -1.
--     Khong luu luot Spa (thoi diem, chi nhanh).
-- =========================================================================
CREATE OR ALTER PROCEDURE dbo.sp_ConfirmSpaVisit
    @MemberID           INT = NULL,
    @PurchasedPackageID INT,
    @Now                DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, DATEADD(HOUR, 7, GETUTCDATE()));
        DECLARE @Today DATE = CAST(@Now AS DATE);
        BEGIN TRANSACTION;

        DECLARE @Visit TABLE (PurchasedPackageID INT, RemainingSessions INT);
        UPDATE pp SET RemainingSessions = pp.RemainingSessions - 1
        OUTPUT inserted.PurchasedPackageID, inserted.RemainingSessions INTO @Visit
        FROM dbo.PURCHASED_PACKAGE pp
        JOIN dbo.INVOICE v  ON v.InvoiceID = pp.InvoiceID
        JOIN dbo.PACKAGE p  ON p.PackageID = pp.PackageID
        JOIN dbo.MEMBER m   ON m.MemberID = v.MemberID
        JOIN dbo.ACCOUNT a  ON a.AccountID = m.AccountID
        WHERE pp.PurchasedPackageID = @PurchasedPackageID
          AND (@MemberID IS NULL OR v.MemberID = @MemberID)
          AND p.PackageType = 'Spa' AND a.Status = 'Active' AND pp.RemainingSessions > 0
          AND @Today BETWEEN CAST(v.IssuedAt AS DATE) AND DATEADD(DAY, p.DurationDays - 1, CAST(v.IssuedAt AS DATE));

        IF @@ROWCOUNT = 0
        BEGIN
            DECLARE @PackageType VARCHAR(10), @Status VARCHAR(10), @StartDate DATE, @EndDate DATE;
            SELECT @PackageType = p.PackageType, @Status = a.Status,
                   @StartDate = CAST(v.IssuedAt AS DATE),
                   @EndDate = DATEADD(DAY, p.DurationDays - 1, CAST(v.IssuedAt AS DATE))
            FROM dbo.PURCHASED_PACKAGE pp
            JOIN dbo.INVOICE v ON v.InvoiceID = pp.InvoiceID
            JOIN dbo.PACKAGE p ON p.PackageID = pp.PackageID
            JOIN dbo.MEMBER m ON m.MemberID = v.MemberID
            JOIN dbo.ACCOUNT a ON a.AccountID = m.AccountID
            WHERE pp.PurchasedPackageID = @PurchasedPackageID
              AND (@MemberID IS NULL OR v.MemberID = @MemberID);

            IF @PackageType IS NULL THROW 50150, 'Purchased package not found.', 1;
            IF @PackageType <> 'Spa' THROW 50151, 'Not a Spa package.', 1;
            IF @Status <> 'Active' THROW 50152, 'Member account is disabled.', 1;
            IF @Today NOT BETWEEN @StartDate AND @EndDate THROW 50153, 'Package is not valid today.', 1;
            THROW 50154, 'No Spa sessions left.', 1;
        END;

        COMMIT TRANSACTION;
        SELECT PurchasedPackageID, RemainingSessions FROM @Visit;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO
