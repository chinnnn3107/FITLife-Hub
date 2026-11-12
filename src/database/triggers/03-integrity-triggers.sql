-- =========================================================================
-- FITLife | triggers/03-integrity-triggers.sql
-- Trigger kiem tra vai tro / tinh nhat quan giua cac bang (luat CHECK/UNIQUE khong lam duoc).
-- Chay SAU schema/02-unique-indexed-views.sql. Chay lai nhieu lan duoc (CREATE OR ALTER).
-- Ma loi THROW 50001-50014; backend doi thanh 409 BUSINESS_RULE_VIOLATION.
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
-- B. TRIGGER
-- =========================================================================

-- B1. Tai khoan hoi vien: Role = Member va khong dong thoi thuoc nhan vien (ACC-02)
CREATE OR ALTER TRIGGER dbo.TR_Member_Account ON dbo.MEMBER
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.ACCOUNT t ON t.AccountID = i.AccountID
        WHERE t.Role <> 'Member'
           OR EXISTS (SELECT 1 FROM dbo.EMPLOYEE n WHERE n.AccountID = i.AccountID))
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50001, 'A member account must have Role = Member and must not belong to an employee.', 1;
    END
END;
GO

-- B2. Tai khoan nhan vien: Role phai trung Position va khong thuoc hoi vien (ACC-02)
CREATE OR ALTER TRIGGER dbo.TR_Employee_Account ON dbo.EMPLOYEE
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.ACCOUNT t ON t.AccountID = i.AccountID
        WHERE t.Role <> i.Position
           OR EXISTS (SELECT 1 FROM dbo.MEMBER h WHERE h.AccountID = i.AccountID))
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50002, 'The account Role must match the employee Position and must not belong to a member.', 1;
    END
END;
GO

-- B3. Quan ly chi nhanh phai co Position = BranchManager (BRA-03)
CREATE OR ALTER TRIGGER dbo.TR_Branch_Manager ON dbo.BRANCH
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.EMPLOYEE n ON n.EmployeeID = i.ManagerID
        WHERE n.Position <> 'BranchManager')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50003, 'The branch manager must have Position = BranchManager.', 1;
    END
END;
GO

-- B4. Chi nhan vien chuc vu PT moi duoc phan cong PT
CREATE OR ALTER TRIGGER dbo.TR_PTAssignment_Employee ON dbo.PT_ASSIGNMENT
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.EMPLOYEE n ON n.EmployeeID = i.TrainerID
        WHERE n.Position <> 'PT')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50004, 'The assigned employee must have Position = PT.', 1;
    END
END;
GO

-- B5. Chi giao vien Yoga moi day buoi hoc Yoga
CREATE OR ALTER TRIGGER dbo.TR_YogaSession_Coach ON dbo.YOGA_SESSION
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.EMPLOYEE n ON n.EmployeeID = i.CoachID
        WHERE n.Position <> 'YogaCoach')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50005, 'The instructor must have Position = YogaCoach.', 1;
    END
END;
GO

-- B6. Subscription phai tro vao dong hoa don la GOI TAP va cung hoi vien voi hoa don
CREATE OR ALTER TRIGGER dbo.TR_Subscription_Invoice ON dbo.SUBSCRIPTION
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.INVOICE_LINE ct ON ct.InvoiceID = i.InvoiceID AND ct.LineID = i.LineID
        JOIN dbo.INVOICE h ON h.InvoiceID = i.InvoiceID
        WHERE ct.PackageID IS NULL
           OR h.MemberID IS NULL
           OR h.MemberID <> i.MemberID)
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50006, 'A subscription must reference an invoice line for a package and belong to the invoice member.', 1;
    END
END;
GO

-- B7. Giao dich XUAT kho phai khop dong hoa don (san pham, so luong, chi nhanh) (STK-04)
CREATE OR ALTER TRIGGER dbo.TR_StockTransaction_Out ON dbo.STOCK_TRANSACTION
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.INVOICE_LINE ct ON ct.InvoiceID = i.InvoiceID AND ct.LineID = i.LineID
        JOIN dbo.INVOICE h ON h.InvoiceID = i.InvoiceID
        WHERE i.TransactionType = 'StockOut'
          AND (ct.VariantID IS NULL
               OR ct.VariantID <> i.VariantID
               OR ct.Quantity <> i.Quantity
               OR h.BranchID <> i.BranchID))
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50007, 'A stock-out transaction must match the product, quantity and branch of the invoice line.', 1;
    END
END;
GO

-- B8. ServiceType thoa thuan phai hop voi chuc vu (AGR-02)
CREATE OR ALTER TRIGGER dbo.TR_Agreement_Position ON dbo.AGREEMENT
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.EMPLOYEE n ON n.EmployeeID = i.EmployeeID
        WHERE (i.AgreementType = 'PTCommission'  AND n.Position <> 'PT')
           OR (i.AgreementType = 'YogaFee' AND n.Position <> 'YogaCoach')
           OR (i.AgreementType = 'Salary'      AND n.Position = 'YogaCoach'))
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50008, 'The agreement type does not match the employee position.', 1;
    END
END;
GO

-- B9. Chi duoc danh gia lich hen da Completed
CREATE OR ALTER TRIGGER dbo.TR_Feedback_Completed ON dbo.FEEDBACK
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.PT_APPOINTMENT l ON l.AppointmentID = i.AppointmentID
        WHERE l.Status <> 'Completed')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50009, 'Only completed appointments can be rated.', 1;
    END
END;
GO

-- B10. Chi le tan duoc lap hoa don (INV-05)
CREATE OR ALTER TRIGGER dbo.TR_Invoice_CreatedBy ON dbo.INVOICE
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.EMPLOYEE n ON n.EmployeeID = i.CreatedByID
        WHERE n.Position <> 'Receptionist')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50010, 'The employee issuing an invoice must have Position = Receptionist.', 1;
    END
END;
GO

-- B11. Phan cong PT chi gan voi dang ky goi loai PT (PT-02)
CREATE OR ALTER TRIGGER dbo.TR_PTAssignment_PTPackage ON dbo.PT_ASSIGNMENT
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.SUBSCRIPTION d       ON d.SubscriptionID = i.SubscriptionID
        JOIN dbo.INVOICE_LINE ct  ON ct.InvoiceID = d.InvoiceID AND ct.LineID = d.LineID
        JOIN dbo.PACKAGE g          ON g.PackageID = ct.PackageID
        WHERE g.ServiceType <> 'PT')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50011, 'PT assignment only applies to subscriptions of ServiceType PT.', 1;
    END
END;
GO

-- B12. Dang ky buoi Yoga chi dung dang ky goi loai Yoga (YGA-03)
CREATE OR ALTER TRIGGER dbo.TR_YogaParticipation_YogaPackage ON dbo.YOGA_PARTICIPATION
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.SUBSCRIPTION d       ON d.SubscriptionID = i.SubscriptionID
        JOIN dbo.INVOICE_LINE ct  ON ct.InvoiceID = d.InvoiceID AND ct.LineID = d.LineID
        JOIN dbo.PACKAGE g          ON g.PackageID = ct.PackageID
        WHERE g.ServiceType <> 'Yoga')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50012, 'Yoga sessions can only be registered with a Yoga package.', 1;
    END
END;
GO

-- B13. In kho (In) chi do quan ly chi nhanh hoac le tan thuc hien (STK-03)
CREATE OR ALTER TRIGGER dbo.TR_StockTransaction_In ON dbo.STOCK_TRANSACTION
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.EMPLOYEE n ON n.EmployeeID = i.EmployeeID
        WHERE i.TransactionType = 'StockIn'
          AND n.Position NOT IN ('BranchManager', 'Receptionist'))
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50013, 'Stock-in can only be done by a branch manager or receptionist.', 1;
    END
END;
GO

-- B14. Bang luong da thanh toan la chung tu chi tra: khong duoc sua (PAY-04)
CREATE OR ALTER TRIGGER dbo.TR_Payroll_Paid ON dbo.PAYROLL
AFTER UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (SELECT 1 FROM deleted d WHERE d.Status = 'Paid')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50014, 'A paid payroll cannot be modified.', 1;
    END
END;
GO

-- =========================================================================
-- CON LAI LAM O TANG SERVICE (trong transaction, khoa dong bang UPDLOCK/HOLDLOCK):
--  * So dang ky Yoga khong vuot YOGA_CLASS_SCHEDULE.Capacity
--  * SUBSCRIPTION.UsedSessions: service tang +1 khi lich hen PT Completed hoac khi dung ve Spa (doi chieu: vw_Subscription_UsedSessionsCheck)
--  * Cap nhat BRANCH_STOCK.QuantityOnHand cung luc voi ghi STOCK_TRANSACTION
--  * Quan ly chi nhanh phai dang duoc phan cong tai chi nhanh do
--  * Phan cong chi nhanh / thoa thuan khong chong lan trong lich su
--  * Tier hoi vien va CyclePoints: xem view vw_Member_CurrentCyclePoints
--  * PAYROLL: Deductions <= BaseSalary + TotalCommission + Bonus (CHECK CK_PAY_Deductions); TotalCommission do service ghi khi tinh luong, doi chieu bang vw_Payroll_Reconciliation
-- =========================================================================
