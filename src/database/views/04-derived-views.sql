-- =========================================================================
-- FITLife | views/04-derived-views.sql
-- Du lieu dan xuat (Section 4.4 Conceptual and Logical Design v1.2) -> view / function, khong luu cot.
-- Chay SAU schema/ va triggers/. Chay lai nhieu lan duoc (CREATE OR ALTER).
--
-- Quy uoc tinh toan (INV-08, LOY-02):
--  * Moi so tien la VND, khong co phan thap phan; giam theo hang = ROUND(Subtotal x % / 100) (half away from zero).
--  * Diem cua 1 hoa don hoi vien = FLOOR(TotalAmount / 100,000); hoa don khach vang lai = 0 diem.
--  * Gio hien tai luon la gio Viet Nam: DATEADD(HOUR, 7, GETUTCDATE()). Khong dung GETDATE(): Azure SQL chay gio UTC.
-- =========================================================================
USE FITLifeDB;
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- -------------------------------------------------------------------------
-- 1. Cong thuc dung chung (de procedures/ va view tinh giong nhau)
-- -------------------------------------------------------------------------
CREATE OR ALTER FUNCTION dbo.fn_TierDiscountAmount (@Subtotal BIGINT, @TierDiscountPercent INT)
RETURNS BIGINT
WITH SCHEMABINDING
AS
BEGIN
    RETURN CAST(ROUND(@Subtotal * @TierDiscountPercent / 100.0, 0) AS BIGINT);
END;
GO

CREATE OR ALTER FUNCTION dbo.fn_InvoicePoints (@TotalAmount BIGINT)
RETURNS INT
WITH SCHEMABINDING
AS
BEGIN
    RETURN CAST(@TotalAmount / 100000 AS INT);   -- chia nguyen = lam tron xuong voi so khong am (LOY-02)
END;
GO

-- -------------------------------------------------------------------------
-- 2. Goi da mua: chu goi, [StartDate] = ngay hoa don, [EndDate], trang thai theo ngay (PKG-04, PKG-06)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_PurchasedPackage AS
SELECT pp.PurchasedPackageID,
       pp.InvoiceID,
       v.MemberID,                                                    -- chu goi = thanh vien cua hoa don
       v.BranchID                                     AS SoldAtBranchID,
       v.IssuedAt,
       pp.PackageID,
       p.PackageName,
       p.PackageType,
       p.DurationDays,
       p.TotalSessions,
       pp.PricePaid,
       CAST(v.IssuedAt AS DATE)                                     AS StartDate,   -- [StartDate]
       DATEADD(DAY, p.DurationDays - 1, CAST(v.IssuedAt AS DATE))   AS EndDate,     -- [EndDate]
       pp.RemainingSessions,
       pp.PlanURL
FROM dbo.PURCHASED_PACKAGE pp
JOIN dbo.INVOICE v ON v.InvoiceID = pp.InvoiceID
JOIN dbo.PACKAGE p ON p.PackageID = pp.PackageID;
GO

-- State: Valid / Expired / UsedUp (goi PT, Spa het buoi); khong co NotStarted vi goi kich hoat ngay mua (PKG-06).
-- IsValid = con han vao @AsOfDate (dung cho check-in). Goi mua sau @AsOfDate khong duoc tra ve.
CREATE OR ALTER FUNCTION dbo.fn_PurchasedPackage_State (@AsOfDate DATE)
RETURNS TABLE
AS
RETURN
SELECT x.*,
       CASE WHEN @AsOfDate > x.EndDate         THEN 'Expired'
            WHEN x.RemainingSessions = 0       THEN 'UsedUp'
            ELSE 'Valid' END                   AS State,
       CASE WHEN @AsOfDate <= x.EndDate THEN 1 ELSE 0 END AS IsValid
FROM dbo.vw_PurchasedPackage x
WHERE x.StartDate <= @AsOfDate;
GO

CREATE OR ALTER VIEW dbo.vw_PurchasedPackage_Today AS
SELECT * FROM dbo.fn_PurchasedPackage_State(CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE));
GO

-- -------------------------------------------------------------------------
-- 3. Hoa don: tam tinh, giam theo hang, doi chieu TotalAmount, diem (INV-08, LOY-02)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_InvoiceProductLine AS
SELECT l.InvoiceID, l.VariantID, pr.ProductID, pr.ProductName, v.Size, v.Flavour, v.Colour,
       l.Quantity, l.UnitPrice,
       CAST(l.Quantity AS BIGINT) * l.UnitPrice AS LineAmount
FROM dbo.INVOICE_PRODUCT_LINE l
JOIN dbo.PRODUCT_VARIANT v ON v.VariantID = l.VariantID
JOIN dbo.PRODUCT pr        ON pr.ProductID = v.ProductID;
GO

CREATE OR ALTER VIEW dbo.vw_Invoice_Totals AS
SELECT i.InvoiceID,
       i.BranchID,
       i.EmployeeID,
       i.MemberID,
       i.IssuedAt,
       i.PaymentMethod,
       s.PackageSubtotal,
       s.ProductSubtotal,
       s.PackageSubtotal + s.ProductSubtotal                                             AS Subtotal,
       i.TierDiscountPercent,
       dbo.fn_TierDiscountAmount(s.PackageSubtotal + s.ProductSubtotal, i.TierDiscountPercent) AS TierDiscountAmount,
       i.DiscountAmount,
       i.TotalAmount,
       s.PackageSubtotal + s.ProductSubtotal
         - dbo.fn_TierDiscountAmount(s.PackageSubtotal + s.ProductSubtotal, i.TierDiscountPercent)
         - i.DiscountAmount                                                              AS ComputedTotal,
       s.LineCount,
       CASE WHEN i.MemberID IS NULL THEN 0 ELSE dbo.fn_InvoicePoints(i.TotalAmount) END  AS PointsEarned
FROM dbo.INVOICE i
CROSS APPLY (
    SELECT ISNULL((SELECT SUM(pp.PricePaid) FROM dbo.PURCHASED_PACKAGE pp WHERE pp.InvoiceID = i.InvoiceID), 0) AS PackageSubtotal,
           ISNULL((SELECT SUM(CAST(l.Quantity AS BIGINT) * l.UnitPrice) FROM dbo.INVOICE_PRODUCT_LINE l WHERE l.InvoiceID = i.InvoiceID), 0) AS ProductSubtotal,
           (SELECT COUNT(*) FROM dbo.PURCHASED_PACKAGE pp WHERE pp.InvoiceID = i.InvoiceID)
         + (SELECT COUNT(*) FROM dbo.INVOICE_PRODUCT_LINE l WHERE l.InvoiceID = i.InvoiceID) AS LineCount
) s;
GO

-- Hoa don sai: TotalAmount khac cong thuc hoac khong co dong nao (INV-07, INV-08). Phai rong.
CREATE OR ALTER VIEW dbo.vw_Invoice_Inconsistent AS
SELECT * FROM dbo.vw_Invoice_Totals
WHERE TotalAmount <> ComputedTotal OR LineCount = 0;
GO

-- -------------------------------------------------------------------------
-- 4. Loyalty: doi chieu diem luu voi hoa don (LOY-07), hang dat duoc theo diem (LOY-05)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_Member_Loyalty AS
SELECT m.MemberID,
       m.FullName,
       m.TierID,
       t.TierName,
       t.DiscountPercent,
       m.LoyaltyPoints,
       m.PointsYear,
       ISNULL(p.PointsFromInvoices, 0)                    AS PointsFromInvoices,
       m.LoyaltyPoints - ISNULL(p.PointsFromInvoices, 0)  AS Difference,     -- phai = 0 (LOY-07)
       tp.TierID                                          AS TierIDByPoints,
       tp.TierName                                        AS TierNameByPoints
FROM dbo.MEMBER m
JOIN dbo.MEMBER_TIER t ON t.TierID = m.TierID
OUTER APPLY (
    SELECT SUM(dbo.fn_InvoicePoints(i.TotalAmount)) AS PointsFromInvoices
    FROM dbo.INVOICE i
    WHERE i.MemberID = m.MemberID AND YEAR(i.IssuedAt) = m.PointsYear
) p
OUTER APPLY (
    SELECT TOP (1) t2.TierID, t2.TierName
    FROM dbo.MEMBER_TIER t2
    WHERE t2.MinYearlyPoints <= m.LoyaltyPoints
    ORDER BY t2.MinYearlyPoints DESC
) tp;
GO

-- Phan bo hoi vien theo hang (E3)
CREATE OR ALTER VIEW dbo.vw_MemberTier_Distribution AS
SELECT t.TierID, t.TierName, t.TierRank, COUNT(m.MemberID) AS MemberCount
FROM dbo.MEMBER_TIER t
LEFT JOIN dbo.MEMBER m ON m.TierID = t.TierID
GROUP BY t.TierID, t.TierName, t.TierRank;
GO

-- -------------------------------------------------------------------------
-- 5. Tai khoan: chu so huu (ACC-02). OwnerType = 'None' la tai khoan mo coi (phai rong).
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_Account_Owner AS
SELECT a.AccountID, a.Email, a.Role, a.Status, a.CreatedAt,
       CASE WHEN m.MemberID IS NOT NULL AND e.EmployeeID IS NOT NULL THEN 'Both'
            WHEN m.MemberID IS NOT NULL THEN 'Member'
            WHEN e.EmployeeID IS NOT NULL THEN 'Employee'
            ELSE 'None' END AS OwnerType,
       m.MemberID, e.EmployeeID,
       COALESCE(m.FullName, e.FullName) AS FullName
FROM dbo.ACCOUNT a
LEFT JOIN dbo.MEMBER m   ON m.AccountID = a.AccountID
LEFT JOIN dbo.EMPLOYEE e ON e.AccountID = a.AccountID;
GO

-- -------------------------------------------------------------------------
-- 6. Nhan vien: chi nhanh hien tai, quan ly chi nhanh (BRA-03), lich lam (G1)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_Employee_CurrentBranch AS
SELECT e.EmployeeID, e.FullName, e.Role, e.Status,
       ba.BranchAssignmentID, ba.BranchID, b.BranchName, ba.StartDate
FROM dbo.EMPLOYEE e
LEFT JOIN dbo.BRANCH_ASSIGNMENT ba ON ba.EmployeeID = e.EmployeeID AND ba.EndDate IS NULL
LEFT JOIN dbo.BRANCH b             ON b.BranchID = ba.BranchID;
GO

CREATE OR ALTER VIEW dbo.vw_Branch_Manager AS
SELECT b.BranchID, b.BranchName, e.EmployeeID AS ManagerID, e.FullName AS ManagerName
FROM dbo.BRANCH b
LEFT JOIN dbo.BRANCH_ASSIGNMENT ba ON ba.BranchID = b.BranchID AND ba.EndDate IS NULL
                                  AND EXISTS (SELECT 1 FROM dbo.EMPLOYEE x
                                              WHERE x.EmployeeID = ba.EmployeeID
                                                AND x.Role = 'BranchManager' AND x.Status = 'Working')
LEFT JOIN dbo.EMPLOYEE e ON e.EmployeeID = ba.EmployeeID;
GO

-- Chi nhanh cua lich lam = chi nhanh cua phan cong phu WorkDate (ASG-03)
CREATE OR ALTER VIEW dbo.vw_WorkSchedule_Detail AS
SELECT ws.WorkScheduleID, ws.EmployeeID, e.FullName AS EmployeeName, e.Role,
       ws.WorkDate, ws.Status,
       ws.ShiftID, s.ShiftName, s.StartTime, s.EndTime,
       ba.BranchID, b.BranchName
FROM dbo.WORK_SCHEDULE ws
JOIN dbo.EMPLOYEE e   ON e.EmployeeID = ws.EmployeeID
JOIN dbo.WORK_SHIFT s ON s.ShiftID = ws.ShiftID
OUTER APPLY (
    SELECT TOP (1) a.BranchID FROM dbo.BRANCH_ASSIGNMENT a
    WHERE a.EmployeeID = ws.EmployeeID AND a.StartDate <= ws.WorkDate
      AND (a.EndDate IS NULL OR ws.WorkDate < a.EndDate)
) ba
LEFT JOIN dbo.BRANCH b ON b.BranchID = ba.BranchID;
GO

-- -------------------------------------------------------------------------
-- 7. Lich hen PT: ngay, gio, chi nhanh buoi tap (PT-08), hoi vien; khung gio trong (PT-04)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_PTAppointment_Detail AS
SELECT a.AppointmentID,
       a.PurchasedPackageID,
       v.MemberID,
       m.FullName                                          AS MemberName,
       ws.EmployeeID                                       AS TrainerID,
       e.FullName                                          AS TrainerName,
       a.WorkScheduleID,
       ws.WorkDate,
       a.TimeSlotID,
       t.StartTime,
       t.EndTime,
       CAST(ws.WorkDate AS DATETIME) + CAST(t.StartTime AS DATETIME) AS StartsAt,
       CAST(ws.WorkDate AS DATETIME) + CAST(t.EndTime AS DATETIME)   AS EndsAt,
       wd.BranchID,                                        -- PT-08: khong luu
       wd.BranchName,
       a.Status, a.Rating, a.CancelledBy, a.CancelledAt, a.CommissionAmount, a.Note
FROM dbo.PT_APPOINTMENT a
JOIN dbo.WORK_SCHEDULE ws          ON ws.WorkScheduleID = a.WorkScheduleID
JOIN dbo.vw_WorkSchedule_Detail wd ON wd.WorkScheduleID = a.WorkScheduleID
JOIN dbo.TIME_SLOT t               ON t.TimeSlotID = a.TimeSlotID
JOIN dbo.EMPLOYEE e                ON e.EmployeeID = ws.EmployeeID
JOIN dbo.PURCHASED_PACKAGE pp      ON pp.PurchasedPackageID = a.PurchasedPackageID
JOIN dbo.INVOICE v                 ON v.InvoiceID = pp.InvoiceID
JOIN dbo.MEMBER m                  ON m.MemberID = v.MemberID;
GO

-- Khung gio trong: khung gio nam trong ca cua moi lich Scheduled cua moi PT dang lam, tru khung da co lich hen
-- chua huy (PT-04). Hoi vien loc theo chi nhanh, ngay, PT; service loc them han goi va "chua bat dau".
CREATE OR ALTER VIEW dbo.vw_PT_FreeSlot AS
SELECT ws.WorkScheduleID, ws.EmployeeID AS TrainerID, ws.WorkDate, wd.BranchID,
       t.TimeSlotID, t.StartTime, t.EndTime,
       CAST(ws.WorkDate AS DATETIME) + CAST(t.StartTime AS DATETIME) AS StartsAt
FROM dbo.WORK_SCHEDULE ws
JOIN dbo.EMPLOYEE e                ON e.EmployeeID = ws.EmployeeID AND e.Role = 'PT' AND e.Status = 'Working'
JOIN dbo.WORK_SHIFT s              ON s.ShiftID = ws.ShiftID
JOIN dbo.vw_WorkSchedule_Detail wd ON wd.WorkScheduleID = ws.WorkScheduleID
JOIN dbo.TIME_SLOT t               ON t.StartTime >= s.StartTime AND t.EndTime <= s.EndTime
WHERE ws.Status = 'Scheduled'
  AND NOT EXISTS (SELECT 1 FROM dbo.PT_APPOINTMENT a
                  WHERE a.WorkScheduleID = ws.WorkScheduleID AND a.TimeSlotID = t.TimeSlotID
                    AND a.Status <> 'Cancelled');
GO

-- -------------------------------------------------------------------------
-- 8. Hoa hong PT, luong (PT-08, SAL-02..04, C3, C4, D11, E6)
-- -------------------------------------------------------------------------
-- Hoa hong theo PT + chi nhanh buoi tap + thang cua buoi tap (SAL-03)
CREATE OR ALTER VIEW dbo.vw_PT_MonthlyCommission AS
SELECT d.TrainerID,
       d.TrainerName,
       d.BranchID,
       YEAR(d.WorkDate)          AS [Year],
       MONTH(d.WorkDate)         AS [Month],
       COUNT(*)                  AS CompletedSessions,
       SUM(d.CommissionAmount)   AS TotalCommission,
       COUNT(d.Rating)           AS RatingCount,
       CAST(AVG(CAST(d.Rating AS DECIMAL(5,2))) AS DECIMAL(3,2)) AS AverageRating
FROM dbo.vw_PTAppointment_Detail d
WHERE d.Status = 'Completed'
GROUP BY d.TrainerID, d.TrainerName, d.BranchID, YEAR(d.WorkDate), MONTH(d.WorkDate);
GO

-- Hieu suat PT toan thoi gian (C3, D11)
CREATE OR ALTER VIEW dbo.vw_PT_Performance AS
SELECT e.EmployeeID AS TrainerID, e.FullName AS TrainerName,
       SUM(CASE WHEN d.Status = 'Completed' THEN 1 ELSE 0 END) AS CompletedSessions,
       SUM(CASE WHEN d.Status = 'Cancelled' THEN 1 ELSE 0 END) AS CancelledSessions,
       SUM(CASE WHEN d.Status = 'NoShow'    THEN 1 ELSE 0 END) AS NoShowSessions,
       COUNT(d.Rating)                                         AS RatingCount,
       CAST(AVG(CAST(d.Rating AS DECIMAL(5,2))) AS DECIMAL(3,2)) AS AverageRating
FROM dbo.EMPLOYEE e
LEFT JOIN dbo.vw_PTAppointment_Detail d ON d.TrainerID = e.EmployeeID
WHERE e.Role = 'PT'
GROUP BY e.EmployeeID, e.FullName;
GO

-- Luong gop thang = BaseSalary + hoa hong PT cua thang (SAL-04). Khong luu.
CREATE OR ALTER FUNCTION dbo.fn_Employee_MonthlyGrossPay (@Year INT, @Month INT)
RETURNS TABLE
AS
RETURN
SELECT e.EmployeeID, e.FullName, e.Role, e.Status,
       ISNULL(e.BaseSalary, 0)                          AS BaseSalary,
       ISNULL(c.PTCommission, 0)                        AS PTCommission,
       ISNULL(e.BaseSalary, 0) + ISNULL(c.PTCommission, 0) AS GrossPay
FROM dbo.EMPLOYEE e
OUTER APPLY (
    SELECT SUM(x.TotalCommission) AS PTCommission
    FROM dbo.vw_PT_MonthlyCommission x
    WHERE x.TrainerID = e.EmployeeID AND x.[Year] = @Year AND x.[Month] = @Month
) c
WHERE e.HireDate <= EOMONTH(DATEFROMPARTS(@Year, @Month, 1))
  AND (e.TerminationDate IS NULL OR e.TerminationDate >= DATEFROMPARTS(@Year, @Month, 1));
GO

-- -------------------------------------------------------------------------
-- 9. Check-in, so nguoi dang tap, ty le lap day (OCC-02, OCC-03, G2, D9, D10)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_CheckIn_Status AS
SELECT c.CheckInID, c.MemberID, m.FullName AS MemberName, c.BranchID, c.CheckInTime, c.CheckOutTime,
       CASE WHEN c.CheckOutTime IS NULL THEN 'Open' ELSE 'Closed' END AS Status,
       DATEDIFF(MINUTE, c.CheckInTime, c.CheckOutTime) AS DurationMinutes
FROM dbo.CHECK_IN c
JOIN dbo.MEMBER m ON m.MemberID = c.MemberID;
GO

-- So nguoi dang tap = check-in da bat dau va chua co CheckOutTime; Full khi dat MaxCapacity (OCC-03)
CREATE OR ALTER VIEW dbo.vw_Branch_CurrentOccupancy AS
SELECT b.BranchID, b.BranchName, b.MaxCapacity,
       ISNULL(p.PresentCount, 0) AS PresentCount,
       CASE WHEN ISNULL(p.PresentCount, 0) >= b.MaxCapacity THEN 1 ELSE 0 END AS IsFull
FROM dbo.BRANCH b
OUTER APPLY (
    SELECT COUNT(*) AS PresentCount FROM dbo.CHECK_IN c
    WHERE c.BranchID = b.BranchID AND c.CheckOutTime IS NULL AND c.CheckInTime <= DATEADD(HOUR, 7, GETUTCDATE())
) p;
GO

-- Ty le lap day theo chi nhanh, ngay, khung gio = so check-in trong khung / MaxCapacity x 100 (OCC-02)
CREATE OR ALTER FUNCTION dbo.fn_Branch_Occupancy (@FromDate DATE, @ToDate DATE)
RETURNS TABLE
AS
RETURN
SELECT c.BranchID,
       CAST(c.CheckInTime AS DATE)                                     AS StatDate,
       t.TimeSlotID, t.StartTime, t.EndTime,
       COUNT(*)                                                        AS CheckInCount,
       CAST(COUNT(*) * 100.0 / MAX(b.MaxCapacity) AS DECIMAL(6,2))     AS OccupancyRate
FROM dbo.CHECK_IN c
JOIN dbo.BRANCH b    ON b.BranchID = c.BranchID
JOIN dbo.TIME_SLOT t ON CAST(c.CheckInTime AS TIME(0)) >= t.StartTime AND CAST(c.CheckInTime AS TIME(0)) < t.EndTime
WHERE c.CheckInTime >= @FromDate AND c.CheckInTime < DATEADD(DAY, 1, @ToDate)
GROUP BY c.BranchID, CAST(c.CheckInTime AS DATE), t.TimeSlotID, t.StartTime, t.EndTime;
GO

-- -------------------------------------------------------------------------
-- 10. Ton kho (STK-01, D6)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_Inventory_Status AS
SELECT inv.BranchID, b.BranchName, inv.VariantID, pr.ProductID, pr.ProductName, pr.ProductType,
       v.Size, v.Flavour, v.Colour, v.Price, v.IsOnSale,
       inv.QuantityOnHand, inv.MinimumQuantity,
       CASE WHEN inv.QuantityOnHand > 0 THEN 1 ELSE 0 END                    AS IsInStock,
       CASE WHEN inv.QuantityOnHand <= inv.MinimumQuantity THEN 1 ELSE 0 END AS NeedsRestock
FROM dbo.BRANCH_INVENTORY inv
JOIN dbo.BRANCH b          ON b.BranchID = inv.BranchID
JOIN dbo.PRODUCT_VARIANT v ON v.VariantID = inv.VariantID
JOIN dbo.PRODUCT pr        ON pr.ProductID = v.ProductID;
GO

-- -------------------------------------------------------------------------
-- 11. Doanh thu (REV-01..03): doc indexed view vw_BranchDailyRevenue (schema/02) bang NOEXPAND
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_Revenue_ByDay AS
SELECT r.BranchID, r.RevenueDate, r.TotalRevenue, CAST(r.InvoiceCount AS INT) AS InvoiceCount
FROM dbo.vw_BranchDailyRevenue r WITH (NOEXPAND);
GO

CREATE OR ALTER VIEW dbo.vw_Revenue_ByMonth AS
SELECT r.BranchID, YEAR(r.RevenueDate) AS [Year], MONTH(r.RevenueDate) AS [Month],
       SUM(r.TotalRevenue) AS TotalRevenue, SUM(CAST(r.InvoiceCount AS INT)) AS InvoiceCount
FROM dbo.vw_BranchDailyRevenue r WITH (NOEXPAND)
GROUP BY r.BranchID, YEAR(r.RevenueDate), MONTH(r.RevenueDate);
GO

-- -------------------------------------------------------------------------
-- 12. Yeu cau dat PT: het han khi khung gio da bat dau (REQ-06, dan xuat); yeu cau mo de thong bao (REQ-05)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_BookingRequest_Detail AS
SELECT r.RequestID, r.PurchasedPackageID, v.MemberID, m.FullName AS MemberName,
       r.RequestedDate, r.TimeSlotID, t.StartTime, t.EndTime,
       CAST(r.RequestedDate AS DATETIME) + CAST(t.StartTime AS DATETIME) AS StartsAt,
       r.BranchID, b.BranchName, r.CreatedAt, r.Status,
       CASE WHEN r.Status = 'Pending'
             AND CAST(r.RequestedDate AS DATETIME) + CAST(t.StartTime AS DATETIME) <= DATEADD(HOUR, 7, GETUTCDATE())
            THEN 1 ELSE 0 END AS IsExpired
FROM dbo.BOOKING_REQUEST r
JOIN dbo.TIME_SLOT t          ON t.TimeSlotID = r.TimeSlotID
JOIN dbo.PURCHASED_PACKAGE pp ON pp.PurchasedPackageID = r.PurchasedPackageID
JOIN dbo.INVOICE v            ON v.InvoiceID = pp.InvoiceID
JOIN dbo.MEMBER m             ON m.MemberID = v.MemberID
LEFT JOIN dbo.BRANCH b        ON b.BranchID = r.BranchID;
GO

-- Yeu cau Pending chua het han. Khi 1 khung PT trong lai (huy lich hen, them lich lam) service thong bao cac dong
-- co cung RequestedDate + TimeSlotID va (BranchID IS NULL OR BranchID = chi nhanh cua khung trong) (REQ-05).
CREATE OR ALTER VIEW dbo.vw_BookingRequest_Open AS
SELECT * FROM dbo.vw_BookingRequest_Detail WHERE Status = 'Pending' AND IsExpired = 0;
GO

-- -------------------------------------------------------------------------
-- 13. Buoi nhom: chi nhanh (tu phan cong cua Instructor phu SessionDate, GRP-03), so cho da dang ky
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_GroupSession_Detail AS
SELECT gs.GroupSessionID, gs.SessionDate, gs.TimeSlotID, t.StartTime, t.EndTime,
       CAST(gs.SessionDate AS DATETIME) + CAST(t.StartTime AS DATETIME) AS StartsAt,
       CAST(gs.SessionDate AS DATETIME) + CAST(t.EndTime AS DATETIME)   AS EndsAt,
       gs.GroupClassID, gc.ClassName, gc.GroupClassCategoryID, gcc.CategoryName,
       gs.EmployeeID AS InstructorID, e.FullName AS InstructorName,
       ba.BranchID, b.BranchName,
       gs.Capacity, ISNULL(r.RegisteredCount, 0) AS RegisteredCount,
       gs.Capacity - ISNULL(r.RegisteredCount, 0) AS FreePlaces,
       gs.Status
FROM dbo.GROUP_SESSION gs
JOIN dbo.TIME_SLOT t              ON t.TimeSlotID = gs.TimeSlotID
JOIN dbo.GROUP_CLASS gc           ON gc.GroupClassID = gs.GroupClassID
JOIN dbo.GROUP_CLASS_CATEGORY gcc ON gcc.GroupClassCategoryID = gc.GroupClassCategoryID
JOIN dbo.EMPLOYEE e               ON e.EmployeeID = gs.EmployeeID
OUTER APPLY (
    SELECT TOP (1) a.BranchID FROM dbo.BRANCH_ASSIGNMENT a
    WHERE a.EmployeeID = gs.EmployeeID AND a.StartDate <= gs.SessionDate
      AND (a.EndDate IS NULL OR gs.SessionDate < a.EndDate)
) ba
LEFT JOIN dbo.BRANCH b ON b.BranchID = ba.BranchID
OUTER APPLY (
    SELECT COUNT(*) AS RegisteredCount FROM dbo.GROUP_PARTICIPATION gp
    WHERE gp.GroupSessionID = gs.GroupSessionID AND gp.Status = 'Registered'
) r;
GO

CREATE OR ALTER VIEW dbo.vw_GroupParticipation_Detail AS
SELECT gp.GroupSessionID, gp.PurchasedPackageID, v.MemberID, m.FullName AS MemberName, gp.Status,
       d.SessionDate, d.TimeSlotID, d.StartsAt, d.ClassName, d.InstructorID, d.InstructorName, d.BranchID,
       d.Status AS SessionStatus
FROM dbo.GROUP_PARTICIPATION gp
JOIN dbo.vw_GroupSession_Detail d ON d.GroupSessionID = gp.GroupSessionID
JOIN dbo.PURCHASED_PACKAGE pp     ON pp.PurchasedPackageID = gp.PurchasedPackageID
JOIN dbo.INVOICE v                ON v.InvoiceID = pp.InvoiceID
JOIN dbo.MEMBER m                 ON m.MemberID = v.MemberID;
GO

-- -------------------------------------------------------------------------
-- 14. Chi so co the: [BMI] = Weight / (Height / 100)^2, khong luu (BOD-04)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_BodyMeasurement AS
SELECT bm.MemberID, bm.MeasureDate, bm.Weight, bm.Height, bm.WaistSize, bm.BodyFatPercent, bm.MuscleMass,
       CAST(bm.Weight / POWER(bm.Height / 100.0, 2) AS DECIMAL(5,2)) AS BMI
FROM dbo.BODY_MEASUREMENT bm;
GO
