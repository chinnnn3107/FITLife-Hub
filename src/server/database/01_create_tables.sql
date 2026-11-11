-- =========================================================================
-- FITLife | 01_create_tables.sql
-- 30 bang cua Master Logical Schema. Chay lai nhieu lan duoc (DROP truoc, CREATE sau).
-- CANH BAO: chay lai se XOA toan bo du lieu.
-- Luu file UTF-8; neu chay bang sqlcmd thi them: -f 65001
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

-- ---------- Reset: indexed view (SCHEMABINDING) phai drop truoc bang ----------
DROP VIEW IF EXISTS dbo.vw_PT_BookedSlots;
DROP VIEW IF EXISTS dbo.vw_Member_PTSchedule;
DROP VIEW IF EXISTS dbo.vw_YogaCoach_TeachSchedule;
DROP VIEW IF EXISTS dbo.vw_Member_YogaRegistration;
-- View/function thuong (khong SCHEMABINDING) cua 03: drop de khong con view treo khi bang bi tao lai
DROP VIEW IF EXISTS dbo.vw_Subscription_UsedSessionsCheck;
DROP VIEW IF EXISTS dbo.vw_Payroll_Reconciliation;
DROP VIEW IF EXISTS dbo.vw_Commission_ByMonth;
DROP VIEW IF EXISTS dbo.vw_Commission_Detail;
DROP VIEW IF EXISTS dbo.vw_Stock_Status;
DROP VIEW IF EXISTS dbo.vw_CheckIn_Status;
DROP VIEW IF EXISTS dbo.vw_Payroll_NetPay;
DROP VIEW IF EXISTS dbo.vw_Member_CurrentCyclePoints;
DROP VIEW IF EXISTS dbo.vw_Member_CyclePoints;
DROP VIEW IF EXISTS dbo.vw_Invoice_Totals;
DROP VIEW IF EXISTS dbo.vw_InvoiceLine;
DROP VIEW IF EXISTS dbo.vw_Subscription_Status;
DROP FUNCTION IF EXISTS dbo.fn_Subscription_Status;
GO

-- ---------- Reset: drop bang theo thu tu nguoc phu thuoc ----------
DROP TABLE IF EXISTS dbo.DAILYBRANCHREVENUE;
DROP TABLE IF EXISTS dbo.PAYROLL;
DROP TABLE IF EXISTS dbo.AGREEMENT;
DROP TABLE IF EXISTS dbo.WORKSCHEDULE;
DROP TABLE IF EXISTS dbo.STOCKTRANSACTION;
DROP TABLE IF EXISTS dbo.FEEDBACK;
DROP TABLE IF EXISTS dbo.PTAPPOINTMENT;
DROP TABLE IF EXISTS dbo.PTASSIGNMENT;
DROP TABLE IF EXISTS dbo.YOGAPARTICIPATION;
DROP TABLE IF EXISTS dbo.SUBSCRIPTION;
DROP TABLE IF EXISTS dbo.INVOICELINE;
DROP TABLE IF EXISTS dbo.INVOICE;
DROP TABLE IF EXISTS dbo.CHECKIN;
DROP TABLE IF EXISTS dbo.YOGASESSION;
DROP TABLE IF EXISTS dbo.YOGACLASSSCHEDULE;
DROP TABLE IF EXISTS dbo.YOGACLASS;
DROP TABLE IF EXISTS dbo.BRANCHSTOCK;
DROP TABLE IF EXISTS dbo.PRODUCTVARIANT;
DROP TABLE IF EXISTS dbo.PRODUCT;
DROP TABLE IF EXISTS dbo.PACKAGE;
DROP TABLE IF EXISTS dbo.MEMBER;
DROP TABLE IF EXISTS dbo.MEMBERTIER;
DROP TABLE IF EXISTS dbo.OCCUPANCYSTAT;
DROP TABLE IF EXISTS dbo.TIMESLOT;
DROP TABLE IF EXISTS dbo.BRANCH_AMENITY;
DROP TABLE IF EXISTS dbo.AMENITY;
DROP TABLE IF EXISTS dbo.BRANCHASSIGNMENT;
DROP TABLE IF EXISTS dbo.BRANCH;
DROP TABLE IF EXISTS dbo.EMPLOYEE;
DROP TABLE IF EXISTS dbo.ACCOUNT;
GO

-- =========================================================================
-- PHAN 1: TAI KHOAN, NHAN SU, CHI NHANH, TIEN ICH, KHUNG GIO
-- =========================================================================

CREATE TABLE dbo.ACCOUNT (
    AccountID    INT          IDENTITY(1,1) NOT NULL,
    Email        VARCHAR(100) NOT NULL,
    PasswordHash VARCHAR(255) NOT NULL,
    Role         VARCHAR(20)  NOT NULL,
    CreatedAt    DATETIME     NOT NULL CONSTRAINT DF_Account_CreatedAt DEFAULT GETDATE(),
    Status       VARCHAR(20)  NOT NULL CONSTRAINT DF_Account_Status DEFAULT 'Active',
    CONSTRAINT PK_Account        PRIMARY KEY (AccountID),
    CONSTRAINT UQ_Account_Email  UNIQUE (Email),
    CONSTRAINT CK_Account_Role   CHECK (Role IN ('Member','Receptionist','PT','YogaCoach','SalesStaff','SpaStaff','BranchManager','Admin')),
    CONSTRAINT CK_Account_Status CHECK (Status IN ('Active','Disabled'))
);
GO

CREATE TABLE dbo.EMPLOYEE (
    EmployeeID      INT           IDENTITY(1,1) NOT NULL,
    FullName        NVARCHAR(100) NOT NULL,
    Phone           VARCHAR(15)   NOT NULL,
    Position        VARCHAR(50)   NOT NULL,
    HireDate        DATE          NOT NULL,
    Status          VARCHAR(20)   NOT NULL CONSTRAINT DF_Employee_Status DEFAULT 'Working',
    TerminationDate DATE          NULL,
    AccountID       INT           NOT NULL,
    CONSTRAINT PK_Employee             PRIMARY KEY (EmployeeID),
    CONSTRAINT UQ_Employee_Phone       UNIQUE (Phone),
    CONSTRAINT UQ_Employee_Account     UNIQUE (AccountID),
    CONSTRAINT FK_Employee_Account     FOREIGN KEY (AccountID) REFERENCES dbo.ACCOUNT(AccountID),
    CONSTRAINT CK_Employee_Position    CHECK (Position IN ('Admin','BranchManager','PT','Receptionist','SpaStaff','SalesStaff','YogaCoach')),
    CONSTRAINT CK_Employee_Status      CHECK (Status IN ('Working','Left')),
    CONSTRAINT CK_Employee_Termination CHECK (
        (Status = 'Left' AND TerminationDate IS NOT NULL AND TerminationDate >= HireDate)
     OR (Status = 'Working' AND TerminationDate IS NULL))
);
GO

-- Moi chi nhanh co dung 1 quan ly (NOT NULL) va 1 quan ly chi quan ly toi da 1 chi nhanh (UNIQUE).
-- Khong co vong khoa ngoai: EMPLOYEE khong tham chieu BRANCH.
CREATE TABLE dbo.BRANCH (
    BranchID    INT           IDENTITY(1,1) NOT NULL,
    BranchName  NVARCHAR(100) NOT NULL,
    Phone       VARCHAR(15)   NOT NULL,
    Address     NVARCHAR(255) NOT NULL,
    OpenTime    TIME          NOT NULL,
    CloseTime   TIME          NOT NULL,
    MaxCapacity INT           NOT NULL,
    Status      VARCHAR(20)   NOT NULL CONSTRAINT DF_Branch_Status DEFAULT 'Active',
    ManagerID   INT           NOT NULL,
    CONSTRAINT PK_Branch          PRIMARY KEY (BranchID),
    CONSTRAINT UQ_Branch_Phone    UNIQUE (Phone),
    CONSTRAINT UQ_Branch_Address  UNIQUE (Address),
    CONSTRAINT UQ_Branch_Manager  UNIQUE (ManagerID),
    CONSTRAINT FK_Branch_Manager  FOREIGN KEY (ManagerID) REFERENCES dbo.EMPLOYEE(EmployeeID),
    CONSTRAINT CK_Branch_Capacity CHECK (MaxCapacity > 0),
    CONSTRAINT CK_Branch_Time     CHECK (OpenTime < CloseTime),
    CONSTRAINT CK_Branch_Status   CHECK (Status IN ('Active','Suspended'))
);
GO

CREATE TABLE dbo.BRANCHASSIGNMENT (
    BranchAssignmentID INT  IDENTITY(1,1) NOT NULL,
    StartDate          DATE NOT NULL,
    EndDate            DATE NULL,
    EmployeeID         INT  NOT NULL,
    BranchID           INT  NOT NULL,
    CONSTRAINT PK_BranchAssignment PRIMARY KEY (BranchAssignmentID),
    CONSTRAINT FK_BA_Employee      FOREIGN KEY (EmployeeID) REFERENCES dbo.EMPLOYEE(EmployeeID),
    CONSTRAINT FK_BA_Branch        FOREIGN KEY (BranchID) REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT CK_BA_Date          CHECK (EndDate IS NULL OR EndDate > StartDate)
);
GO
-- Tai 1 thoi diem, 1 nhan vien chi co toi da 1 phan cong dang hieu luc
CREATE UNIQUE NONCLUSTERED INDEX UQ_BA_Active ON dbo.BRANCHASSIGNMENT(EmployeeID) WHERE EndDate IS NULL;
GO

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
    CONSTRAINT FK_BAM_Branch    FOREIGN KEY (BranchID) REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT FK_BAM_Amenity   FOREIGN KEY (AmenityID) REFERENCES dbo.AMENITY(AmenityID)
);
GO

CREATE TABLE dbo.TIMESLOT (
    TimeSlotID INT  IDENTITY(1,1) NOT NULL,
    IsCounted  BIT  NOT NULL CONSTRAINT DF_TimeSlot_IsCounted DEFAULT 0, -- khung moi mac dinh 'Khong' (UC 2.33)
    StartTime  TIME NOT NULL,
    EndTime    TIME NOT NULL,
    CONSTRAINT PK_TimeSlot      PRIMARY KEY (TimeSlotID),
    CONSTRAINT CK_TimeSlot_Time CHECK (StartTime < EndTime)
);

CREATE TABLE dbo.OCCUPANCYSTAT (
    BranchID      INT          NOT NULL,
    TimeSlotID    INT          NOT NULL,
    StatDate      DATE         NOT NULL,
    PeakCount     INT          NOT NULL CONSTRAINT DF_OS_Count DEFAULT 0,
    OccupancyRate DECIMAL(5,2) NOT NULL CONSTRAINT DF_OS_Rate DEFAULT 0,
    CONSTRAINT PK_OccupancyStat PRIMARY KEY (BranchID, TimeSlotID, StatDate),
    CONSTRAINT FK_OS_Branch     FOREIGN KEY (BranchID) REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT FK_OS_TimeSlot   FOREIGN KEY (TimeSlotID) REFERENCES dbo.TIMESLOT(TimeSlotID),
    CONSTRAINT CK_OS_Count      CHECK (PeakCount >= 0),
    CONSTRAINT CK_OS_Rate       CHECK (OccupancyRate >= 0)
);
GO

-- =========================================================================
-- PHAN 2: HOI VIEN, GOI TAP, SAN PHAM, TON KHO
-- (CurrentCyclePoints khong luu: tinh bang view vw_Member_CurrentCyclePoints)
-- =========================================================================

CREATE TABLE dbo.MEMBERTIER (
    TierID          INT         IDENTITY(1,1) NOT NULL,
    TierName        VARCHAR(50) NOT NULL,
    TierRank        INT         NOT NULL,
    MinCyclePoints  INT         NOT NULL,
    DiscountPercent INT         NOT NULL,
    CONSTRAINT PK_MemberTier          PRIMARY KEY (TierID),
    CONSTRAINT UQ_MemberTier_Name     UNIQUE (TierName),
    CONSTRAINT UQ_MemberTier_Rank     UNIQUE (TierRank),
    CONSTRAINT CK_MemberTier_Points   CHECK (MinCyclePoints >= 0),
    CONSTRAINT CK_MemberTier_Discount CHECK (DiscountPercent BETWEEN 0 AND 100)
);

CREATE TABLE dbo.MEMBER (
    MemberID        INT           IDENTITY(1,1) NOT NULL,
    FullName        NVARCHAR(100) NOT NULL,
    Phone           VARCHAR(15)   NOT NULL,
    NationalID      VARCHAR(20)   NOT NULL,
    PhotoUrl        VARCHAR(255)  NULL,
    Gender          VARCHAR(10)   NULL,
    DateOfBirth     DATE          NOT NULL,
    RegisteredDate  DATE          NOT NULL CONSTRAINT DF_Member_RegisteredDate DEFAULT CAST(GETDATE() AS DATE),
    TierUpdatedDate DATE          NULL,
    TierID          INT           NOT NULL,
    AccountID       INT           NOT NULL,
    CONSTRAINT PK_Member            PRIMARY KEY (MemberID),
    CONSTRAINT UQ_Member_Phone      UNIQUE (Phone),
    CONSTRAINT UQ_Member_NationalID UNIQUE (NationalID),
    CONSTRAINT UQ_Member_Account    UNIQUE (AccountID),
    CONSTRAINT FK_Member_Tier       FOREIGN KEY (TierID) REFERENCES dbo.MEMBERTIER(TierID),
    CONSTRAINT FK_Member_Account    FOREIGN KEY (AccountID) REFERENCES dbo.ACCOUNT(AccountID),
    CONSTRAINT CK_Member_Gender     CHECK (Gender IN ('Male', 'Female', 'Other'))
);
GO

CREATE TABLE dbo.PACKAGE (
    PackageID           INT           IDENTITY(1,1) NOT NULL,
    PackageName         NVARCHAR(100) NOT NULL,
    DurationMonths      INT           NULL,
    TotalSessions       INT           NULL,
    ServiceType         VARCHAR(20)   NOT NULL,
    Price               BIGINT        NOT NULL,
    SalesCommissionRate DECIMAL(5,2)  NOT NULL CONSTRAINT DF_Package_Commission DEFAULT 0,
    Status              VARCHAR(20)   NOT NULL CONSTRAINT DF_Package_Status DEFAULT 'OnSale',
    Description         NVARCHAR(500) NULL,
    ImageUrl            VARCHAR(255)  NULL,
    CONSTRAINT PK_Package               PRIMARY KEY (PackageID),
    CONSTRAINT CK_Package_Duration      CHECK (DurationMonths IN (3, 6, 12)),
    CONSTRAINT CK_Package_TotalSessions CHECK (TotalSessions IS NULL OR TotalSessions > 0),
    CONSTRAINT CK_Package_Type          CHECK (ServiceType IN ('Gym','Yoga','PT','Spa')),
    CONSTRAINT CK_Package_Price         CHECK (Price > 0),
    CONSTRAINT CK_Package_Commission    CHECK (SalesCommissionRate BETWEEN 0 AND 100),
    CONSTRAINT CK_Package_Status        CHECK (Status IN ('OnSale','Discontinued')),
    CONSTRAINT CK_Package_PT            CHECK (ServiceType <> 'PT' OR TotalSessions IS NOT NULL)
);
GO

CREATE TABLE dbo.PRODUCT (
    ProductID           INT           IDENTITY(1,1) NOT NULL,
    ProductName         NVARCHAR(100) NOT NULL,
    ProductType         VARCHAR(50)   NOT NULL,
    SalesCommissionRate DECIMAL(5,2)  NOT NULL CONSTRAINT DF_Product_Commission DEFAULT 0,
    Description         NVARCHAR(500) NULL,
    CONSTRAINT PK_Product            PRIMARY KEY (ProductID),
    CONSTRAINT CK_Product_Type       CHECK (ProductType IN ('WheyProtein', 'WaterBottle', 'YogaMat')),
    CONSTRAINT CK_Product_Commission CHECK (SalesCommissionRate BETWEEN 0 AND 100)
);

-- UNIQUE trong SQL Server coi NULL = NULL, nen 2 bien the cung (Product, NULL, NULL, NULL) cung bi chan (dung y muon).
CREATE TABLE dbo.PRODUCTVARIANT (
    VariantID INT          IDENTITY(1,1) NOT NULL,
    ProductID INT          NOT NULL,
    Size      VARCHAR(20)  NULL,
    Flavour   VARCHAR(50)  NULL,
    Colour    VARCHAR(20)  NULL,
    Price     BIGINT       NOT NULL,
    ImageUrl  VARCHAR(255) NULL,
    Status    VARCHAR(20)  NOT NULL CONSTRAINT DF_Variant_Status DEFAULT 'OnSale',
    CONSTRAINT PK_ProductVariant     PRIMARY KEY (VariantID),
    CONSTRAINT FK_Variant_Product    FOREIGN KEY (ProductID) REFERENCES dbo.PRODUCT(ProductID),
    CONSTRAINT UQ_Variant_Attributes UNIQUE (ProductID, Size, Flavour, Colour),
    CONSTRAINT CK_Variant_Price      CHECK (Price > 0),
    CONSTRAINT CK_Variant_Status     CHECK (Status IN ('OnSale','Discontinued'))
);

CREATE TABLE dbo.BRANCHSTOCK (
    BranchID        INT NOT NULL,
    VariantID       INT NOT NULL,
    QuantityOnHand  INT NOT NULL CONSTRAINT DF_Stock_Quantity DEFAULT 0,
    MinimumQuantity INT NOT NULL CONSTRAINT DF_Stock_Min DEFAULT 0,
    CONSTRAINT PK_BranchStock    PRIMARY KEY (BranchID, VariantID),
    CONSTRAINT FK_Stock_Branch   FOREIGN KEY (BranchID) REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT FK_Stock_Variant  FOREIGN KEY (VariantID) REFERENCES dbo.PRODUCTVARIANT(VariantID),
    CONSTRAINT CK_Stock_Quantity CHECK (QuantityOnHand >= 0),
    CONSTRAINT CK_Stock_Min      CHECK (MinimumQuantity >= 0)
);
GO

-- =========================================================================
-- PHAN 3: YOGA, CHECK-IN, HOA DON, DANG KY GOI, PT, KHO, LUONG, DOANH THU
-- =========================================================================

CREATE TABLE dbo.YOGACLASS (
    YogaClassID INT           IDENTITY(1,1) NOT NULL,
    ClassName   NVARCHAR(100) NOT NULL,
    Level       VARCHAR(50)   NOT NULL,
    CONSTRAINT PK_YogaClass       PRIMARY KEY (YogaClassID),
    CONSTRAINT CK_YogaClass_Level CHECK (Level IN ('Beginner','Intermediate','Advanced'))
);

CREATE TABLE dbo.YOGACLASSSCHEDULE (
    YogaClassScheduleID INT IDENTITY(1,1) NOT NULL,
    DayOfWeek           INT NOT NULL, -- 2 = Weekday 2 ... 8 = Chu nhat
    Capacity            INT NOT NULL,
    YogaClassID         INT NOT NULL,
    BranchID            INT NOT NULL,
    TimeSlotID          INT NOT NULL,
    CONSTRAINT PK_YogaClassSchedule PRIMARY KEY (YogaClassScheduleID),
    CONSTRAINT FK_YCS_YogaClass     FOREIGN KEY (YogaClassID) REFERENCES dbo.YOGACLASS(YogaClassID),
    CONSTRAINT FK_YCS_Branch        FOREIGN KEY (BranchID) REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT FK_YCS_TimeSlot      FOREIGN KEY (TimeSlotID) REFERENCES dbo.TIMESLOT(TimeSlotID),
    CONSTRAINT UQ_YCS_Schedule      UNIQUE (YogaClassID, BranchID, TimeSlotID, DayOfWeek),
    CONSTRAINT CK_YCS_Weekday       CHECK (DayOfWeek BETWEEN 2 AND 8),
    CONSTRAINT CK_YCS_Capacity      CHECK (Capacity > 0)
);

CREATE TABLE dbo.YOGASESSION (
    YogaSessionID       INT         IDENTITY(1,1) NOT NULL,
    SessionDate         DATE        NOT NULL,
    Status              VARCHAR(20) NOT NULL CONSTRAINT DF_Session_Status DEFAULT 'Scheduled',
    YogaClassScheduleID INT         NOT NULL,
    InstructorID        INT         NOT NULL,
    CONSTRAINT PK_YogaSession      PRIMARY KEY (YogaSessionID),
    CONSTRAINT FK_YS_Schedule      FOREIGN KEY (YogaClassScheduleID) REFERENCES dbo.YOGACLASSSCHEDULE(YogaClassScheduleID),
    CONSTRAINT FK_YS_Coach         FOREIGN KEY (InstructorID) REFERENCES dbo.EMPLOYEE(EmployeeID),
    CONSTRAINT UQ_YS_Schedule_Date UNIQUE (YogaClassScheduleID, SessionDate),
    CONSTRAINT CK_YS_Status        CHECK (Status IN ('Scheduled','Completed','Cancelled'))
);
GO

CREATE TABLE dbo.CHECKIN (
    CheckInID    INT      IDENTITY(1,1) NOT NULL,
    MemberID     INT      NOT NULL,
    BranchID     INT      NOT NULL,
    CheckInTime  DATETIME NOT NULL CONSTRAINT DF_CheckIn_In DEFAULT GETDATE(),
    CheckOutTime DATETIME NULL,
    CONSTRAINT PK_CheckIn        PRIMARY KEY (CheckInID),
    CONSTRAINT FK_CheckIn_Member FOREIGN KEY (MemberID) REFERENCES dbo.MEMBER(MemberID),
    CONSTRAINT FK_CheckIn_Branch FOREIGN KEY (BranchID) REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT CK_CheckIn_Time   CHECK (CheckOutTime IS NULL OR CheckOutTime > CheckInTime)
);
GO
-- Moi hoi vien chi co toi da 1 luot check-in dang mo
CREATE UNIQUE NONCLUSTERED INDEX UQ_CheckIn_Open ON dbo.CHECKIN(MemberID) WHERE CheckOutTime IS NULL;
GO

-- MemberID NULL = khach vang lai (chi mua san pham, khong hang, khong giam gia)
-- Hinh thuc thanh toan theo Mock Data: Cash / VNPay / Card (INV-04: Tien mat, VNPay, The)
CREATE TABLE dbo.INVOICE (
    InvoiceID           INT         IDENTITY(1,1) NOT NULL,
    MemberID            INT         NULL,
    BranchID            INT         NOT NULL,
    IssuedByID          INT         NOT NULL,
    SoldByID            INT         NOT NULL,
    TierID              INT         NULL,
    TierDiscountPercent INT         NOT NULL CONSTRAINT DF_Invoice_TierDiscount DEFAULT 0,
    VatPercent          INT         NOT NULL CONSTRAINT DF_Invoice_Vat DEFAULT 8,
    PaymentDate         DATETIME    NOT NULL CONSTRAINT DF_Invoice_PayDate DEFAULT GETDATE(),
    PaymentMethod       VARCHAR(20) NOT NULL,
    CONSTRAINT PK_Invoice              PRIMARY KEY (InvoiceID),
    CONSTRAINT FK_Invoice_Member       FOREIGN KEY (MemberID) REFERENCES dbo.MEMBER(MemberID),
    CONSTRAINT FK_Invoice_Branch       FOREIGN KEY (BranchID) REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT FK_Invoice_IssuedBy     FOREIGN KEY (IssuedByID) REFERENCES dbo.EMPLOYEE(EmployeeID),
    CONSTRAINT FK_Invoice_SoldBy       FOREIGN KEY (SoldByID) REFERENCES dbo.EMPLOYEE(EmployeeID),
    CONSTRAINT FK_Invoice_Tier         FOREIGN KEY (TierID) REFERENCES dbo.MEMBERTIER(TierID),
    CONSTRAINT CK_Invoice_TierDiscount CHECK (TierDiscountPercent BETWEEN 0 AND 100),
    CONSTRAINT CK_Invoice_Vat          CHECK (VatPercent >= 0),
    CONSTRAINT CK_Invoice_Method       CHECK (PaymentMethod IN ('Cash', 'VNPay', 'Card')),
    -- Khach vang lai: khong hoi vien, khong hang, khong giam. Hoa don hoi vien: bat buoc co hang (INV-09).
    CONSTRAINT CK_Invoice_Walkin       CHECK (
        (MemberID IS NULL AND TierID IS NULL AND TierDiscountPercent = 0)
     OR (MemberID IS NOT NULL AND TierID IS NOT NULL))
);

CREATE TABLE dbo.INVOICELINE (
    InvoiceID                  INT          NOT NULL,
    LineID                     INT          NOT NULL, -- so thu tu dong trong 1 hoa don
    PackageID                  INT          NULL,
    VariantID                  INT          NULL,
    Quantity                   INT          NOT NULL,
    UnitPriceAtSale            BIGINT       NOT NULL,
    SalesCommissionRateApplied DECIMAL(5,2) NOT NULL CONSTRAINT DF_IL_Commission DEFAULT 0,
    CONSTRAINT PK_InvoiceLine   PRIMARY KEY (InvoiceID, LineID),
    CONSTRAINT FK_IL_Invoice    FOREIGN KEY (InvoiceID) REFERENCES dbo.INVOICE(InvoiceID),
    CONSTRAINT FK_IL_Package    FOREIGN KEY (PackageID) REFERENCES dbo.PACKAGE(PackageID),
    CONSTRAINT FK_IL_Variant    FOREIGN KEY (VariantID) REFERENCES dbo.PRODUCTVARIANT(VariantID),
    CONSTRAINT CK_IL_Quantity   CHECK (Quantity > 0),
    CONSTRAINT CK_IL_UnitPrice  CHECK (UnitPriceAtSale > 0),
    CONSTRAINT CK_IL_Commission CHECK (SalesCommissionRateApplied BETWEEN 0 AND 100),
    CONSTRAINT CK_IL_Item       CHECK (
        (PackageID IS NOT NULL AND VariantID IS NULL AND Quantity = 1)
     OR (PackageID IS NULL AND VariantID IS NOT NULL))
);
GO
CREATE UNIQUE NONCLUSTERED INDEX UQ_IL_Package ON dbo.INVOICELINE(InvoiceID, PackageID) WHERE PackageID IS NOT NULL;
CREATE UNIQUE NONCLUSTERED INDEX UQ_IL_Variant ON dbo.INVOICELINE(InvoiceID, VariantID) WHERE VariantID IS NOT NULL;
GO

CREATE TABLE dbo.SUBSCRIPTION (
    SubscriptionID INT  IDENTITY(1,1) NOT NULL,
    StartDate      DATE NOT NULL,
    EndDate        DATE NOT NULL,
    TotalSessions  INT  NULL,
    UsedSessions   INT  NULL, -- luu (khong con dan xuat) de dem duoc ca luot Spa; service tang khi PT hoan thanh / Spa su dung (PKG-05, PKG-09)
    MemberID       INT  NOT NULL,
    InvoiceID      INT  NOT NULL,
    LineID         INT  NOT NULL,
    CONSTRAINT PK_Subscription      PRIMARY KEY (SubscriptionID),
    CONSTRAINT FK_SUB_Member        FOREIGN KEY (MemberID) REFERENCES dbo.MEMBER(MemberID),
    CONSTRAINT FK_SUB_IL            FOREIGN KEY (InvoiceID, LineID) REFERENCES dbo.INVOICELINE(InvoiceID, LineID),
    CONSTRAINT UQ_SUB_IL            UNIQUE (InvoiceID, LineID),
    CONSTRAINT CK_SUB_Date          CHECK (EndDate > StartDate),
    CONSTRAINT CK_SUB_TotalSessions CHECK (TotalSessions IS NULL OR TotalSessions > 0),
    CONSTRAINT CK_SUB_UsedSessions  CHECK (
        (TotalSessions IS NULL AND UsedSessions IS NULL)
     OR (TotalSessions IS NOT NULL AND UsedSessions IS NOT NULL AND UsedSessions BETWEEN 0 AND TotalSessions))
);

CREATE TABLE dbo.YOGAPARTICIPATION (
    ParticipationID INT         IDENTITY(1,1) NOT NULL,
    Status          VARCHAR(20) NOT NULL CONSTRAINT DF_Participation_Status DEFAULT 'Registered',
    YogaSessionID   INT         NOT NULL,
    SubscriptionID  INT         NOT NULL,
    CONSTRAINT PK_YogaParticipation PRIMARY KEY (ParticipationID),
    CONSTRAINT FK_YP_Session        FOREIGN KEY (YogaSessionID) REFERENCES dbo.YOGASESSION(YogaSessionID),
    CONSTRAINT FK_YP_Subscription   FOREIGN KEY (SubscriptionID) REFERENCES dbo.SUBSCRIPTION(SubscriptionID),
    CONSTRAINT CK_YP_Status         CHECK (Status IN ('Registered','Cancelled'))
);
GO

CREATE TABLE dbo.PTASSIGNMENT (
    PTAssignmentID INT  IDENTITY(1,1) NOT NULL,
    StartDate      DATE NOT NULL,
    EndDate        DATE NULL,
    SubscriptionID INT  NOT NULL,
    AssignedPTID   INT  NOT NULL,
    CONSTRAINT PK_PTAssignment     PRIMARY KEY (PTAssignmentID),
    CONSTRAINT FK_PTA_Subscription FOREIGN KEY (SubscriptionID) REFERENCES dbo.SUBSCRIPTION(SubscriptionID),
    CONSTRAINT FK_PTA_Employee     FOREIGN KEY (AssignedPTID) REFERENCES dbo.EMPLOYEE(EmployeeID),
    CONSTRAINT CK_PTA_Date         CHECK (EndDate IS NULL OR EndDate > StartDate)
);
GO
CREATE UNIQUE NONCLUSTERED INDEX UQ_PTA_Active ON dbo.PTASSIGNMENT(SubscriptionID) WHERE EndDate IS NULL;
GO

CREATE TABLE dbo.PTAPPOINTMENT (
    AppointmentID   INT           IDENTITY(1,1) NOT NULL,
    AppointmentDate DATETIME      NOT NULL,
    Status          VARCHAR(20)   NOT NULL CONSTRAINT DF_Appointment_Status DEFAULT 'Booked',
    Note            NVARCHAR(255) NULL,
    CancelledBy     VARCHAR(20)   NULL,
    CancelReason    NVARCHAR(255) NULL,
    CancelledAt     DATETIME      NULL,
    PTAssignmentID  INT           NOT NULL,
    TimeSlotID      INT           NOT NULL,
    BranchID        INT           NOT NULL,
    CONSTRAINT PK_PTAppointment    PRIMARY KEY (AppointmentID),
    CONSTRAINT FK_PTAP_Assignment  FOREIGN KEY (PTAssignmentID) REFERENCES dbo.PTASSIGNMENT(PTAssignmentID),
    CONSTRAINT FK_PTAP_TimeSlot    FOREIGN KEY (TimeSlotID) REFERENCES dbo.TIMESLOT(TimeSlotID),
    CONSTRAINT FK_PTAP_Branch      FOREIGN KEY (BranchID) REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT CK_PTAP_Status      CHECK (Status IN ('Booked','Completed','Cancelled')),
    CONSTRAINT CK_PTAP_CancelledBy CHECK (CancelledBy IN ('Member','PT','Receptionist','System')),
    CONSTRAINT CK_PTAP_Cancel      CHECK (
        (Status = 'Cancelled' AND CancelledBy IS NOT NULL AND CancelledAt IS NOT NULL)
     OR (Status <> 'Cancelled' AND CancelledBy IS NULL AND CancelReason IS NULL AND CancelledAt IS NULL))
);

CREATE TABLE dbo.FEEDBACK (
    AppointmentID INT           NOT NULL,
    Rating        INT           NOT NULL,
    RatedDate     DATETIME      NOT NULL CONSTRAINT DF_Feedback_Date DEFAULT GETDATE(),
    Comment       NVARCHAR(500) NULL,
    CONSTRAINT PK_Feedback             PRIMARY KEY (AppointmentID),
    CONSTRAINT FK_Feedback_Appointment FOREIGN KEY (AppointmentID) REFERENCES dbo.PTAPPOINTMENT(AppointmentID),
    CONSTRAINT CK_Feedback_Points      CHECK (Rating BETWEEN 1 AND 5)
);
GO

CREATE TABLE dbo.STOCKTRANSACTION (
    StockTransactionID INT         IDENTITY(1,1) NOT NULL,
    BranchID           INT         NOT NULL,
    VariantID          INT         NOT NULL,
    EmployeeID         INT         NOT NULL,
    Quantity           INT         NOT NULL,
    TransactionType    VARCHAR(10) NOT NULL,
    TransactionTime    DATETIME    NOT NULL CONSTRAINT DF_ST_Time DEFAULT GETDATE(),
    InvoiceID          INT         NULL,
    LineID             INT         NULL,
    CONSTRAINT PK_StockTransaction PRIMARY KEY (StockTransactionID),
    CONSTRAINT FK_ST_Stock         FOREIGN KEY (BranchID, VariantID) REFERENCES dbo.BRANCHSTOCK(BranchID, VariantID),
    CONSTRAINT FK_ST_Employee      FOREIGN KEY (EmployeeID) REFERENCES dbo.EMPLOYEE(EmployeeID),
    CONSTRAINT FK_ST_IL            FOREIGN KEY (InvoiceID, LineID) REFERENCES dbo.INVOICELINE(InvoiceID, LineID),
    CONSTRAINT CK_ST_Quantity      CHECK (Quantity > 0),
    CONSTRAINT CK_ST_Type          CHECK (TransactionType IN ('StockIn','StockOut')),
    CONSTRAINT CK_ST_Invoice       CHECK (
        (TransactionType = 'StockIn' AND InvoiceID IS NULL AND LineID IS NULL)
     OR (TransactionType = 'StockOut' AND InvoiceID IS NOT NULL AND LineID IS NOT NULL))
);
GO
CREATE UNIQUE NONCLUSTERED INDEX UQ_ST_IL ON dbo.STOCKTRANSACTION(InvoiceID, LineID) WHERE InvoiceID IS NOT NULL AND LineID IS NOT NULL;
GO

CREATE TABLE dbo.WORKSCHEDULE (
    WorkScheduleID     INT         IDENTITY(1,1) NOT NULL,
    WorkDate           DATE        NOT NULL,
    Status             VARCHAR(20) NOT NULL CONSTRAINT DF_WS_Status DEFAULT 'Scheduled',
    BranchAssignmentID INT         NOT NULL,
    TimeSlotID         INT         NOT NULL,
    CONSTRAINT PK_WorkSchedule  PRIMARY KEY (WorkScheduleID),
    CONSTRAINT FK_WS_Assignment FOREIGN KEY (BranchAssignmentID) REFERENCES dbo.BRANCHASSIGNMENT(BranchAssignmentID),
    CONSTRAINT FK_WS_TimeSlot   FOREIGN KEY (TimeSlotID) REFERENCES dbo.TIMESLOT(TimeSlotID),
    CONSTRAINT CK_WS_Status     CHECK (Status IN ('Scheduled','Completed','Absent','Cancelled'))
);
GO
CREATE UNIQUE NONCLUSTERED INDEX UQ_WS_Active ON dbo.WORKSCHEDULE(BranchAssignmentID, WorkDate, TimeSlotID) WHERE Status <> 'Cancelled';
GO

CREATE TABLE dbo.AGREEMENT (
    AgreementID   INT           IDENTITY(1,1) NOT NULL,
    AgreementType VARCHAR(20)   NOT NULL,
    Value         DECIMAL(18,2) NOT NULL,
    EffectiveFrom DATE          NOT NULL,
    EffectiveTo   DATE          NULL,
    EmployeeID    INT           NOT NULL,
    CONSTRAINT PK_Agreement        PRIMARY KEY (AgreementID),
    CONSTRAINT FK_AGR_Employee     FOREIGN KEY (EmployeeID) REFERENCES dbo.EMPLOYEE(EmployeeID),
    CONSTRAINT CK_AGR_Type         CHECK (AgreementType IN ('Salary','PTCommission','YogaFee')),
    CONSTRAINT CK_AGR_Value        CHECK (Value >= 0),
    CONSTRAINT CK_AGR_PTCommission CHECK (AgreementType <> 'PTCommission' OR Value <= 100),
    CONSTRAINT CK_AGR_Date         CHECK (EffectiveTo IS NULL OR EffectiveTo > EffectiveFrom)
);
GO
CREATE UNIQUE NONCLUSTERED INDEX UQ_AGR_Active ON dbo.AGREEMENT(EmployeeID, AgreementType) WHERE EffectiveTo IS NULL;
GO

CREATE TABLE dbo.PAYROLL (
    PayrollID       INT         IDENTITY(1,1) NOT NULL,
    PayMonth        VARCHAR(7)  NOT NULL, -- 'MM/YYYY' theo Mock Data, vd 01/2026
    BaseSalary      BIGINT      NOT NULL CONSTRAINT DF_PAY_BaseSalary DEFAULT 0,
    TotalCommission BIGINT      NOT NULL CONSTRAINT DF_PAY_Commission DEFAULT 0, -- chot luc tinh luong (do he thong ghi, khong nhap tay); doi chieu bang vw_Payroll_Reconciliation
    Bonus           BIGINT      NOT NULL CONSTRAINT DF_PAY_Bonus DEFAULT 0,
    Deductions      BIGINT      NOT NULL CONSTRAINT DF_PAY_Deductions DEFAULT 0,
    PaymentDate     DATE        NULL,
    Status          VARCHAR(20) NOT NULL CONSTRAINT DF_PAY_Status DEFAULT 'Draft',
    EmployeeID      INT         NOT NULL,
    BranchID        INT         NOT NULL,
    CONSTRAINT PK_Payroll            PRIMARY KEY (PayrollID),
    CONSTRAINT FK_PAY_Employee       FOREIGN KEY (EmployeeID) REFERENCES dbo.EMPLOYEE(EmployeeID),
    CONSTRAINT FK_PAY_Branch         FOREIGN KEY (BranchID) REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT UQ_PAY_Employee_Month UNIQUE (EmployeeID, BranchID, PayMonth),
    CONSTRAINT CK_PAY_PayMonth       CHECK (PayMonth LIKE '[0-1][0-9]/20[0-9][0-9]' AND LEFT(PayMonth, 2) BETWEEN '01' AND '12'),
    CONSTRAINT CK_PAY_Amount         CHECK (BaseSalary >= 0 AND TotalCommission >= 0 AND Bonus >= 0 AND Deductions >= 0),
    CONSTRAINT CK_PAY_Deductions     CHECK (Deductions <= BaseSalary + TotalCommission + Bonus),
    CONSTRAINT CK_PAY_Status         CHECK (Status IN ('Draft','Paid')),
    CONSTRAINT CK_PAY_Payment        CHECK (
        (Status = 'Paid' AND PaymentDate IS NOT NULL)
     OR (Status = 'Draft' AND PaymentDate IS NULL))
);

CREATE TABLE dbo.DAILYBRANCHREVENUE (
    RevenueDate  DATE     NOT NULL,
    BranchID     INT      NOT NULL,
    TotalRevenue BIGINT   NOT NULL CONSTRAINT DF_DBR_TotalRev DEFAULT 0,
    InvoiceCount INT      NOT NULL CONSTRAINT DF_DBR_InvCount DEFAULT 0,
    UpdatedAt    DATETIME NOT NULL CONSTRAINT DF_DBR_UpdatedAt DEFAULT GETDATE(),
    CONSTRAINT PK_DailyBranchRevenue PRIMARY KEY (BranchID, RevenueDate),
    CONSTRAINT FK_DBR_Branch         FOREIGN KEY (BranchID) REFERENCES dbo.BRANCH(BranchID),
    CONSTRAINT CK_DBR_TotalRev       CHECK (TotalRevenue >= 0),
    CONSTRAINT CK_DBR_InvCount       CHECK (InvoiceCount >= 0)
);
GO
