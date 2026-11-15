-- =========================================================================
-- FITLife | procedures/05-business-procedures.sql
-- Giao dich nghiep vu chay trong MOT transaction (Table 22 "Trigger / transaction", INV-10, ASG-04, EMP-04...).
-- Chay SAU views/04. Chay lai nhieu lan duoc (CREATE OR ALTER).
--
-- Moi procedure: SET XACT_ABORT ON + TRY/CATCH; loi -> ROLLBACK va THROW lai (ma goc giu nguyen).
-- Goi duoc ben trong transaction cua service (vd ACC-04: sp_CreateMember roi sp_CreateInvoice).
-- Tham so @Now chi de seed / test du lieu qua khu; API de NULL (= GETDATE()).
--
-- Ma loi 50100-50199 (backend doi thanh 409 BUSINESS_RULE_VIOLATION):
--  50100 hoa don khong co dong nao        50101 goi tren hoa don khach vang lai   50102 goi / bien the khong ban
--  50103 TotalAmount am                   50104 hoi vien khong ton tai             50105 JSON khong hop le
--  50110 goi khong thuoc hoi vien         50111 khung gio da bat dau               50112 lich hen khong o trang thai Booked
--  50113 sau gio bat dau chi Receptionist / System duoc huy                         50114 khong phai PT cua lich hen
--  50115 khung gio chua ket thuc          50116 khong duoc danh gia
--  50120 dieu chuyen khong hop le         50121 can PT moi cho goi PT dang dung    50122 nghi viec khong hop le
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
        SET @RegisteredDate = ISNULL(@RegisteredDate, CAST(GETDATE() AS DATE));
        BEGIN TRANSACTION;

        INSERT INTO dbo.ACCOUNT (Email, PasswordHash, Role, CreatedAt, Status)
        VALUES (@Email, @PasswordHash, 'Member', GETDATE(), 'Active');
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
        VALUES (@Email, @PasswordHash, @Role, GETDATE(), 'Active');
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
--    @Packages: [{"packageId":4,"trainerId":3,"startDate":"2026-01-10"}, ...]  (startDate tuy chon = ngay hoa don)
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
    @InvoiceID      INT           = NULL OUTPUT,
    @ExpectedTotalAmount BIGINT   = NULL,
    @VatPercent     INT           = 8  -- internal only: historical seeds explicitly pass 0
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @IssuedAt       = ISNULL(@IssuedAt, GETDATE());
        SET @DiscountAmount = ISNULL(@DiscountAmount, 0);
        IF @DiscountAmount < 0 OR @VatPercent NOT BETWEEN 0 AND 100
            THROW 50103, 'Discount and VAT are invalid.', 1;

        IF (@Products IS NOT NULL AND ISJSON(@Products) = 0) OR (@Packages IS NOT NULL AND ISJSON(@Packages) = 0)
            THROW 50105, 'Products and Packages must be JSON arrays.', 1;

        DECLARE @lines TABLE (VariantID INT PRIMARY KEY, Quantity INT NOT NULL, UnitPrice BIGINT NULL);
        INSERT INTO @lines (VariantID, Quantity)
        SELECT j.variantId, SUM(j.quantity)
        FROM OPENJSON(ISNULL(@Products, N'[]')) WITH (variantId INT '$.variantId', quantity INT '$.quantity') j
        GROUP BY j.variantId;
        IF EXISTS (SELECT 1 FROM @lines WHERE Quantity <= 0)
            THROW 50105, 'Product quantity must be positive.', 1;

        DECLARE @pkgs TABLE (Ord INT PRIMARY KEY, PackageID INT NOT NULL, TrainerID INT NULL, StartDate DATE NULL,
                             Price BIGINT NULL, TotalSessions INT NULL, PackageType VARCHAR(10) NULL);
        INSERT INTO @pkgs (Ord, PackageID, TrainerID, StartDate)
        SELECT CAST(o.[key] AS INT), j.packageId, j.trainerId, j.startDate
        FROM OPENJSON(ISNULL(@Packages, N'[]')) o
        CROSS APPLY OPENJSON(o.value) WITH (packageId INT '$.packageId', trainerId INT '$.trainerId', startDate DATE '$.startDate') j;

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
        FROM @lines l JOIN dbo.PRODUCT_VARIANT v WITH (HOLDLOCK) ON v.VariantID = l.VariantID AND v.IsOnSale = 1;

        UPDATE k SET Price = p.Price, TotalSessions = p.TotalSessions, PackageType = p.PackageType,
                     StartDate = ISNULL(k.StartDate, CAST(@IssuedAt AS DATE))
        FROM @pkgs k JOIN dbo.PACKAGE p WITH (HOLDLOCK) ON p.PackageID = k.PackageID AND p.IsOnSale = 1;

        IF EXISTS (SELECT 1 FROM @lines WHERE UnitPrice IS NULL) OR EXISTS (SELECT 1 FROM @pkgs WHERE Price IS NULL)
            THROW 50102, 'A package or product variant does not exist or is not on sale (PRC-03).', 1;

        -- Tong tien (INV-08)
        DECLARE @Subtotal BIGINT =
              ISNULL((SELECT SUM(Price) FROM @pkgs), 0)
            + ISNULL((SELECT SUM(CAST(Quantity AS BIGINT) * UnitPrice) FROM @lines), 0);
        DECLARE @TotalAmount BIGINT = @Subtotal - dbo.fn_TierDiscountAmount(@Subtotal, @TierDiscountPercent) - @DiscountAmount;
        IF @TotalAmount < 0
            THROW 50103, 'TotalAmount must not be negative (INV-08).', 1;
        DECLARE @VatAmount BIGINT = CAST(ROUND(@TotalAmount * CAST(@VatPercent AS DECIMAL(5,2)) / 100, 0) AS BIGINT);
        SET @TotalAmount = @TotalAmount + @VatAmount;
        IF @ExpectedTotalAmount IS NOT NULL AND @ExpectedTotalAmount <> @TotalAmount
            THROW 50106, 'Prices or the applied tier changed. Preview and reconfirm payment.', 1;

        INSERT INTO dbo.INVOICE (BranchID, EmployeeID, MemberID, IssuedAt, TierDiscountPercent, DiscountAmount, VatPercent, VatAmount, TotalAmount, PaymentMethod)
        VALUES (@BranchID, @EmployeeID, @MemberID, @IssuedAt, @TierDiscountPercent, @DiscountAmount, @VatPercent, @VatAmount, @TotalAmount, @PaymentMethod);
        SET @InvoiceID = SCOPE_IDENTITY();

        INSERT INTO dbo.INVOICE_PRODUCT_LINE (InvoiceID, VariantID, Quantity, UnitPrice)
        SELECT @InvoiceID, VariantID, Quantity, UnitPrice FROM @lines;

        INSERT INTO dbo.PURCHASED_PACKAGE (InvoiceID, PackageID, TrainerID, PricePaid, StartDate, RemainingSessions)
        SELECT @InvoiceID, PackageID,
               CASE WHEN PackageType = 'PT' THEN TrainerID END,
               Price, StartDate,
               CASE WHEN PackageType = 'PT' THEN TotalSessions END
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
-- 5. LICH HEN PT (PT-02..PT-09)
-- =========================================================================

-- Dat lich (B8). Trigger kiem tra PT, lich, ca, han goi va tru 1 buoi; index chan trung lich (PT-03).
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
        SET @Now = ISNULL(@Now, GETDATE());

        IF NOT EXISTS (SELECT 1 FROM dbo.PURCHASED_PACKAGE pp JOIN dbo.INVOICE v ON v.InvoiceID = pp.InvoiceID
                       WHERE pp.PurchasedPackageID = @PurchasedPackageID AND v.MemberID = @MemberID)
            THROW 50110, 'The package does not belong to this member.', 1;

        IF EXISTS (SELECT 1 FROM dbo.WORK_SCHEDULE ws, dbo.TIME_SLOT t
                   WHERE ws.WorkScheduleID = @WorkScheduleID AND t.TimeSlotID = @TimeSlotID
                     AND CAST(ws.WorkDate AS DATETIME) + CAST(t.StartTime AS DATETIME) <= @Now)
            THROW 50111, 'The time slot has already started (PT-02).', 1;

        BEGIN TRANSACTION;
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

-- Huy lich (PT-06): Member / PT truoc gio bat dau; sau gio bat dau chi Receptionist (no-show) hoac System.
-- Trigger tra lai 1 buoi.
CREATE OR ALTER PROCEDURE dbo.sp_CancelPTAppointment
    @AppointmentID INT,
    @CancelledBy   VARCHAR(20),
    @Now           DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, GETDATE());
        BEGIN TRANSACTION;

        DECLARE @Status VARCHAR(20), @StartsAt DATETIME;
        SELECT @Status = a.Status, @StartsAt = CAST(ws.WorkDate AS DATETIME) + CAST(t.StartTime AS DATETIME)
        FROM dbo.PT_APPOINTMENT a WITH (UPDLOCK)
        JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = a.WorkScheduleID
        JOIN dbo.TIME_SLOT t      ON t.TimeSlotID = a.TimeSlotID
        WHERE a.AppointmentID = @AppointmentID;

        IF ISNULL(@Status, '') <> 'Booked'
            THROW 50112, 'Only a Booked appointment can be cancelled or completed (PT-05).', 1;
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

-- Xac nhan hoan thanh (C2, PT-07): chi PT cua buoi, sau khi khung gio ket thuc, 1 lan;
-- CommissionAmount = SessionCommission hien tai (snapshot).
CREATE OR ALTER PROCEDURE dbo.sp_CompletePTAppointment
    @AppointmentID INT,
    @TrainerID     INT,
    @Now           DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, GETDATE());
        BEGIN TRANSACTION;

        DECLARE @Status VARCHAR(20), @EndsAt DATETIME, @PT INT;
        SELECT @Status = a.Status, @PT = ws.EmployeeID,
               @EndsAt = CAST(ws.WorkDate AS DATETIME) + CAST(t.EndTime AS DATETIME)
        FROM dbo.PT_APPOINTMENT a WITH (UPDLOCK)
        JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = a.WorkScheduleID
        JOIN dbo.TIME_SLOT t      ON t.TimeSlotID = a.TimeSlotID
        WHERE a.AppointmentID = @AppointmentID;

        IF ISNULL(@Status, '') <> 'Booked'
            THROW 50112, 'Only a Booked appointment can be cancelled or completed (PT-05).', 1;
        IF @PT <> @TrainerID
            THROW 50114, 'Only the PT of the appointment can confirm completion (PT-07).', 1;
        IF @Now < @EndsAt
            THROW 50115, 'An appointment can be completed only after its time slot ends (PT-07).', 1;

        UPDATE a
           SET Status = 'Completed', CommissionAmount = e.SessionCommission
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

-- Doi PT cua goi (D2, PT-10): huy lich Booked voi PT cu (System), tra buoi, roi gan PT moi.
CREATE OR ALTER PROCEDURE dbo.sp_ChangePackageTrainer
    @PurchasedPackageID INT,
    @NewTrainerID       INT,
    @Now                DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, GETDATE());
        BEGIN TRANSACTION;

        UPDATE a
           SET Status = 'Cancelled', CancelledBy = 'System', CancelledAt = @Now
        FROM dbo.PT_APPOINTMENT a
        JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = a.WorkScheduleID
        WHERE a.PurchasedPackageID = @PurchasedPackageID AND a.Status = 'Booked'
          AND ws.EmployeeID <> @NewTrainerID;

        UPDATE dbo.PURCHASED_PACKAGE SET TrainerID = @NewTrainerID
        WHERE PurchasedPackageID = @PurchasedPackageID;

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

-- Dieu chuyen ngay D (E4, ASG-04): huy lich hen Booked va lich lam tu ngay D, dong phan cong cu (EndDate = D),
-- mo phan cong moi (StartDate = D). Goi PT dang dung: service goi sp_ChangePackageTrainer TRUOC neu khong giu PT.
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
        SET @Now = ISNULL(@Now, GETDATE());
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

-- Nghi viec (E8, EMP-03, EMP-04): huy lich hen Booked va lich lam tu TerminationDate, chuyen goi PT dang dung
-- (EndDate >= TerminationDate) sang @ReassignTrainerID, dong phan cong, khoa tai khoan, Status = Left.
CREATE OR ALTER PROCEDURE dbo.sp_EmployeeLeave
    @EmployeeID        INT,
    @TerminationDate   DATE,
    @ReassignTrainerID INT = NULL,
    @Now               DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @Now = ISNULL(@Now, GETDATE());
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

        -- Goi PT con dung duoc cua PT nay
        DECLARE @active TABLE (PurchasedPackageID INT PRIMARY KEY);
        INSERT INTO @active (PurchasedPackageID)
        SELECT x.PurchasedPackageID FROM dbo.vw_PurchasedPackage x
        WHERE x.TrainerID = @EmployeeID AND x.EndDate >= @TerminationDate;

        IF EXISTS (SELECT 1 FROM @active)
        BEGIN
            IF @ReassignTrainerID IS NULL OR @ReassignTrainerID = @EmployeeID
                THROW 50121, 'Active PT packages of a leaving PT must be reassigned to another PT (EMP-04).', 1;

            DECLARE @pp INT = (SELECT MIN(PurchasedPackageID) FROM @active);
            WHILE @pp IS NOT NULL
            BEGIN
                EXEC dbo.sp_ChangePackageTrainer @PurchasedPackageID = @pp, @NewTrainerID = @ReassignTrainerID, @Now = @Now;
                SET @pp = (SELECT MIN(PurchasedPackageID) FROM @active WHERE PurchasedPackageID > @pp);
            END
        END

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
        SET @Now = ISNULL(@Now, GETDATE());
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
