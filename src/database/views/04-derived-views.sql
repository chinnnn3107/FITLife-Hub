-- =========================================================================
-- FITLife | views/04-derived-views.sql
-- Thuoc tinh dan xuat -> view / function (khong luu cot). Chay SAU schema/ va triggers/.
-- Chay lai nhieu lan duoc (CREATE OR ALTER).
--
-- Price dinh can xac nhan voi Dat (tai chinh):
--  * Moi so tien la VND, lam tron den dong (ROUND, half away from zero).
--  * Points tich luy = FLOOR((Subtotal - TierDiscountAmount) / 100000), tinh tren TUNG hoa don
--    (hoa don khach vang lai = 0 diem), cong don theo nam duong lich.
--  * GETDATE() la gio may chu: neu dung Docker, dat TZ=Asia/Ho_Chi_Minh cho container.
-- =========================================================================
USE FITLifeDB;
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- -------------------------------------------------------------------------
-- 1. Trang thai goi tap + so buoi da dung (PKG-05, PKG-06, PKG-07)
--    Ham nhan tham so @AsOfDate de kiem tra "con han vao ngay su dung".
--    UsedSessions la cot LUU (ver 1.3), do service cap nhat: +1 khi lich hen PT Completed hoac khi dung ve Spa.
--    View vw_Subscription_UsedSessionsCheck doi chieu voi so lich hen PT Completed (chi co nghia voi goi PT).
-- -------------------------------------------------------------------------
CREATE OR ALTER FUNCTION dbo.fn_Subscription_Status (@AsOfDate DATE)
RETURNS TABLE
AS
RETURN
(
    SELECT d.SubscriptionID,
           d.MemberID,
           ct.PackageID,
           g.ServiceType,
           d.StartDate,
           d.EndDate,
           d.TotalSessions,
           d.UsedSessions,
           CASE WHEN d.TotalSessions IS NULL THEN NULL
                ELSE d.TotalSessions - d.UsedSessions END AS RemainingSessions,
           CASE WHEN d.TotalSessions IS NOT NULL AND d.UsedSessions >= d.TotalSessions THEN 'OutOfSessions'
                WHEN @AsOfDate > d.EndDate THEN 'Expired'
                ELSE 'Valid' END AS Status
    FROM dbo.SUBSCRIPTION d
    JOIN dbo.INVOICE_LINE ct ON ct.InvoiceID = d.InvoiceID AND ct.LineID = d.LineID
    JOIN dbo.PACKAGE g ON g.PackageID = ct.PackageID
);
GO

CREATE OR ALTER VIEW dbo.vw_Subscription_Status AS
SELECT * FROM dbo.fn_Subscription_Status(CAST(GETDATE() AS DATE));
GO

-- -------------------------------------------------------------------------
-- 2. Thanh tien tung dong hoa don + hoa hong sales (INV-08)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_InvoiceLine AS
SELECT ct.InvoiceID,
       ct.LineID,
       ct.PackageID,
       ct.VariantID,
       ct.Quantity,
       ct.UnitPriceAtSale,
       ct.SalesCommissionRateApplied,
       CAST(ct.Quantity AS BIGINT) * ct.UnitPriceAtSale                                                                   AS LineTotal,
       CAST(ROUND(CAST(ct.Quantity AS BIGINT) * ct.UnitPriceAtSale * ct.SalesCommissionRateApplied / 100.0, 0) AS BIGINT) AS SalesCommission
FROM dbo.INVOICE_LINE ct;
GO

-- -------------------------------------------------------------------------
-- 3. Tong tien hoa don, giam gia theo hang, thue, diem tich luy
--    TotalPayable = (Subtotal - TierDiscountAmount) * (1 + VatPercent/100)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_Invoice_Totals AS
SELECT h.InvoiceID,
       h.MemberID,
       h.BranchID,
       h.CreatedByID,
       h.SellerID,
       h.TierID,
       h.TierDiscountPercent,
       h.VatPercent,
       h.PaymentDate,
       h.PaymentMethod,
       t.Subtotal,
       g.TierDiscountAmount,
       CAST(ROUND((t.Subtotal - g.TierDiscountAmount) * (1 + h.VatPercent / 100.0), 0) AS BIGINT) AS TotalPayable,
       CASE WHEN h.MemberID IS NULL THEN CAST(0 AS BIGINT)
            ELSE (t.Subtotal - g.TierDiscountAmount) / 100000 END AS PointsEarned   -- chia nguyen = FLOOR
FROM dbo.INVOICE h
CROSS APPLY (
    SELECT ISNULL(SUM(CAST(ct.Quantity AS BIGINT) * ct.UnitPriceAtSale), 0) AS Subtotal
    FROM dbo.INVOICE_LINE ct
    WHERE ct.InvoiceID = h.InvoiceID
) t
CROSS APPLY (
    SELECT CAST(ROUND(t.Subtotal * h.TierDiscountPercent / 100.0, 0) AS BIGINT) AS TierDiscountAmount
) g;
GO

-- -------------------------------------------------------------------------
-- 4. Points chu ky hoi vien theo nam (thay cho cot CurrentCyclePoints da bo) (LOY-02..04)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_Member_CyclePoints AS
SELECT v.MemberID,
       YEAR(v.PaymentDate) AS CycleYear,
       SUM(v.PointsEarned) AS CyclePoints
FROM dbo.vw_Invoice_Totals v
WHERE v.MemberID IS NOT NULL
GROUP BY v.MemberID, YEAR(v.PaymentDate);
GO

-- Points nam hien tai + hang dang luu + hang dat duoc theo diem (hang cao nhat co MinCyclePoints <= diem)
CREATE OR ALTER VIEW dbo.vw_Member_CurrentCyclePoints AS
SELECT hv.MemberID,
       hv.TierID                AS CurrentTierID,
       YEAR(GETDATE())          AS CycleYear,
       ISNULL(d.CyclePoints, 0) AS CurrentCyclePoints,
       hd.TierID                AS TierByPoints,
       hd.TierName              AS TierNameByPoints
FROM dbo.MEMBER hv
LEFT JOIN dbo.vw_Member_CyclePoints d ON d.MemberID = hv.MemberID AND d.CycleYear = YEAR(GETDATE())
OUTER APPLY (
    SELECT TOP 1 h.TierID, h.TierName
    FROM dbo.MEMBER_TIER h
    WHERE h.MinCyclePoints <= ISNULL(d.CyclePoints, 0)
    ORDER BY h.MinCyclePoints DESC
) hd;
GO

-- -------------------------------------------------------------------------
-- 5. Luong thuc lanh (PAY-02)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_Payroll_NetPay AS
SELECT b.PayrollID,
       b.EmployeeID,
       b.BranchID,
       b.PayMonth,
       b.BaseSalary,
       b.TotalCommission,
       b.Bonus,
       b.Deductions,
       b.BaseSalary + b.TotalCommission + b.Bonus - b.Deductions AS NetPay,
       b.Status,
       b.PaymentDate
FROM dbo.PAYROLL b;
GO

-- -------------------------------------------------------------------------
-- 6. Trang thai check-in va ton kho
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_CheckIn_Status AS
SELECT c.CheckInID,
       c.MemberID,
       c.BranchID,
       c.CheckInTime,
       c.CheckOutTime,
       CASE WHEN c.CheckOutTime IS NULL THEN 'InGym' ELSE 'CheckedOut' END AS Status
FROM dbo.CHECK_IN c;
GO

CREATE OR ALTER VIEW dbo.vw_Stock_Status AS
SELECT t.BranchID,
       t.VariantID,
       t.QuantityOnHand,
       t.MinimumQuantity,
       CASE WHEN t.QuantityOnHand > 0 THEN 'InStock' ELSE 'OutOfStock' END AS Status,   -- STK-01
       CASE WHEN t.QuantityOnHand <= t.MinimumQuantity THEN 1 ELSE 0 END AS NeedsRestock   -- canh bao nhap them
FROM dbo.BRANCH_STOCK t;
GO

-- -------------------------------------------------------------------------
-- 7. Nguon tinh hoa hong / thu lao theo (nhan vien, chi nhanh, thang) (SCM, PT-10, YGA-06, PAY-03)
--    PAYROLL.TotalCommission duoc chot luc tinh luong; cac view nay la nguon de tinh va de doi chieu.
--    Month quy ve dang 'MM/YYYY' nhu PAYROLL.PayMonth.
--    Month cua buoi PT / Yoga lay theo AppointmentDate / SessionDate (khong co cot thoi diem xac nhan).
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_Commission_Detail AS
-- a) Hoa hong ban hang: nhan vien ban cua hoa don, chi nhanh lap hoa don
SELECT h.SellerID AS EmployeeID,
       h.BranchID,
       RIGHT('0' + CAST(MONTH(h.PaymentDate) AS VARCHAR(2)), 2) + '/' + CAST(YEAR(h.PaymentDate) AS VARCHAR(4)) AS PayMonth,
       'Sales'                                                                                                  AS CommissionType,
       v.SalesCommission                                                                                        AS Amount
FROM dbo.vw_InvoiceLine v
JOIN dbo.INVOICE h ON h.InvoiceID = v.InvoiceID
UNION ALL
-- b) Hoa hong buoi PT: (don gia dong goi PT / so buoi) x ty le PTCommission hieu luc ngay hen
SELECT pc.TrainerID,
       l.BranchID,
       RIGHT('0' + CAST(MONTH(l.AppointmentDate) AS VARCHAR(2)), 2) + '/' + CAST(YEAR(l.AppointmentDate) AS VARCHAR(4)),
       'PT',
       CAST(ROUND(CAST(ct.UnitPriceAtSale AS DECIMAL(18,2)) / dk.TotalSessions * tt.Value / 100.0, 0) AS BIGINT)
FROM dbo.PT_APPOINTMENT l
JOIN dbo.PT_ASSIGNMENT pc    ON pc.PTAssignmentID = l.PTAssignmentID
JOIN dbo.SUBSCRIPTION dk     ON dk.SubscriptionID = pc.SubscriptionID
JOIN dbo.INVOICE_LINE ct ON ct.InvoiceID = dk.InvoiceID AND ct.LineID = dk.LineID
JOIN dbo.AGREEMENT tt ON tt.EmployeeID = pc.TrainerID
                             AND tt.AgreementType = 'PTCommission'
                             AND CAST(l.AppointmentDate AS DATE) >= tt.EffectiveFrom
                             AND (tt.EffectiveTo IS NULL OR CAST(l.AppointmentDate AS DATE) <= tt.EffectiveTo)
WHERE l.Status = 'Completed'
UNION ALL
-- c) Weekday lao Yoga: khoan co dinh theo thoa thuan YogaFee hieu luc ngay hoc
SELECT b.CoachID,
       ly.BranchID,
       RIGHT('0' + CAST(MONTH(b.SessionDate) AS VARCHAR(2)), 2) + '/' + CAST(YEAR(b.SessionDate) AS VARCHAR(4)),
       'Yoga',
       CAST(ROUND(tt.Value, 0) AS BIGINT)
FROM dbo.YOGA_SESSION b
JOIN dbo.YOGA_CLASS_SCHEDULE ly ON ly.YogaClassScheduleID = b.YogaClassScheduleID
JOIN dbo.AGREEMENT tt ON tt.EmployeeID = b.CoachID
                             AND tt.AgreementType = 'YogaFee'
                             AND b.SessionDate >= tt.EffectiveFrom
                             AND (tt.EffectiveTo IS NULL OR b.SessionDate <= tt.EffectiveTo)
WHERE b.Status = 'Completed';
GO

CREATE OR ALTER VIEW dbo.vw_Commission_ByMonth AS
SELECT EmployeeID, BranchID, PayMonth, SUM(Amount) AS RecomputedCommission
FROM dbo.vw_Commission_Detail
GROUP BY EmployeeID, BranchID, PayMonth;
GO

-- Doi chieu TotalCommission da chot voi gia tri tinh lai tu nguon; Difference <> 0 la can dieu tra
CREATE OR ALTER VIEW dbo.vw_Payroll_Reconciliation AS
SELECT b.PayrollID, b.EmployeeID, b.BranchID, b.PayMonth, b.Status,
       b.TotalCommission,
       ISNULL(t.RecomputedCommission, 0)                     AS RecomputedCommission,
       b.TotalCommission - ISNULL(t.RecomputedCommission, 0) AS Difference
FROM dbo.PAYROLL b
LEFT JOIN dbo.vw_Commission_ByMonth t
       ON t.EmployeeID = b.EmployeeID AND t.BranchID = b.BranchID AND t.PayMonth = b.PayMonth;
GO

-- Doi chieu UsedSessions da luu voi so lich hen PT Completed (chi goi loai PT). Difference <> 0 la can dieu tra.
CREATE OR ALTER VIEW dbo.vw_Subscription_UsedSessionsCheck AS
SELECT d.SubscriptionID,
       d.UsedSessions,
       ISNULL(u.CompletedAppointments, 0)                  AS CompletedAppointments,
       d.UsedSessions - ISNULL(u.CompletedAppointments, 0) AS Difference
FROM dbo.SUBSCRIPTION d
JOIN dbo.INVOICE_LINE ct ON ct.InvoiceID = d.InvoiceID AND ct.LineID = d.LineID
JOIN dbo.PACKAGE g ON g.PackageID = ct.PackageID AND g.ServiceType = 'PT'
OUTER APPLY (
    SELECT COUNT(*) AS CompletedAppointments
    FROM dbo.PT_APPOINTMENT l
    JOIN dbo.PT_ASSIGNMENT pc ON pc.PTAssignmentID = l.PTAssignmentID
    WHERE pc.SubscriptionID = d.SubscriptionID AND l.Status = 'Completed'
) u;
GO
