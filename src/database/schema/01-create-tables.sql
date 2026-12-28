-- =========================================================================
-- FITLife | schema/01-create-tables.sql
-- 27 bang, 34 khoa ngoai theo FITLife Conceptual and Logical Design v1.2 (Table 25 Relational Schema,
-- Table 26 Integrity Constraints). Chay lai nhieu lan duoc (DROP truoc, CREATE sau).
-- CANH BAO: chay lai se XOA toan bo bang, view, function, procedure va du lieu trong schema dbo.
-- Luu file UTF-8; neu chay bang sqlcmd thi them: -f 65001
--
-- Quy uoc vat ly (tai lieu logical khong quy dinh kieu du lieu):
--  * Khoa chinh INT IDENTITY; tien VND la BIGINT (INV-08: khong co phan thap phan).
--  * BRANCH_ASSIGNMENT la khoang nua mo [StartDate, EndDate): khi dieu chuyen ngay D, phan cong cu
--    co EndDate = D va phan cong moi co StartDate = D (ASG-01); phan cong "phu" ngay d khi
--    StartDate <= d AND (EndDate IS NULL OR d < EndDate).
--  * IsOnSale la BIT (1 = dang ban).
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

-- ---------- Reset: xoa TOAN BO doi tuong trong schema dbo cua FITLifeDB ----------
-- Khong drop theo danh sach ten: neu bang/view tung bi doi ten hoac bo di, ban cu van con
-- va FK cua no se chan viec drop. Thu tu: procedure, function, view, FK, bang (trigger mat theo bang).
DECLARE @sql NVARCHAR(MAX);

SET @sql = N'';
SELECT @sql += N'DROP PROCEDURE dbo.' + QUOTENAME(name) + N';' + CHAR(10)
FROM sys.procedures WHERE schema_id = SCHEMA_ID('dbo');
EXEC sys.sp_executesql @sql;

SET @sql = N'';
SELECT @sql += N'DROP FUNCTION dbo.' + QUOTENAME(name) + N';' + CHAR(10)
FROM sys.objects WHERE schema_id = SCHEMA_ID('dbo') AND type IN ('FN', 'IF', 'TF');
EXEC sys.sp_executesql @sql;

SET @sql = N'';
SELECT @sql += N'DROP VIEW dbo.' + QUOTENAME(name) + N';' + CHAR(10)
FROM sys.views WHERE schema_id = SCHEMA_ID('dbo');
EXEC sys.sp_executesql @sql;

SET @sql = N'';
SELECT @sql += N'ALTER TABLE dbo.' + QUOTENAME(OBJECT_NAME(parent_object_id))
             + N' DROP CONSTRAINT ' + QUOTENAME(name) + N';' + CHAR(10)
FROM sys.foreign_keys WHERE schema_id = SCHEMA_ID('dbo');
EXEC sys.sp_executesql @sql;

SET @sql = N'';
SELECT @sql += N'DROP TABLE dbo.' + QUOTENAME(name) + N';' + CHAR(10)
FROM sys.tables WHERE schema_id = SCHEMA_ID('dbo');
EXEC sys.sp_executesql @sql;
GO

-- =========================================================================
-- PHAN 1: CHI NHANH, TIEN ICH, KHUNG GIO
-- =========================================================================

CREATE TABLE dbo.BRANCH (
    BranchID    INT           IDENTITY(1,1) NOT NULL,
    BranchName  NVARCHAR(100) NOT NULL,
    PhoneNumber VARCHAR(15)   NOT NULL,
    Address     NVARCHAR(255) NOT NULL,
    OpenTime    TIME(0)       NOT NULL,
    CloseTime   TIME(0)       NOT NULL,
    MaxCapacity INT           NOT NULL,
    CONSTRAINT PK_Branch          PRIMARY KEY (BranchID),
    CONSTRAINT UQ_Branch_Name     UNIQUE (BranchName),
    CONSTRAINT UQ_Branch_Phone    UNIQUE (PhoneNumber),
    CONSTRAINT UQ_Branch_Address  UNIQUE (Address),
    CONSTRAINT CK_Branch_Time     CHECK (OpenTime < CloseTime),   -- BRA-01
    CONSTRAINT CK_Branch_Capacity CHECK (MaxCapacity > 0)         -- BRA-02
);
GO

-- Danh sach tien ich dung chung: tien ich co the ton tai ma khong thuoc chi nhanh nao (BRA-04)
CREATE TABLE dbo.AMENITY (
    AmenityID   INT           IDENTITY(1,1) NOT NULL,
    AmenityName NVARCHAR(100) NOT NULL,
    Description NVARCHAR(255) NULL,
    CONSTRAINT PK_Amenity      PRIMARY KEY (AmenityID),
    CONSTRAINT UQ_Amenity_Name UNIQUE (AmenityName)
);

CREATE TABLE dbo.BRANCH_AMENITY (
    BranchID  INT NOT NULL,
    AmenityID INT NOT NULL,
    CONSTRAINT PK_BranchAmenity PRIMARY KEY (BranchID, AmenityID),
    CONSTRAINT FK_BAM_Branch    FOREIGN KEY (BranchID)  REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT FK_BAM_Amenity   FOREIGN KEY (AmenityID) REFERENCES dbo.AMENITY(AmenityID)
);
GO
CREATE NONCLUSTERED INDEX IX_BAM_Amenity ON dbo.BRANCH_AMENITY(AmenityID);
GO

-- Khung gio co dinh 1 tieng trong ngay (OCC-01); khong chong lan: trigger TR_TimeSlot_Guard
CREATE TABLE dbo.TIME_SLOT (
    TimeSlotID INT     IDENTITY(1,1) NOT NULL,
    StartTime  TIME(0) NOT NULL,
    EndTime    TIME(0) NOT NULL,
    CONSTRAINT PK_TimeSlot       PRIMARY KEY (TimeSlotID),
    CONSTRAINT UQ_TimeSlot_Start UNIQUE (StartTime),
    CONSTRAINT CK_TimeSlot_Time  CHECK (StartTime < EndTime),
    CONSTRAINT CK_TimeSlot_1Hour CHECK (DATEDIFF(MINUTE, StartTime, EndTime) = 60)
);
GO

-- =========================================================================
-- PHAN 2: TAI KHOAN, HOI VIEN, NHAN VIEN
-- =========================================================================

CREATE TABLE dbo.ACCOUNT (
    AccountID    INT          IDENTITY(1,1) NOT NULL,
    Email        VARCHAR(100) NOT NULL,
    PasswordHash VARCHAR(255) NOT NULL,
    Role         VARCHAR(20)  NOT NULL,
    CreatedAt    DATETIME     NOT NULL CONSTRAINT DF_Account_CreatedAt DEFAULT DATEADD(HOUR, 7, GETUTCDATE()),
    Status       VARCHAR(20)  NOT NULL CONSTRAINT DF_Account_Status DEFAULT 'Active',
    CONSTRAINT PK_Account        PRIMARY KEY (AccountID),
    CONSTRAINT UQ_Account_Email  UNIQUE (Email),                                                           -- ACC-01
    CONSTRAINT CK_Account_Role   CHECK (Role IN ('Member','Receptionist','PT','Instructor','BranchManager','Admin')),   -- ACC-03
    CONSTRAINT CK_Account_Status CHECK (Status IN ('Active','Disabled'))                                   -- ACC-08
);
GO

CREATE TABLE dbo.MEMBER_TIER (
    TierID          INT          IDENTITY(1,1) NOT NULL,
    TierName        NVARCHAR(50) NOT NULL,
    TierRank        INT          NOT NULL,
    MinYearlyPoints INT          NOT NULL,
    DiscountPercent INT          NOT NULL,
    CONSTRAINT PK_MemberTier          PRIMARY KEY (TierID),
    CONSTRAINT UQ_MemberTier_Name     UNIQUE (TierName),
    CONSTRAINT UQ_MemberTier_Rank     UNIQUE (TierRank),
    CONSTRAINT UQ_MemberTier_Points   UNIQUE (MinYearlyPoints),
    CONSTRAINT CK_MemberTier_Points   CHECK (MinYearlyPoints >= 0),
    CONSTRAINT CK_MemberTier_Discount CHECK (DiscountPercent BETWEEN 0 AND 100)
);
GO

-- Email cua hoi vien nam o ACCOUNT. LoyaltyPoints, PointsYear la gia tri luu co chu dich (Section 4.4, LOY-04)
CREATE TABLE dbo.MEMBER (
    MemberID       INT           IDENTITY(1,1) NOT NULL,
    FullName       NVARCHAR(100) NOT NULL,
    PhoneNumber    VARCHAR(15)   NOT NULL,
    NationalID     VARCHAR(20)   NOT NULL,
    Gender         VARCHAR(10)   NOT NULL,
    DateOfBirth    DATE          NOT NULL,
    RegisteredDate DATE          NOT NULL CONSTRAINT DF_Member_RegisteredDate DEFAULT CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE),
    LoyaltyPoints  INT           NOT NULL CONSTRAINT DF_Member_Points DEFAULT 0,
    PointsYear     SMALLINT      NOT NULL CONSTRAINT DF_Member_PointsYear DEFAULT YEAR(DATEADD(HOUR, 7, GETUTCDATE())),
    TierID         INT           NOT NULL,
    AccountID      INT           NOT NULL,
    CONSTRAINT PK_Member            PRIMARY KEY (MemberID),
    CONSTRAINT UQ_Member_Phone      UNIQUE (PhoneNumber),     -- ACC-05
    CONSTRAINT UQ_Member_NationalID UNIQUE (NationalID),      -- ACC-05
    CONSTRAINT UQ_Member_Account    UNIQUE (AccountID),       -- 1:1 voi ACCOUNT
    CONSTRAINT FK_Member_Tier       FOREIGN KEY (TierID)    REFERENCES dbo.MEMBER_TIER(TierID),
    CONSTRAINT FK_Member_Account    FOREIGN KEY (AccountID) REFERENCES dbo.ACCOUNT(AccountID),
    CONSTRAINT CK_Member_Gender     CHECK (Gender IN ('Male','Female')),
    CONSTRAINT CK_Member_Points     CHECK (LoyaltyPoints >= 0),
    CONSTRAINT CK_Member_PointsYear CHECK (PointsYear BETWEEN 2000 AND 9999)
);
GO
CREATE NONCLUSTERED INDEX IX_Member_Tier ON dbo.MEMBER(TierID);
GO

CREATE TABLE dbo.EMPLOYEE (
    EmployeeID        INT           IDENTITY(1,1) NOT NULL,
    FullName          NVARCHAR(100) NOT NULL,
    PhoneNumber       VARCHAR(15)   NOT NULL,
    Role              VARCHAR(20)   NOT NULL,
    BaseSalary        BIGINT        NULL,
    SessionCommission BIGINT        NULL,      -- VND / buoi PT hoan thanh, chi cho PT
    HireDate          DATE          NOT NULL,
    Status            VARCHAR(20)   NOT NULL CONSTRAINT DF_Employee_Status DEFAULT 'Working',
    TerminationDate   DATE          NULL,
    AccountID         INT           NOT NULL,
    CONSTRAINT PK_Employee             PRIMARY KEY (EmployeeID),
    CONSTRAINT UQ_Employee_Phone       UNIQUE (PhoneNumber),   -- ACC-05
    CONSTRAINT UQ_Employee_Account     UNIQUE (AccountID),     -- 1:1 voi ACCOUNT
    CONSTRAINT FK_Employee_Account     FOREIGN KEY (AccountID) REFERENCES dbo.ACCOUNT(AccountID),
    CONSTRAINT CK_Employee_Role        CHECK (Role IN ('Admin','BranchManager','PT','Instructor','Receptionist')),   -- EMP-01
    CONSTRAINT CK_Employee_Status      CHECK (Status IN ('Working','Left')),
    CONSTRAINT CK_Employee_BaseSalary  CHECK (BaseSalary IS NULL OR BaseSalary > 0),                    -- EMP-02
    CONSTRAINT CK_Employee_Commission  CHECK (                                                          -- EMP-02
        (Role = 'PT'  AND SessionCommission IS NOT NULL AND SessionCommission >= 0)
     OR (Role <> 'PT' AND SessionCommission IS NULL)),
    CONSTRAINT CK_Employee_Termination CHECK (                                                          -- EMP-03
        (Status = 'Left'    AND TerminationDate IS NOT NULL AND TerminationDate >= HireDate)
     OR (Status = 'Working' AND TerminationDate IS NULL))
);
GO

-- =========================================================================
-- PHAN 3: PHAN CONG CHI NHANH, CA LAM, LICH LAM
-- =========================================================================

CREATE TABLE dbo.BRANCH_ASSIGNMENT (
    BranchAssignmentID INT  IDENTITY(1,1) NOT NULL,
    EmployeeID         INT  NOT NULL,
    BranchID           INT  NOT NULL,
    StartDate          DATE NOT NULL,
    EndDate            DATE NULL,           -- NULL = dang hieu luc; ngay ket thuc KHONG tinh (nua mo)
    CONSTRAINT PK_BranchAssignment  PRIMARY KEY (BranchAssignmentID),
    CONSTRAINT UQ_BA_Employee_Start UNIQUE (EmployeeID, StartDate),                 -- ASG-01
    CONSTRAINT FK_BA_Employee       FOREIGN KEY (EmployeeID) REFERENCES dbo.EMPLOYEE(EmployeeID),
    CONSTRAINT FK_BA_Branch         FOREIGN KEY (BranchID)   REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT CK_BA_Date           CHECK (EndDate IS NULL OR EndDate > StartDate)  -- ASG-01
);
GO
-- Moi nhan vien co toi da 1 phan cong dang hieu luc (ASG-01); khong chong lan: trigger
CREATE UNIQUE NONCLUSTERED INDEX UQ_BA_Active ON dbo.BRANCH_ASSIGNMENT(EmployeeID) WHERE EndDate IS NULL;
CREATE NONCLUSTERED INDEX IX_BA_Branch ON dbo.BRANCH_ASSIGNMENT(BranchID, EndDate) INCLUDE (EmployeeID, StartDate);
GO

-- Mau ca lam, vd Morning 06:00-12:00 (ASG-02); khong chong lan, moc gio trung moc khung gio: trigger
CREATE TABLE dbo.WORK_SHIFT (
    ShiftID   INT          IDENTITY(1,1) NOT NULL,
    ShiftName NVARCHAR(50) NOT NULL,
    StartTime TIME(0)      NOT NULL,
    EndTime   TIME(0)      NOT NULL,
    CONSTRAINT PK_WorkShift      PRIMARY KEY (ShiftID),
    CONSTRAINT UQ_WorkShift_Name UNIQUE (ShiftName),
    CONSTRAINT CK_WorkShift_Time CHECK (StartTime < EndTime)
);
GO

-- Mot ca cua mot nhan vien trong mot ngay. Chi nhanh = chi nhanh cua phan cong phu WorkDate (ASG-03)
CREATE TABLE dbo.WORK_SCHEDULE (
    WorkScheduleID INT         IDENTITY(1,1) NOT NULL,
    EmployeeID     INT         NOT NULL,
    ShiftID        INT         NOT NULL,
    WorkDate       DATE        NOT NULL,
    Status         VARCHAR(20) NOT NULL CONSTRAINT DF_WS_Status DEFAULT 'Scheduled',
    CONSTRAINT PK_WorkSchedule PRIMARY KEY (WorkScheduleID),
    CONSTRAINT FK_WS_Employee  FOREIGN KEY (EmployeeID) REFERENCES dbo.EMPLOYEE(EmployeeID),
    CONSTRAINT FK_WS_Shift     FOREIGN KEY (ShiftID)    REFERENCES dbo.WORK_SHIFT(ShiftID),
    CONSTRAINT CK_WS_Status    CHECK (Status IN ('Scheduled','Cancelled'))
);
GO
CREATE UNIQUE NONCLUSTERED INDEX UQ_WS_Scheduled ON dbo.WORK_SCHEDULE(EmployeeID, WorkDate, ShiftID) WHERE Status = 'Scheduled';  -- ASG-03
CREATE NONCLUSTERED INDEX IX_WS_Employee_Date ON dbo.WORK_SCHEDULE(EmployeeID, WorkDate) INCLUDE (ShiftID, Status);
CREATE NONCLUSTERED INDEX IX_WS_Date ON dbo.WORK_SCHEDULE(WorkDate) INCLUDE (EmployeeID, ShiftID, Status);
CREATE NONCLUSTERED INDEX IX_WS_Shift ON dbo.WORK_SCHEDULE(ShiftID);
GO

-- =========================================================================
-- PHAN 4: GOI TAP, SAN PHAM, TON KHO
-- =========================================================================

CREATE TABLE dbo.PACKAGE (
    PackageID     INT           IDENTITY(1,1) NOT NULL,
    PackageName   NVARCHAR(100) NOT NULL,
    DurationDays  INT           NOT NULL,
    TotalSessions INT           NULL,
    PackageType   VARCHAR(10)   NOT NULL,
    Price         BIGINT        NOT NULL,
    IsOnSale      BIT           NOT NULL CONSTRAINT DF_Package_IsOnSale DEFAULT 1,
    ImageUrl      VARCHAR(255)  NULL,
    CONSTRAINT PK_Package          PRIMARY KEY (PackageID),
    CONSTRAINT CK_Package_Duration CHECK (DurationDays > 0),                        -- PKG-02
    CONSTRAINT CK_Package_Type     CHECK (PackageType IN ('Gym','GroupClass','PT','Spa')),
    CONSTRAINT CK_Package_Price    CHECK (Price > 0),
    CONSTRAINT CK_Package_Sessions CHECK (                                          -- PKG-02
        (PackageType IN ('PT','Spa')     AND TotalSessions IS NOT NULL AND TotalSessions > 0)
     OR (PackageType IN ('Gym','GroupClass') AND TotalSessions IS NULL))
);
GO

CREATE TABLE dbo.PRODUCT (
    ProductID   INT           IDENTITY(1,1) NOT NULL,
    ProductName NVARCHAR(100) NOT NULL,
    ProductType VARCHAR(20)   NOT NULL,
    Description NVARCHAR(500) NULL,
    CONSTRAINT PK_Product      PRIMARY KEY (ProductID),
    CONSTRAINT CK_Product_Type CHECK (ProductType IN ('WheyProtein','WaterBottle','YogaMat'))   -- PRD-01
);

-- UNIQUE trong SQL Server coi NULL = NULL, nen 2 bien the (Product, NULL, NULL, NULL) cung bi chan (PRD-04, dung y muon).
CREATE TABLE dbo.PRODUCT_VARIANT (
    VariantID INT          IDENTITY(1,1) NOT NULL,
    ProductID INT          NOT NULL,
    Size      VARCHAR(20)  NULL,
    Flavour   VARCHAR(50)  NULL,
    Colour    VARCHAR(20)  NULL,
    Price     BIGINT       NOT NULL,
    ImageUrl  VARCHAR(255) NULL,
    IsOnSale  BIT          NOT NULL CONSTRAINT DF_Variant_IsOnSale DEFAULT 1,
    CONSTRAINT PK_ProductVariant     PRIMARY KEY (VariantID),
    CONSTRAINT FK_Variant_Product    FOREIGN KEY (ProductID) REFERENCES dbo.PRODUCT(ProductID),
    CONSTRAINT UQ_Variant_Attributes UNIQUE (ProductID, Size, Flavour, Colour),
    CONSTRAINT CK_Variant_Price      CHECK (Price > 0)                                           -- PRD-03
);

-- Ton kho theo (chi nhanh, bien the) (STK-01). Khong luu tung giao dich kho (STK-03).
CREATE TABLE dbo.BRANCH_INVENTORY (
    BranchID        INT NOT NULL,
    VariantID       INT NOT NULL,
    QuantityOnHand  INT NOT NULL CONSTRAINT DF_Inventory_Quantity DEFAULT 0,
    MinimumQuantity INT NOT NULL CONSTRAINT DF_Inventory_Min DEFAULT 0,
    CONSTRAINT PK_BranchInventory    PRIMARY KEY (BranchID, VariantID),
    CONSTRAINT FK_Inventory_Branch   FOREIGN KEY (BranchID)  REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT FK_Inventory_Variant  FOREIGN KEY (VariantID) REFERENCES dbo.PRODUCT_VARIANT(VariantID),
    CONSTRAINT CK_Inventory_Quantity CHECK (QuantityOnHand >= 0),
    CONSTRAINT CK_Inventory_Min      CHECK (MinimumQuantity >= 0)
);
GO
CREATE NONCLUSTERED INDEX IX_Inventory_Variant ON dbo.BRANCH_INVENTORY(VariantID) INCLUDE (QuantityOnHand);
GO

-- =========================================================================
-- PHAN 5: HOA DON, GOI DA MUA, LICH HEN PT, CHECK-IN
-- =========================================================================

-- MemberID NULL = khach vang lai: chi mua san pham, TierDiscountPercent = 0, khong tich diem (INV-06).
-- Hoa don khong bao gio sua/xoa (INV-03): trigger TR_Invoice_Immutable.
CREATE TABLE dbo.INVOICE (
    InvoiceID           INT         IDENTITY(1,1) NOT NULL,
    BranchID            INT         NOT NULL,
    EmployeeID          INT         NOT NULL,
    MemberID            INT         NULL,
    IssuedAt            DATETIME    NOT NULL CONSTRAINT DF_Invoice_IssuedAt DEFAULT DATEADD(HOUR, 7, GETUTCDATE()),
    TierDiscountPercent INT         NOT NULL CONSTRAINT DF_Invoice_TierDiscount DEFAULT 0,
    DiscountAmount      BIGINT      NOT NULL CONSTRAINT DF_Invoice_Discount DEFAULT 0,
    TotalAmount         BIGINT      NOT NULL,
    PaymentMethod       VARCHAR(10) NOT NULL,
    CONSTRAINT PK_Invoice              PRIMARY KEY (InvoiceID),
    CONSTRAINT FK_Invoice_Branch       FOREIGN KEY (BranchID)   REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT FK_Invoice_Employee     FOREIGN KEY (EmployeeID) REFERENCES dbo.EMPLOYEE(EmployeeID),
    CONSTRAINT FK_Invoice_Member       FOREIGN KEY (MemberID)   REFERENCES dbo.MEMBER(MemberID),
    CONSTRAINT CK_Invoice_TierDiscount CHECK (TierDiscountPercent BETWEEN 0 AND 100),
    CONSTRAINT CK_Invoice_Discount     CHECK (DiscountAmount >= 0),
    CONSTRAINT CK_Invoice_Total        CHECK (TotalAmount >= 0),
    CONSTRAINT CK_Invoice_Method       CHECK (PaymentMethod IN ('Cash','VNPay','Card')),   -- INV-04
    CONSTRAINT CK_Invoice_Walkin       CHECK (MemberID IS NOT NULL OR TierDiscountPercent = 0)
);
GO
CREATE NONCLUSTERED INDEX IX_Invoice_Branch_Date ON dbo.INVOICE(BranchID, IssuedAt) INCLUDE (TotalAmount);   -- REV-01
CREATE NONCLUSTERED INDEX IX_Invoice_Member_Date ON dbo.INVOICE(MemberID, IssuedAt) INCLUDE (TotalAmount) WHERE MemberID IS NOT NULL;
CREATE NONCLUSTERED INDEX IX_Invoice_Employee    ON dbo.INVOICE(EmployeeID);
GO

-- Mot bien the toi da 1 dong / hoa don (INV-07): khoa chinh (InvoiceID, VariantID)
CREATE TABLE dbo.INVOICE_PRODUCT_LINE (
    InvoiceID INT    NOT NULL,
    VariantID INT    NOT NULL,
    Quantity  INT    NOT NULL,
    UnitPrice BIGINT NOT NULL,     -- snapshot (PRC-02)
    CONSTRAINT PK_InvoiceProductLine PRIMARY KEY (InvoiceID, VariantID),
    CONSTRAINT FK_IPL_Invoice        FOREIGN KEY (InvoiceID) REFERENCES dbo.INVOICE(InvoiceID),
    CONSTRAINT FK_IPL_Variant        FOREIGN KEY (VariantID) REFERENCES dbo.PRODUCT_VARIANT(VariantID),
    CONSTRAINT CK_IPL_Quantity       CHECK (Quantity > 0),
    CONSTRAINT CK_IPL_UnitPrice      CHECK (UnitPrice >= 0)
);
GO
CREATE NONCLUSTERED INDEX IX_IPL_Variant ON dbo.INVOICE_PRODUCT_LINE(VariantID) INCLUDE (Quantity, UnitPrice);
GO

-- Chu goi = INVOICE.MemberID (khong luu MemberID). Goi kich hoat ngay mua: [StartDate] = ngay INVOICE.IssuedAt,
-- [EndDate] = [StartDate] + DurationDays - 1, ca hai khong luu (PKG-04). Goi PT khong gan PT (PKG-07).
-- RemainingSessions chi co o goi PT va Spa, PlanURL chi o goi PT (PKG-05, PLN-01): trigger TR_PurchasedPackage_Rules.
CREATE TABLE dbo.PURCHASED_PACKAGE (
    PurchasedPackageID INT          IDENTITY(1,1) NOT NULL,
    InvoiceID          INT          NOT NULL,
    PackageID          INT          NOT NULL,
    PricePaid          BIGINT       NOT NULL,     -- snapshot (PRC-02)
    RemainingSessions  INT          NULL,
    PlanURL            VARCHAR(255) NULL,         -- storage key cua file giao an PDF (PLN-01)
    CONSTRAINT PK_PurchasedPackage PRIMARY KEY (PurchasedPackageID),
    CONSTRAINT FK_PP_Invoice       FOREIGN KEY (InvoiceID) REFERENCES dbo.INVOICE(InvoiceID),
    CONSTRAINT FK_PP_Package       FOREIGN KEY (PackageID) REFERENCES dbo.PACKAGE(PackageID),
    CONSTRAINT CK_PP_PricePaid     CHECK (PricePaid >= 0),
    CONSTRAINT CK_PP_Remaining     CHECK (RemainingSessions IS NULL OR RemainingSessions >= 0)
);
GO
CREATE NONCLUSTERED INDEX IX_PP_Invoice ON dbo.PURCHASED_PACKAGE(InvoiceID);
CREATE NONCLUSTERED INDEX IX_PP_Package ON dbo.PURCHASED_PACKAGE(PackageID);
GO

-- Ngay, gio bat dau, chi nhanh cua buoi tap khong luu: lay tu WorkScheduleID va TimeSlotID (Section 4.6)
CREATE TABLE dbo.PT_APPOINTMENT (
    AppointmentID      INT         IDENTITY(1,1) NOT NULL,
    PurchasedPackageID INT         NOT NULL,
    WorkScheduleID     INT         NOT NULL,
    TimeSlotID         INT         NOT NULL,
    Status             VARCHAR(20) NOT NULL CONSTRAINT DF_Appointment_Status DEFAULT 'Booked',
    Rating             TINYINT     NULL,
    CancelledBy        VARCHAR(20) NULL,
    CancelledAt        DATETIME    NULL,
    CommissionAmount   BIGINT      NULL,     -- snapshot tu EMPLOYEE.SessionCommission luc hoan thanh (PT-07)
    Note               NVARCHAR(1000) NULL,  -- ghi chu cua PT khi hoan thanh, khong sua duoc (PT-07)
    CONSTRAINT PK_PTAppointment     PRIMARY KEY (AppointmentID),
    CONSTRAINT FK_PTAP_Package      FOREIGN KEY (PurchasedPackageID) REFERENCES dbo.PURCHASED_PACKAGE(PurchasedPackageID),
    CONSTRAINT FK_PTAP_WorkSchedule FOREIGN KEY (WorkScheduleID)     REFERENCES dbo.WORK_SCHEDULE(WorkScheduleID),
    CONSTRAINT FK_PTAP_TimeSlot     FOREIGN KEY (TimeSlotID)         REFERENCES dbo.TIME_SLOT(TimeSlotID),
    CONSTRAINT CK_PTAP_Status       CHECK (Status IN ('Booked','Completed','Cancelled','NoShow')),   -- PT-05
    CONSTRAINT CK_PTAP_CancelledBy  CHECK (CancelledBy IN ('Member','PT','Receptionist','System')),  -- PT-06
    CONSTRAINT CK_PTAP_Rating       CHECK (Rating IS NULL OR (Rating BETWEEN 1 AND 5 AND Status = 'Completed')),   -- PT-09
    CONSTRAINT CK_PTAP_Cancel       CHECK (
        (Status = 'Cancelled'  AND CancelledBy IS NOT NULL AND CancelledAt IS NOT NULL)
     OR (Status <> 'Cancelled' AND CancelledBy IS NULL     AND CancelledAt IS NULL)),
    CONSTRAINT CK_PTAP_Commission   CHECK (
        (Status = 'Completed'  AND CommissionAmount IS NOT NULL AND CommissionAmount >= 0)
     OR (Status <> 'Completed' AND CommissionAmount IS NULL)),
    CONSTRAINT CK_PTAP_Note         CHECK (Note IS NULL OR Status = 'Completed')
);
GO
-- Mot PT khong co 2 lich hen chua huy (Booked, Completed, NoShow) trong cung lich lam + khung gio (PT-03)
CREATE UNIQUE NONCLUSTERED INDEX UQ_PTAP_Slot ON dbo.PT_APPOINTMENT(WorkScheduleID, TimeSlotID) WHERE Status <> 'Cancelled';
CREATE NONCLUSTERED INDEX IX_PTAP_Package  ON dbo.PT_APPOINTMENT(PurchasedPackageID) INCLUDE (Status);
CREATE NONCLUSTERED INDEX IX_PTAP_TimeSlot ON dbo.PT_APPOINTMENT(TimeSlotID);
GO

CREATE TABLE dbo.CHECK_IN (
    CheckInID    INT      IDENTITY(1,1) NOT NULL,
    MemberID     INT      NOT NULL,
    BranchID     INT      NOT NULL,
    CheckInTime  DATETIME NOT NULL CONSTRAINT DF_CheckIn_In DEFAULT DATEADD(HOUR, 7, GETUTCDATE()),
    CheckOutTime DATETIME NULL,
    CONSTRAINT PK_CheckIn        PRIMARY KEY (CheckInID),
    CONSTRAINT FK_CheckIn_Member FOREIGN KEY (MemberID) REFERENCES dbo.MEMBER(MemberID),
    CONSTRAINT FK_CheckIn_Branch FOREIGN KEY (BranchID) REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT CK_CheckIn_Time   CHECK (CheckOutTime IS NULL OR CheckOutTime > CheckInTime)
);
GO
-- Moi hoi vien chi co toi da 1 luot check-in dang mo (CHK-04)
CREATE UNIQUE NONCLUSTERED INDEX UQ_CheckIn_Open ON dbo.CHECK_IN(MemberID) WHERE CheckOutTime IS NULL;
CREATE NONCLUSTERED INDEX IX_CheckIn_Branch_Time ON dbo.CHECK_IN(BranchID, CheckInTime) INCLUDE (CheckOutTime, MemberID);   -- A1, D9, D10, G2
CREATE NONCLUSTERED INDEX IX_CheckIn_Member_Time ON dbo.CHECK_IN(MemberID, CheckInTime);                                     -- D3, D12
GO

-- =========================================================================
-- PHAN 6: YEU CAU DAT PT, LOP NHOM
-- =========================================================================

-- Yeu cau dat PT khi khong con PT trong (REQ-01). BranchID NULL = moi chi nhanh. Het han (khung gio da bat dau)
-- la dan xuat, khong luu (REQ-06).
CREATE TABLE dbo.BOOKING_REQUEST (
    RequestID          INT         IDENTITY(1,1) NOT NULL,
    PurchasedPackageID INT         NOT NULL,
    TimeSlotID         INT         NOT NULL,
    BranchID           INT         NULL,
    RequestedDate      DATE        NOT NULL,
    CreatedAt          DATETIME    NOT NULL CONSTRAINT DF_BR_CreatedAt DEFAULT DATEADD(HOUR, 7, GETUTCDATE()),
    Status             VARCHAR(10) NOT NULL CONSTRAINT DF_BR_Status DEFAULT 'Pending',
    CONSTRAINT PK_BookingRequest PRIMARY KEY (RequestID),
    CONSTRAINT FK_BR_Package     FOREIGN KEY (PurchasedPackageID) REFERENCES dbo.PURCHASED_PACKAGE(PurchasedPackageID),
    CONSTRAINT FK_BR_TimeSlot    FOREIGN KEY (TimeSlotID)         REFERENCES dbo.TIME_SLOT(TimeSlotID),
    CONSTRAINT FK_BR_Branch      FOREIGN KEY (BranchID)           REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT CK_BR_Status      CHECK (Status IN ('Pending','Closed'))   -- REQ-06
);
GO
CREATE UNIQUE NONCLUSTERED INDEX UQ_BR_Pending ON dbo.BOOKING_REQUEST(PurchasedPackageID, RequestedDate, TimeSlotID) WHERE Status = 'Pending';   -- REQ-04
CREATE NONCLUSTERED INDEX IX_BR_Slot ON dbo.BOOKING_REQUEST(RequestedDate, TimeSlotID) INCLUDE (BranchID, PurchasedPackageID) WHERE Status = 'Pending';   -- REQ-05
CREATE NONCLUSTERED INDEX IX_BR_TimeSlot ON dbo.BOOKING_REQUEST(TimeSlotID);
CREATE NONCLUSTERED INDEX IX_BR_Branch ON dbo.BOOKING_REQUEST(BranchID) WHERE BranchID IS NOT NULL;
GO

CREATE TABLE dbo.GROUP_CLASS_CATEGORY (
    GroupClassCategoryID INT          IDENTITY(1,1) NOT NULL,
    CategoryName         NVARCHAR(50) NOT NULL,
    CONSTRAINT PK_GroupClassCategory PRIMARY KEY (GroupClassCategoryID),
    CONSTRAINT UQ_GCC_Name           UNIQUE (CategoryName)   -- GRP-01
);

-- FK chan xoa danh muc co lop va lop co buoi (GRP-02)
CREATE TABLE dbo.GROUP_CLASS (
    GroupClassID         INT           IDENTITY(1,1) NOT NULL,
    ClassName            NVARCHAR(100) NOT NULL,
    GroupClassCategoryID INT           NOT NULL,
    CONSTRAINT PK_GroupClass   PRIMARY KEY (GroupClassID),
    CONSTRAINT UQ_GC_Name      UNIQUE (ClassName),   -- GRP-01
    CONSTRAINT FK_GC_Category  FOREIGN KEY (GroupClassCategoryID) REFERENCES dbo.GROUP_CLASS_CATEGORY(GroupClassCategoryID)
);
GO
CREATE NONCLUSTERED INDEX IX_GC_Category ON dbo.GROUP_CLASS(GroupClassCategoryID);
GO

-- Chi nhanh cua buoi = chi nhanh cua phan cong cua Instructor phu SessionDate, khong luu (GRP-03)
CREATE TABLE dbo.GROUP_SESSION (
    GroupSessionID INT         IDENTITY(1,1) NOT NULL,
    SessionDate    DATE        NOT NULL,
    GroupClassID   INT         NOT NULL,
    EmployeeID     INT         NOT NULL,
    TimeSlotID     INT         NOT NULL,
    Capacity       INT         NOT NULL,
    Status         VARCHAR(20) NOT NULL CONSTRAINT DF_GS_Status DEFAULT 'Scheduled',
    CONSTRAINT PK_GroupSession PRIMARY KEY (GroupSessionID),
    CONSTRAINT FK_GS_Class     FOREIGN KEY (GroupClassID) REFERENCES dbo.GROUP_CLASS(GroupClassID),
    CONSTRAINT FK_GS_Employee  FOREIGN KEY (EmployeeID)   REFERENCES dbo.EMPLOYEE(EmployeeID),
    CONSTRAINT FK_GS_TimeSlot  FOREIGN KEY (TimeSlotID)   REFERENCES dbo.TIME_SLOT(TimeSlotID),
    CONSTRAINT CK_GS_Capacity  CHECK (Capacity > 0),                                       -- GRP-05
    CONSTRAINT CK_GS_Status    CHECK (Status IN ('Scheduled','Cancelled','Completed'))     -- GRP-06
);
GO
CREATE UNIQUE NONCLUSTERED INDEX UQ_GS_Instructor ON dbo.GROUP_SESSION(EmployeeID, SessionDate, TimeSlotID) WHERE Status <> 'Cancelled';   -- GRP-04
CREATE NONCLUSTERED INDEX IX_GS_Date ON dbo.GROUP_SESSION(SessionDate, TimeSlotID) INCLUDE (GroupClassID, EmployeeID, Capacity, Status);
CREATE NONCLUSTERED INDEX IX_GS_Class ON dbo.GROUP_SESSION(GroupClassID);
CREATE NONCLUSTERED INDEX IX_GS_TimeSlot ON dbo.GROUP_SESSION(TimeSlotID);
GO

-- Dang ky buoi nhom bang goi GroupClass; dang ky lai cung buoi = dua dong cu ve Registered (GRP-11)
CREATE TABLE dbo.GROUP_PARTICIPATION (
    GroupSessionID     INT         NOT NULL,
    PurchasedPackageID INT         NOT NULL,
    Status             VARCHAR(20) NOT NULL CONSTRAINT DF_GP_Status DEFAULT 'Registered',
    CONSTRAINT PK_GroupParticipation PRIMARY KEY (GroupSessionID, PurchasedPackageID),
    CONSTRAINT FK_GP_Session         FOREIGN KEY (GroupSessionID)     REFERENCES dbo.GROUP_SESSION(GroupSessionID),
    CONSTRAINT FK_GP_Package         FOREIGN KEY (PurchasedPackageID) REFERENCES dbo.PURCHASED_PACKAGE(PurchasedPackageID),
    CONSTRAINT CK_GP_Status          CHECK (Status IN ('Registered','Cancelled'))
);
GO
CREATE NONCLUSTERED INDEX IX_GP_Package ON dbo.GROUP_PARTICIPATION(PurchasedPackageID) INCLUDE (Status);
GO

-- =========================================================================
-- PHAN 7: CHI SO CO THE, THU VIEN BAI TAP
-- =========================================================================

-- Thuc the yeu (MemberID, MeasureDate): toi da 1 lan do / ngay (BOD-02). [BMI] khong luu (BOD-04).
-- Don vi: Weight, MuscleMass kg; Height, WaistSize cm.
CREATE TABLE dbo.BODY_MEASUREMENT (
    MemberID       INT          NOT NULL,
    MeasureDate    DATE         NOT NULL,
    Weight         DECIMAL(5,2) NOT NULL,
    Height         DECIMAL(5,2) NOT NULL,
    WaistSize      DECIMAL(5,2) NULL,
    BodyFatPercent DECIMAL(5,2) NULL,
    MuscleMass     DECIMAL(5,2) NULL,
    CONSTRAINT PK_BodyMeasurement PRIMARY KEY (MemberID, MeasureDate),
    CONSTRAINT FK_BM_Member       FOREIGN KEY (MemberID) REFERENCES dbo.MEMBER(MemberID),
    CONSTRAINT CK_BM_Date         CHECK (MeasureDate <= CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE)),          -- BOD-02
    CONSTRAINT CK_BM_Weight       CHECK (Weight > 0 AND Height > 0),                       -- BOD-03
    CONSTRAINT CK_BM_Waist        CHECK (WaistSize IS NULL OR WaistSize > 0),
    CONSTRAINT CK_BM_Muscle       CHECK (MuscleMass IS NULL OR (MuscleMass > 0 AND MuscleMass < Weight)),
    CONSTRAINT CK_BM_BodyFat      CHECK (BodyFatPercent IS NULL OR BodyFatPercent BETWEEN 0 AND 100)
);
GO

-- Danh sach tham chieu doc lap, khong co khoa ngoai (EXE-03)
CREATE TABLE dbo.EXERCISE (
    ExerciseID   INT           IDENTITY(1,1) NOT NULL,
    ExerciseName NVARCHAR(100) NOT NULL,
    Category     VARCHAR(20)   NOT NULL,
    Level        VARCHAR(20)   NOT NULL,
    Description  NVARCHAR(1000) NULL,
    CONSTRAINT PK_Exercise          PRIMARY KEY (ExerciseID),
    CONSTRAINT UQ_Exercise_Name     UNIQUE (ExerciseName),                                              -- EXE-01
    CONSTRAINT CK_Exercise_Category CHECK (Category IN ('Gym','Yoga','Cardio','Stretching')),           -- EXE-02
    CONSTRAINT CK_Exercise_Level    CHECK (Level IN ('Beginner','Intermediate','Advanced'))
);
GO
