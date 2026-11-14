-- =========================================================================
-- FITLife | triggers/03-integrity-triggers.sql
-- Rang buoc "Trigger / transaction" cua Table 22 (Conceptual and Logical Design v1.0)
-- ma CHECK/UNIQUE/FK khong lam duoc. Chay SAU schema/02. Chay lai nhieu lan duoc (CREATE OR ALTER).
--
-- Ma loi THROW 50001-50099; backend (src/server/src/shared/dbErrors.js) doi thanh 409 BUSINESS_RULE_VIOLATION.
-- Trong trigger, THROW huy ca transaction (XACT_ABORT mac dinh ON trong trigger).
--
-- Bang ma loi:
--  50001 tai khoan hoi vien sai Role / dong thoi thuoc nhan vien     50002 doi Role tai khoan cua hoi vien
--  50003 tai khoan nhan vien da nghi phai Disabled                    50004 tai khoan nhan vien sai Role / thuoc hoi vien
--  50005 nhan vien da nghi khong nhan phan cong / lich / goi moi
--  50010 chi nhanh co 2 BranchManager                                 50011 phan cong chong lan
--  50020 ca da dung khong sua duoc  50021 ca chong lan  50022 moc gio ca khong trung moc khung gio
--  50023 khung gio da dung khong sua duoc  50024 khung gio chong lan
--  50030 ngay lam ngoai phan cong  50031 ca ngoai gio mo cua  50032 lich da huy la cuoi
--  50033 doi nhan vien / ngay / ca cua lich con lich hen Booked
--  50040 lich hen moi phai Booked  50041 lich lam khong thuoc PT cua goi  50042 lich lam khong Scheduled
--  50043 khung gio ngoai ca  50044 ngay ngoai han goi  50045 het buoi  50046 khong doi goi/lich/khung gio
--  50047 Completed / Cancelled la cuoi  50048 danh gia chi 1 lan
--  50050 goi tren hoa don khong co hoi vien  50051 TrainerID/RemainingSessions sai loai goi
--  50052 RemainingSessions luc mua <> TotalSessions  50053 PT khong hop le  50054 StartDate truoc ngay hoa don
--  50055 goi da mua khong sua cot snapshot  50056 goi khong ban / sai gia  50057 con lich hen Booked voi PT cu
--  50060 hoa don / dong hoa don khong sua, xoa  50061 nguoi lap hoa don sai  50062 sai TierDiscountPercent
--  50063 bien the khong ban / sai gia  50064 chi nhanh khong co hang / khong du hang
--  50070 tai khoan hoi vien bi khoa  50071 check-in ngoai gio mo cua  50072 khong co goi con han
--  50073 check-in chi duoc ghi CheckOutTime 1 lan
--  50080 goi da ban khong doi DurationDays / TotalSessions / PackageType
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
-- 1. TAI KHOAN, HOI VIEN, NHAN VIEN (ACC-02, ACC-03, ACC-08, EMP-04, BRA-03)
-- =========================================================================

-- Tai khoan cua hoi vien: Role = Member, khong dong thoi thuoc nhan vien (ACC-02)
CREATE OR ALTER TRIGGER dbo.TR_Member_Account ON dbo.MEMBER
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.ACCOUNT a ON a.AccountID = i.AccountID
        WHERE a.Role <> 'Member'
           OR EXISTS (SELECT 1 FROM dbo.EMPLOYEE e WHERE e.AccountID = i.AccountID))
        THROW 50001, 'A member account must have Role = Member and must not belong to an employee (ACC-02).', 1;
END;
GO

-- Nhan vien: Role tai khoan = Role nhan vien, khong thuoc hoi vien (ACC-02, ACC-03);
-- nhan vien Left thi tai khoan Disabled (EMP-04); toi da 1 BranchManager / chi nhanh (BRA-03).
-- Doi Role: service cap nhat ACCOUNT.Role truoc, roi EMPLOYEE.Role, trong cung transaction.
CREATE OR ALTER TRIGGER dbo.TR_Employee_Rules ON dbo.EMPLOYEE
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.ACCOUNT a ON a.AccountID = i.AccountID
        WHERE a.Role <> i.Role
           OR EXISTS (SELECT 1 FROM dbo.MEMBER m WHERE m.AccountID = i.AccountID))
        THROW 50004, 'The account Role must match the employee Role and the account must not belong to a member (ACC-02).', 1;

    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.ACCOUNT a ON a.AccountID = i.AccountID
        WHERE i.Status = 'Left' AND a.Status <> 'Disabled')
        THROW 50003, 'The account of an employee who has left must be Disabled (EMP-04). Disable the account first.', 1;

    IF EXISTS (
        SELECT ba.BranchID
        FROM dbo.BRANCH_ASSIGNMENT ba
        JOIN dbo.EMPLOYEE e ON e.EmployeeID = ba.EmployeeID
        WHERE ba.EndDate IS NULL AND e.Role = 'BranchManager' AND e.Status = 'Working'
          AND ba.BranchID IN (SELECT ba2.BranchID FROM dbo.BRANCH_ASSIGNMENT ba2
                              JOIN inserted i ON i.EmployeeID = ba2.EmployeeID
                              WHERE ba2.EndDate IS NULL AND i.Role = 'BranchManager')
        GROUP BY ba.BranchID
        HAVING COUNT(*) > 1)
        THROW 50010, 'A branch can have at most one Branch Manager (BRA-03).', 1;
END;
GO

-- Tai khoan: Role cua tai khoan hoi vien khong doi (ACC-02); tai khoan nhan vien da nghi
-- khong mo khoa duoc (ACC-08, EMP-04)
CREATE OR ALTER TRIGGER dbo.TR_Account_Guard ON dbo.ACCOUNT
AFTER UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN dbo.MEMBER m ON m.AccountID = i.AccountID
        WHERE i.Role <> 'Member')
        THROW 50002, 'The Role of a member account must stay Member (ACC-02).', 1;

    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN dbo.EMPLOYEE e ON e.AccountID = i.AccountID
        WHERE e.Status = 'Left' AND i.Status <> 'Disabled')
        THROW 50003, 'The account of an employee who has left stays Disabled and cannot be unlocked (ACC-08, EMP-04).', 1;
END;
GO

-- =========================================================================
-- 2. PHAN CONG CHI NHANH (ASG-01, EMP-05, BRA-03)
-- =========================================================================
CREATE OR ALTER TRIGGER dbo.TR_BranchAssignment_Rules ON dbo.BRANCH_ASSIGNMENT
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    -- Phan cong moi chi cho nhan vien dang lam (EMP-05)
    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN dbo.EMPLOYEE e ON e.EmployeeID = i.EmployeeID
        WHERE e.Status = 'Left'
          AND NOT EXISTS (SELECT 1 FROM deleted d WHERE d.BranchAssignmentID = i.BranchAssignmentID))
        THROW 50005, 'An employee who has left cannot receive new branch assignments (EMP-05).', 1;

    -- Khong chong lan (khoang nua mo [StartDate, EndDate))
    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN dbo.BRANCH_ASSIGNMENT o
          ON o.EmployeeID = i.EmployeeID AND o.BranchAssignmentID <> i.BranchAssignmentID
        WHERE i.StartDate < ISNULL(o.EndDate, '9999-12-31')
          AND o.StartDate < ISNULL(i.EndDate, '9999-12-31'))
        THROW 50011, 'Branch assignments of one employee must not overlap (ASG-01).', 1;

    -- Toi da 1 BranchManager dang lam co phan cong mo / chi nhanh (BRA-03)
    IF EXISTS (
        SELECT ba.BranchID
        FROM dbo.BRANCH_ASSIGNMENT ba
        JOIN dbo.EMPLOYEE e ON e.EmployeeID = ba.EmployeeID
        WHERE ba.EndDate IS NULL AND e.Role = 'BranchManager' AND e.Status = 'Working'
          AND ba.BranchID IN (SELECT BranchID FROM inserted WHERE EndDate IS NULL)
        GROUP BY ba.BranchID
        HAVING COUNT(*) > 1)
        THROW 50010, 'A branch can have at most one Branch Manager (BRA-03).', 1;
END;
GO

-- =========================================================================
-- 3. CA LAM, KHUNG GIO (ASG-02, OCC-01)
-- =========================================================================
CREATE OR ALTER TRIGGER dbo.TR_WorkShift_Guard ON dbo.WORK_SHIFT
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    -- Ca da duoc dung boi lich lam khong sua duoc (xoa da bi FK chan)
    IF EXISTS (
        SELECT 1 FROM deleted d
        JOIN inserted i ON i.ShiftID = d.ShiftID
        WHERE (i.ShiftName <> d.ShiftName OR i.StartTime <> d.StartTime OR i.EndTime <> d.EndTime)
          AND EXISTS (SELECT 1 FROM dbo.WORK_SCHEDULE ws WHERE ws.ShiftID = d.ShiftID))
        THROW 50020, 'A work shift used by a work schedule cannot be edited; create a new shift instead (ASG-02).', 1;

    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN dbo.WORK_SHIFT o ON o.ShiftID <> i.ShiftID
        WHERE i.StartTime < o.EndTime AND o.StartTime < i.EndTime)
        THROW 50021, 'Work shifts must not overlap (ASG-02).', 1;

    IF EXISTS (
        SELECT 1 FROM inserted i
        WHERE NOT EXISTS (SELECT 1 FROM dbo.TIME_SLOT t WHERE t.StartTime = i.StartTime)
           OR NOT EXISTS (SELECT 1 FROM dbo.TIME_SLOT t WHERE t.EndTime = i.EndTime))
        THROW 50022, 'The start and end times of a work shift must be time-slot boundaries (ASG-02).', 1;
END;
GO

CREATE OR ALTER TRIGGER dbo.TR_TimeSlot_Guard ON dbo.TIME_SLOT
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    IF EXISTS (
        SELECT 1 FROM deleted d
        JOIN inserted i ON i.TimeSlotID = d.TimeSlotID
        WHERE (i.StartTime <> d.StartTime OR i.EndTime <> d.EndTime)
          AND EXISTS (SELECT 1 FROM dbo.PT_APPOINTMENT a WHERE a.TimeSlotID = d.TimeSlotID))
        THROW 50023, 'A time slot used by a PT appointment cannot be edited (OCC-01).', 1;

    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN dbo.TIME_SLOT o ON o.TimeSlotID <> i.TimeSlotID
        WHERE i.StartTime < o.EndTime AND o.StartTime < i.EndTime)
        THROW 50024, 'Time slots must not overlap (OCC-01).', 1;
END;
GO

-- =========================================================================
-- 4. LICH LAM (ASG-03, ASG-04, EMP-05)
-- =========================================================================
CREATE OR ALTER TRIGGER dbo.TR_WorkSchedule_Rules ON dbo.WORK_SCHEDULE
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    -- Dong moi hoac doi nhan vien / ngay / ca
    DECLARE @changed TABLE (WorkScheduleID INT PRIMARY KEY, IsNew BIT NOT NULL);
    INSERT INTO @changed (WorkScheduleID, IsNew)
    SELECT i.WorkScheduleID, CASE WHEN d.WorkScheduleID IS NULL THEN 1 ELSE 0 END
    FROM inserted i
    LEFT JOIN deleted d ON d.WorkScheduleID = i.WorkScheduleID
    WHERE d.WorkScheduleID IS NULL
       OR i.EmployeeID <> d.EmployeeID OR i.WorkDate <> d.WorkDate OR i.ShiftID <> d.ShiftID;

    -- Lich da huy la cuoi (ASG-03)
    IF EXISTS (
        SELECT 1 FROM inserted i JOIN deleted d ON d.WorkScheduleID = i.WorkScheduleID
        WHERE d.Status = 'Cancelled'
          AND (i.Status <> 'Cancelled' OR i.EmployeeID <> d.EmployeeID OR i.WorkDate <> d.WorkDate OR i.ShiftID <> d.ShiftID))
        THROW 50032, 'A cancelled work schedule is final and cannot be changed (ASG-03).', 1;

    -- Khong doi nhan vien / ngay / ca khi con lich hen Booked (ASG-03, ASG-04)
    IF EXISTS (
        SELECT 1 FROM @changed c
        JOIN dbo.PT_APPOINTMENT a ON a.WorkScheduleID = c.WorkScheduleID
        WHERE c.IsNew = 0 AND a.Status = 'Booked')
        THROW 50033, 'The employee, date or shift of a work schedule cannot change while it has Booked appointments.', 1;

    -- Lich moi: nhan vien dang lam (EMP-05) va lich phai o trang thai Scheduled
    IF EXISTS (
        SELECT 1 FROM @changed c
        JOIN inserted i ON i.WorkScheduleID = c.WorkScheduleID
        JOIN dbo.EMPLOYEE e ON e.EmployeeID = i.EmployeeID
        WHERE c.IsNew = 1 AND (e.Status = 'Left' OR i.Status <> 'Scheduled'))
        THROW 50005, 'Work schedules are created with Status = Scheduled, and only for employees who are working (EMP-05).', 1;

    -- WorkDate nam trong mot phan cong cua nhan vien (ASG-03)
    IF EXISTS (
        SELECT 1 FROM @changed c
        JOIN inserted i ON i.WorkScheduleID = c.WorkScheduleID
        WHERE NOT EXISTS (
            SELECT 1 FROM dbo.BRANCH_ASSIGNMENT ba
            WHERE ba.EmployeeID = i.EmployeeID
              AND ba.StartDate <= i.WorkDate
              AND (ba.EndDate IS NULL OR i.WorkDate < ba.EndDate)))
        THROW 50030, 'WorkDate must lie within a branch assignment of the employee (ASG-03).', 1;

    -- Ca nam trong gio mo cua cua chi nhanh do (ASG-03)
    IF EXISTS (
        SELECT 1 FROM @changed c
        JOIN inserted i ON i.WorkScheduleID = c.WorkScheduleID
        JOIN dbo.WORK_SHIFT s ON s.ShiftID = i.ShiftID
        JOIN dbo.BRANCH_ASSIGNMENT ba
          ON ba.EmployeeID = i.EmployeeID AND ba.StartDate <= i.WorkDate
         AND (ba.EndDate IS NULL OR i.WorkDate < ba.EndDate)
        JOIN dbo.BRANCH b ON b.BranchID = ba.BranchID
        WHERE s.StartTime < b.OpenTime OR s.EndTime > b.CloseTime)
        THROW 50031, 'The shift must lie within the opening hours of the branch (ASG-03).', 1;

    -- Huy lich: huy truoc cac lich hen Booked cua lich do (CancelledBy = System); trigger cua
    -- PT_APPOINTMENT tra lai buoi (ASG-03). Procedure nen tu huy truoc de ghi dung CancelledAt.
    UPDATE a
       SET Status = 'Cancelled', CancelledBy = 'System', CancelledAt = GETDATE()
    FROM dbo.PT_APPOINTMENT a
    JOIN inserted i ON i.WorkScheduleID = a.WorkScheduleID
    JOIN deleted d  ON d.WorkScheduleID = i.WorkScheduleID
    WHERE d.Status = 'Scheduled' AND i.Status = 'Cancelled' AND a.Status = 'Booked';
END;
GO

-- =========================================================================
-- 5. GOI TAP, GOI DA MUA (PKG-03..07, PRC-02, PRC-03, PT-10, INV-03)
-- =========================================================================

-- DurationDays, TotalSessions (va PackageType) khong doi sau khi goi da ban (PKG-03)
CREATE OR ALTER TRIGGER dbo.TR_Package_Guard ON dbo.PACKAGE
AFTER UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN deleted d ON d.PackageID = i.PackageID
        WHERE (i.DurationDays <> d.DurationDays
            OR ISNULL(i.TotalSessions, -1) <> ISNULL(d.TotalSessions, -1)
            OR i.PackageType <> d.PackageType)
          AND EXISTS (SELECT 1 FROM dbo.PURCHASED_PACKAGE pp WHERE pp.PackageID = i.PackageID))
        THROW 50080, 'DurationDays, TotalSessions and PackageType cannot change after the package has been sold; create a new package (PKG-03).', 1;
END;
GO

CREATE OR ALTER TRIGGER dbo.TR_PurchasedPackage_Rules ON dbo.PURCHASED_PACKAGE
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    -- Cot snapshot / khoa khong doi (INV-03). Chi TrainerID (PT-10) va RemainingSessions (PKG-05) duoc cap nhat.
    IF EXISTS (
        SELECT 1 FROM inserted i JOIN deleted d ON d.PurchasedPackageID = i.PurchasedPackageID
        WHERE i.InvoiceID <> d.InvoiceID OR i.PackageID <> d.PackageID
           OR i.PricePaid <> d.PricePaid OR i.StartDate <> d.StartDate)
        THROW 50055, 'InvoiceID, PackageID, PricePaid and StartDate of a purchased package never change (INV-03).', 1;

    -- Hoa don co goi phai co hoi vien (PKG-04, INV-06)
    IF EXISTS (
        SELECT 1 FROM inserted i JOIN dbo.INVOICE v ON v.InvoiceID = i.InvoiceID
        WHERE v.MemberID IS NULL)
        THROW 50050, 'An invoice that sells a package must have a member; walk-in customers cannot buy packages (PKG-04, INV-06).', 1;

    -- TrainerID va RemainingSessions chi (va bat buoc) cho goi PT; RemainingSessions <= TotalSessions (PKG-05, PKG-07)
    IF EXISTS (
        SELECT 1 FROM inserted i JOIN dbo.PACKAGE p ON p.PackageID = i.PackageID
        WHERE NOT (
              (p.PackageType = 'PT'  AND i.TrainerID IS NOT NULL AND i.RemainingSessions IS NOT NULL
                                     AND i.RemainingSessions <= p.TotalSessions)
           OR (p.PackageType <> 'PT' AND i.TrainerID IS NULL AND i.RemainingSessions IS NULL)))
        THROW 50051, 'TrainerID and RemainingSessions are required for PT packages (RemainingSessions <= TotalSessions) and empty for other packages (PKG-05, PKG-07).', 1;

    -- Luc mua: RemainingSessions = TotalSessions (PKG-05), StartDate >= ngay hoa don (PKG-04),
    -- goi dang ban va PricePaid = gia hien tai (PRC-02, PRC-03)
    IF EXISTS (
        SELECT 1 FROM inserted i JOIN dbo.PACKAGE p ON p.PackageID = i.PackageID
        WHERE NOT EXISTS (SELECT 1 FROM deleted d WHERE d.PurchasedPackageID = i.PurchasedPackageID)
          AND p.PackageType = 'PT' AND i.RemainingSessions <> p.TotalSessions)
        THROW 50052, 'RemainingSessions is set to TotalSessions when a PT package is bought (PKG-05).', 1;

    IF EXISTS (
        SELECT 1 FROM inserted i JOIN dbo.INVOICE v ON v.InvoiceID = i.InvoiceID
        WHERE NOT EXISTS (SELECT 1 FROM deleted d WHERE d.PurchasedPackageID = i.PurchasedPackageID)
          AND i.StartDate < CAST(v.IssuedAt AS DATE))
        THROW 50054, 'StartDate of a purchased package is on or after the invoice date (PKG-04).', 1;

    IF EXISTS (
        SELECT 1 FROM inserted i JOIN dbo.PACKAGE p ON p.PackageID = i.PackageID
        WHERE NOT EXISTS (SELECT 1 FROM deleted d WHERE d.PurchasedPackageID = i.PurchasedPackageID)
          AND (p.IsOnSale = 0 OR i.PricePaid <> p.Price))
        THROW 50056, 'Only packages that are on sale can be sold, and PricePaid is the current package price (PRC-02, PRC-03).', 1;

    -- PT duoc gan (luc mua hoac khi doi PT): Role = PT, dang lam (PKG-07, EMP-05)
    IF EXISTS (
        SELECT 1 FROM inserted i
        LEFT JOIN deleted d ON d.PurchasedPackageID = i.PurchasedPackageID
        JOIN dbo.EMPLOYEE e ON e.EmployeeID = i.TrainerID
        WHERE (d.PurchasedPackageID IS NULL OR ISNULL(d.TrainerID, -1) <> i.TrainerID)
          AND (e.Role <> 'PT' OR e.Status <> 'Working'))
        THROW 50053, 'The assigned trainer must have Role = PT and Status = Working (PKG-07, EMP-05).', 1;

    -- Doi PT: lich hen Booked voi PT cu phai duoc huy truoc (PT-10)
    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN deleted d ON d.PurchasedPackageID = i.PurchasedPackageID
        JOIN dbo.PT_APPOINTMENT a ON a.PurchasedPackageID = i.PurchasedPackageID AND a.Status = 'Booked'
        JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = a.WorkScheduleID
        WHERE ISNULL(d.TrainerID, -1) <> ISNULL(i.TrainerID, -1)
          AND ws.EmployeeID <> i.TrainerID)
        THROW 50057, 'Cancel the Booked appointments with the old PT before changing the PT of a package (PT-10).', 1;
END;
GO

-- =========================================================================
-- 6. LICH HEN PT (PT-02..PT-07, PT-09, PKG-05)
--    Trigger nay cung cap nhat PURCHASED_PACKAGE.RemainingSessions bang conditional update:
--      them lich hen (Booked)  -> -1 ;  Booked -> Cancelled -> +1 ;  Booked -> Completed -> 0.
--    Cac rang buoc phu thuoc gio hien tai (chua bat dau, da ket thuc, ai duoc huy) nam o procedures/.
-- =========================================================================
CREATE OR ALTER TRIGGER dbo.TR_PTAppointment_Rules ON dbo.PT_APPOINTMENT
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    DECLARE @new TABLE (AppointmentID INT PRIMARY KEY);
    INSERT INTO @new (AppointmentID)
    SELECT i.AppointmentID FROM inserted i
    WHERE NOT EXISTS (SELECT 1 FROM deleted d WHERE d.AppointmentID = i.AppointmentID);

    -- ---- Lich hen moi ----
    IF EXISTS (SELECT 1 FROM inserted i JOIN @new n ON n.AppointmentID = i.AppointmentID WHERE i.Status <> 'Booked')
        THROW 50040, 'A PT appointment is created with Status = Booked (PT-05).', 1;

    -- Goi PT va lich lam thuoc PT duoc gan cho goi (PT-02)
    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN @new n ON n.AppointmentID = i.AppointmentID
        JOIN dbo.PURCHASED_PACKAGE pp ON pp.PurchasedPackageID = i.PurchasedPackageID
        JOIN dbo.PACKAGE p            ON p.PackageID = pp.PackageID
        JOIN dbo.WORK_SCHEDULE ws     ON ws.WorkScheduleID = i.WorkScheduleID
        WHERE p.PackageType <> 'PT' OR ws.EmployeeID <> pp.TrainerID)
        THROW 50041, 'A PT appointment uses a PT package and a work schedule of the PT assigned to that package (PT-02).', 1;

    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN @new n ON n.AppointmentID = i.AppointmentID
        JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = i.WorkScheduleID
        WHERE ws.Status <> 'Scheduled')
        THROW 50042, 'The work schedule of a PT appointment must have Status = Scheduled (PT-02, ASG-03).', 1;

    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN @new n ON n.AppointmentID = i.AppointmentID
        JOIN dbo.WORK_SCHEDULE ws ON ws.WorkScheduleID = i.WorkScheduleID
        JOIN dbo.WORK_SHIFT s     ON s.ShiftID = ws.ShiftID
        JOIN dbo.TIME_SLOT t      ON t.TimeSlotID = i.TimeSlotID
        WHERE t.StartTime < s.StartTime OR t.EndTime > s.EndTime)
        THROW 50043, 'The time slot must lie within the shift of the work schedule (PT-02).', 1;

    -- WorkDate trong han goi: StartDate <= WorkDate <= StartDate + DurationDays - 1 (PT-02, PKG-06)
    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN @new n ON n.AppointmentID = i.AppointmentID
        JOIN dbo.WORK_SCHEDULE ws     ON ws.WorkScheduleID = i.WorkScheduleID
        JOIN dbo.PURCHASED_PACKAGE pp ON pp.PurchasedPackageID = i.PurchasedPackageID
        JOIN dbo.PACKAGE p            ON p.PackageID = pp.PackageID
        WHERE ws.WorkDate < pp.StartDate
           OR ws.WorkDate > DATEADD(DAY, p.DurationDays - 1, pp.StartDate))
        THROW 50044, 'The work date must lie within the validity of the package (PT-02).', 1;

    -- ---- Cap nhat ----
    IF EXISTS (
        SELECT 1 FROM inserted i JOIN deleted d ON d.AppointmentID = i.AppointmentID
        WHERE i.PurchasedPackageID <> d.PurchasedPackageID OR i.WorkScheduleID <> d.WorkScheduleID
           OR i.TimeSlotID <> d.TimeSlotID)
        THROW 50046, 'The package, work schedule and time slot of an appointment cannot change; cancel and book again (PT-05).', 1;

    IF EXISTS (
        SELECT 1 FROM inserted i JOIN deleted d ON d.AppointmentID = i.AppointmentID
        WHERE d.Status IN ('Completed','Cancelled')
          AND (i.Status <> d.Status
            OR ISNULL(i.CommissionAmount, -1) <> ISNULL(d.CommissionAmount, -1)
            OR ISNULL(i.CancelledBy, '') <> ISNULL(d.CancelledBy, '')
            OR ISNULL(i.CancelledAt, '19000101') <> ISNULL(d.CancelledAt, '19000101')))
        THROW 50047, 'Completed and Cancelled appointments are final (PT-05).', 1;

    IF EXISTS (
        SELECT 1 FROM inserted i JOIN deleted d ON d.AppointmentID = i.AppointmentID
        WHERE d.Rating IS NOT NULL AND (i.Rating IS NULL OR i.Rating <> d.Rating))
        THROW 50048, 'A completed appointment can be rated at most once (PT-09).', 1;

    -- ---- So buoi con lai (PKG-05): conditional update, khong bao gio am ----
    DECLARE @delta TABLE (PurchasedPackageID INT PRIMARY KEY, Delta INT NOT NULL);
    INSERT INTO @delta (PurchasedPackageID, Delta)
    SELECT i.PurchasedPackageID,
           SUM(CASE WHEN d.AppointmentID IS NULL                          THEN -1
                    WHEN d.Status = 'Booked' AND i.Status = 'Cancelled'   THEN  1
                    ELSE 0 END)
    FROM inserted i
    LEFT JOIN deleted d ON d.AppointmentID = i.AppointmentID
    GROUP BY i.PurchasedPackageID;
    DELETE FROM @delta WHERE Delta = 0;

    DECLARE @expected INT = (SELECT COUNT(*) FROM @delta);
    IF @expected > 0
    BEGIN
        UPDATE pp
           SET RemainingSessions = pp.RemainingSessions + x.Delta
        FROM dbo.PURCHASED_PACKAGE pp
        JOIN @delta x ON x.PurchasedPackageID = pp.PurchasedPackageID
        JOIN dbo.PACKAGE p ON p.PackageID = pp.PackageID
        WHERE pp.RemainingSessions + x.Delta BETWEEN 0 AND p.TotalSessions;

        IF @@ROWCOUNT <> @expected
            THROW 50045, 'The package has no remaining sessions (PT-02, PKG-05).', 1;
    END
END;
GO

-- =========================================================================
-- 7. HOA DON (INV-03, INV-05, INV-09, PRC-02, PRC-03, STK-02)
--    TotalAmount, "it nhat 1 dong" va diem tich luy: procedures/ (sp_CreateInvoice, INV-07, INV-08, INV-10).
-- =========================================================================

-- Hoa don, dong hoa don khong sua / xoa (INV-03)
CREATE OR ALTER TRIGGER dbo.TR_Invoice_Immutable ON dbo.INVOICE
AFTER UPDATE, DELETE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (SELECT 1 FROM deleted)
        THROW 50060, 'Invoices are never edited or deleted (INV-03).', 1;
END;
GO

CREATE OR ALTER TRIGGER dbo.TR_InvoiceProductLine_Immutable ON dbo.INVOICE_PRODUCT_LINE
AFTER UPDATE, DELETE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (SELECT 1 FROM deleted)
        THROW 50060, 'Invoice product lines are never edited or deleted (INV-03).', 1;
END;
GO

CREATE OR ALTER TRIGGER dbo.TR_PurchasedPackage_NoDelete ON dbo.PURCHASED_PACKAGE
AFTER DELETE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (SELECT 1 FROM deleted)
        THROW 50060, 'Purchased packages are never deleted (INV-03).', 1;
END;
GO

-- Nguoi lap: Receptionist dang lam, co phan cong tai chi nhanh vao ngay lap (INV-05);
-- TierDiscountPercent = % cua hang hien tai cua hoi vien (INV-09)
CREATE OR ALTER TRIGGER dbo.TR_Invoice_Insert ON dbo.INVOICE
AFTER INSERT AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN dbo.EMPLOYEE e ON e.EmployeeID = i.EmployeeID
        WHERE e.Role <> 'Receptionist' OR e.Status <> 'Working'
           OR NOT EXISTS (
                SELECT 1 FROM dbo.BRANCH_ASSIGNMENT ba
                WHERE ba.EmployeeID = i.EmployeeID AND ba.BranchID = i.BranchID
                  AND ba.StartDate <= CAST(i.IssuedAt AS DATE)
                  AND (ba.EndDate IS NULL OR CAST(i.IssuedAt AS DATE) < ba.EndDate)))
        THROW 50061, 'An invoice is created by a working Receptionist assigned to the branch of the invoice (INV-05).', 1;

    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN dbo.MEMBER m      ON m.MemberID = i.MemberID
        JOIN dbo.MEMBER_TIER t ON t.TierID = m.TierID
        WHERE i.TierDiscountPercent <> t.DiscountPercent)
        THROW 50062, 'TierDiscountPercent is copied from the current tier of the member (INV-09).', 1;
END;
GO

-- Dong san pham: bien the dang ban, UnitPrice = gia hien tai (PRC-02, PRC-03);
-- tru ton kho cua chi nhanh hoa don bang conditional update, khong bao gio am (STK-02)
CREATE OR ALTER TRIGGER dbo.TR_InvoiceProductLine_Insert ON dbo.INVOICE_PRODUCT_LINE
AFTER INSERT AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN dbo.PRODUCT_VARIANT v ON v.VariantID = i.VariantID
        WHERE v.IsOnSale = 0 OR i.UnitPrice <> v.Price)
        THROW 50063, 'Only variants that are on sale can be sold, and UnitPrice is the current variant price (PRC-02, PRC-03).', 1;

    DECLARE @expected INT = (SELECT COUNT(*) FROM inserted);

    UPDATE inv
       SET QuantityOnHand = inv.QuantityOnHand - i.Quantity
    FROM dbo.BRANCH_INVENTORY inv
    JOIN dbo.INVOICE v ON v.BranchID = inv.BranchID
    JOIN inserted i    ON i.InvoiceID = v.InvoiceID AND i.VariantID = inv.VariantID
    WHERE inv.QuantityOnHand >= i.Quantity;

    IF @@ROWCOUNT <> @expected
        THROW 50064, 'The branch does not stock this variant or does not have enough quantity on hand (STK-02).', 1;
END;
GO

-- =========================================================================
-- 8. CHECK-IN (CHK-03, CHK-04)
-- =========================================================================
CREATE OR ALTER TRIGGER dbo.TR_CheckIn_Rules ON dbo.CHECK_IN
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;

    -- Cap nhat: chi duoc ghi CheckOutTime mot lan, cac cot khac khong doi (CHK-04)
    IF EXISTS (
        SELECT 1 FROM inserted i JOIN deleted d ON d.CheckInID = i.CheckInID
        WHERE i.MemberID <> d.MemberID OR i.BranchID <> d.BranchID OR i.CheckInTime <> d.CheckInTime
           OR (d.CheckOutTime IS NOT NULL AND (i.CheckOutTime IS NULL OR i.CheckOutTime <> d.CheckOutTime)))
        THROW 50073, 'Only CheckOutTime of a check-in can be set, and only once (CHK-04).', 1;

    DECLARE @new TABLE (CheckInID INT PRIMARY KEY);
    INSERT INTO @new (CheckInID)
    SELECT i.CheckInID FROM inserted i
    WHERE NOT EXISTS (SELECT 1 FROM deleted d WHERE d.CheckInID = i.CheckInID);
    IF NOT EXISTS (SELECT 1 FROM @new) RETURN;

    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN @new n         ON n.CheckInID = i.CheckInID
        JOIN dbo.MEMBER m   ON m.MemberID = i.MemberID
        JOIN dbo.ACCOUNT a  ON a.AccountID = m.AccountID
        WHERE a.Status <> 'Active')
        THROW 50070, 'A member whose account is Disabled cannot check in (CHK-03, ACC-08).', 1;

    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN @new n       ON n.CheckInID = i.CheckInID
        JOIN dbo.BRANCH b ON b.BranchID = i.BranchID
        WHERE CAST(i.CheckInTime AS TIME(0)) < b.OpenTime OR CAST(i.CheckInTime AS TIME(0)) >= b.CloseTime)
        THROW 50071, 'CheckInTime must be within the opening hours of the branch (CHK-04).', 1;

    -- Co it nhat 1 goi con han vao ngay check-in (CHK-03, PKG-06)
    IF EXISTS (
        SELECT 1 FROM inserted i
        JOIN @new n ON n.CheckInID = i.CheckInID
        WHERE NOT EXISTS (
            SELECT 1
            FROM dbo.INVOICE v
            JOIN dbo.PURCHASED_PACKAGE pp ON pp.InvoiceID = v.InvoiceID
            JOIN dbo.PACKAGE p            ON p.PackageID = pp.PackageID
            WHERE v.MemberID = i.MemberID
              AND pp.StartDate <= CAST(i.CheckInTime AS DATE)
              AND CAST(i.CheckInTime AS DATE) <= DATEADD(DAY, p.DurationDays - 1, pp.StartDate)))
        THROW 50072, 'The member has no purchased package valid on the check-in date (CHK-03).', 1;
END;
GO

-- =========================================================================
-- CON LAI LAM O procedures/ HOAC TANG SERVICE (phu thuoc gio hien tai hoac nhieu bang):
--  * Hoa don: it nhat 1 dong, TotalAmount = Subtotal - giam theo hang - DiscountAmount, diem va
--    nang hang trong cung transaction (INV-07, INV-08, INV-10, LOY-04, LOY-05): sp_CreateInvoice
--  * Dat lich PT truoc gio bat dau (PT-02), huy truoc gio bat dau tru Receptionist (PT-06),
--    xac nhan hoan thanh sau khi khung gio ket thuc (PT-07): sp_BookPTAppointment, sp_CancelPTAppointment,
--    sp_CompletePTAppointment, sp_RatePTAppointment
--  * Dieu chuyen (ASG-04), nghi viec (EMP-04), doi PT (PT-10): sp_TransferEmployee, sp_EmployeeLeave,
--    sp_ChangePackageTrainer
--  * ACC-02 "moi tai khoan co dung 1 chu": tao tai khoan va ho so trong cung transaction
--    (sp_CreateMember, sp_CreateEmployee); kiem tra bang vw_Account_Owner (OwnerType = 'None')
--  * Dong check-in luc dong cua (CHK-04, F1): sp_CloseOpenCheckIns; chot nam loyalty (LOY-06, F2):
--    sp_ApplyLoyaltyYearStart
-- =========================================================================
