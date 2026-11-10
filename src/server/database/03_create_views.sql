-- =========================================================================
-- FITLife | 03_create_views.sql
-- Thuoc tinh dan xuat -> view / function (khong luu cot). Chay SAU 01 va 02.
-- Chay lai nhieu lan duoc (CREATE OR ALTER).
--
-- Gia dinh can xac nhan voi Dat (tai chinh):
--  * Moi so tien la VND, lam tron den dong (ROUND, half away from zero).
--  * Diem tich luy = FLOOR((TongTienHang - TienGiamHang) / 100000), tinh tren TUNG hoa don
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
--    Ham nhan tham so @Ngay de kiem tra "con han vao ngay su dung".
--    SoBuoiDaDung = so lich hen PT trang thai HoanThanh cua dang ky do.
-- -------------------------------------------------------------------------
CREATE OR ALTER FUNCTION dbo.fn_DangKyGoi_TrangThai (@Ngay DATE)
RETURNS TABLE
AS
RETURN
(
    SELECT d.DangKyGoiID,
           d.HoiVienID,
           ct.GoiTapID,
           g.Loai,
           d.NgayBatDau,
           d.NgayKetThuc,
           d.SoBuoi,
           ISNULL(u.SoBuoiDaDung, 0) AS SoBuoiDaDung,
           CASE WHEN d.SoBuoi IS NULL THEN NULL
                ELSE d.SoBuoi - ISNULL(u.SoBuoiDaDung, 0) END AS SoBuoiConLai,
           CASE WHEN d.SoBuoi IS NOT NULL AND ISNULL(u.SoBuoiDaDung, 0) >= d.SoBuoi THEN 'HetSoBuoi'
                WHEN @Ngay > d.NgayKetThuc THEN 'HetHan'
                ELSE 'ConHan' END AS TrangThai
    FROM dbo.DANGKYGOI d
    JOIN dbo.CHITIETHOADON ct ON ct.HoaDonID = d.HoaDonID AND ct.ChiTietID = d.ChiTietHoaDonID
    JOIN dbo.GOITAP g ON g.GoiTapID = ct.GoiTapID
    OUTER APPLY (
        SELECT COUNT(*) AS SoBuoiDaDung
        FROM dbo.LICHHENPT l
        JOIN dbo.PHANCONGPT pc ON pc.PhanCongPTID = l.PhanCongPTID
        WHERE pc.DangKyGoiID = d.DangKyGoiID AND l.TrangThai = 'HoanThanh'
    ) u
);
GO

CREATE OR ALTER VIEW dbo.vw_DangKyGoi_TrangThai AS
SELECT * FROM dbo.fn_DangKyGoi_TrangThai(CAST(GETDATE() AS DATE));
GO

-- -------------------------------------------------------------------------
-- 2. Thanh tien tung dong hoa don + hoa hong sales (INV-08)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_ChiTietHoaDon AS
SELECT ct.HoaDonID,
       ct.ChiTietID,
       ct.GoiTapID,
       ct.BienTheSanPhamID,
       ct.SoLuong,
       ct.DonGiaLucBan,
       ct.TyLeHoaHongSalesApDung,
       CAST(ct.SoLuong AS BIGINT) * ct.DonGiaLucBan AS ThanhTien,
       CAST(ROUND(CAST(ct.SoLuong AS BIGINT) * ct.DonGiaLucBan * ct.TyLeHoaHongSalesApDung / 100.0, 0) AS BIGINT) AS HoaHongSales
FROM dbo.CHITIETHOADON ct;
GO

-- -------------------------------------------------------------------------
-- 3. Tong tien hoa don, giam gia theo hang, thue, diem tich luy
--    TongTienPhaiTra = (TongTienHang - TienGiamHang) * (1 + PhanTramThue/100)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_HoaDon_TongTien AS
SELECT h.HoaDonID,
       h.HoiVienID,
       h.ChiNhanhID,
       h.NhanVienLapID,
       h.NhanVienBanID,
       h.HangID,
       h.PhanTramGiamHang,
       h.PhanTramThue,
       h.NgayThanhToan,
       h.HinhThucThanhToan,
       t.TongTienHang,
       g.TienGiamHang,
       CAST(ROUND((t.TongTienHang - g.TienGiamHang) * (1 + h.PhanTramThue / 100.0), 0) AS BIGINT) AS TongTienPhaiTra,
       CASE WHEN h.HoiVienID IS NULL THEN CAST(0 AS BIGINT)
            ELSE (t.TongTienHang - g.TienGiamHang) / 100000 END AS DiemTichLuy   -- chia nguyen = FLOOR
FROM dbo.HOADON h
CROSS APPLY (
    SELECT ISNULL(SUM(CAST(ct.SoLuong AS BIGINT) * ct.DonGiaLucBan), 0) AS TongTienHang
    FROM dbo.CHITIETHOADON ct
    WHERE ct.HoaDonID = h.HoaDonID
) t
CROSS APPLY (
    SELECT CAST(ROUND(t.TongTienHang * h.PhanTramGiamHang / 100.0, 0) AS BIGINT) AS TienGiamHang
) g;
GO

-- -------------------------------------------------------------------------
-- 4. Diem chu ky hoi vien theo nam (thay cho cot DiemChuKyHienTai da bo) (LOY-02..04)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_HoiVien_DiemChuKy AS
SELECT v.HoiVienID,
       YEAR(v.NgayThanhToan) AS Nam,
       SUM(v.DiemTichLuy)    AS DiemChuKy
FROM dbo.vw_HoaDon_TongTien v
WHERE v.HoiVienID IS NOT NULL
GROUP BY v.HoiVienID, YEAR(v.NgayThanhToan);
GO

-- Diem nam hien tai + hang dang luu + hang dat duoc theo diem (hang cao nhat co DiemToiThieuChuKy <= diem)
CREATE OR ALTER VIEW dbo.vw_HoiVien_DiemChuKyHienTai AS
SELECT hv.HoiVienID,
       hv.HangID                   AS HangHienTai,
       YEAR(GETDATE())             AS Nam,
       ISNULL(d.DiemChuKy, 0)      AS DiemChuKyHienTai,
       hd.HangID                   AS HangTheoDiem,
       hd.TenHang                  AS TenHangTheoDiem
FROM dbo.HOIVIEN hv
LEFT JOIN dbo.vw_HoiVien_DiemChuKy d ON d.HoiVienID = hv.HoiVienID AND d.Nam = YEAR(GETDATE())
OUTER APPLY (
    SELECT TOP 1 h.HangID, h.TenHang
    FROM dbo.HANGHOIVIEN h
    WHERE h.DiemToiThieuChuKy <= ISNULL(d.DiemChuKy, 0)
    ORDER BY h.DiemToiThieuChuKy DESC
) hd;
GO

-- -------------------------------------------------------------------------
-- 5. Luong thuc lanh (PAY-02)
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_BangLuong_ThucLanh AS
SELECT b.BangLuongID,
       b.NhanVienID,
       b.ChiNhanhID,
       b.ThangNam,
       b.LuongCoBan,
       b.TongHoaHong,
       b.TongThuong,
       b.KhauTru,
       b.LuongCoBan + b.TongHoaHong + b.TongThuong - b.KhauTru AS ThucLanh,
       b.TrangThai,
       b.NgayThanhToan
FROM dbo.BANGLUONG b;
GO

-- -------------------------------------------------------------------------
-- 6. Trang thai check-in va ton kho
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_CheckIn_TrangThai AS
SELECT c.CheckinID,
       c.HoiVienID,
       c.ChiNhanhID,
       c.ThoiGianVao,
       c.ThoiGianRa,
       CASE WHEN c.ThoiGianRa IS NULL THEN 'DangCheckin' ELSE 'DaCheckout' END AS TrangThai
FROM dbo.CHECKIN c;
GO

CREATE OR ALTER VIEW dbo.vw_TonKho_TrangThai AS
SELECT t.ChiNhanhID,
       t.BienTheSanPhamID,
       t.SoLuongTon,
       t.TonKhoToiThieu,
       CASE WHEN t.SoLuongTon > 0 THEN 'ConHang' ELSE 'HetHang' END AS TrangThai,   -- STK-01
       CASE WHEN t.SoLuongTon <= t.TonKhoToiThieu THEN 1 ELSE 0 END AS CanNhapThem   -- canh bao nhap them
FROM dbo.TONKHOCHINHANH t;
GO

-- -------------------------------------------------------------------------
-- 7. Nguon tinh hoa hong / thu lao theo (nhan vien, chi nhanh, thang) (SCM, PT-10, YGA-06, PAY-03)
--    BANGLUONG.TongHoaHong duoc chot luc tinh luong; cac view nay la nguon de tinh va de doi chieu.
--    Thang quy ve dang 'MM/YYYY' nhu BANGLUONG.ThangNam.
--    Thang cua buoi PT / Yoga lay theo NgayHen / NgayHoc (khong co cot thoi diem xac nhan).
-- -------------------------------------------------------------------------
CREATE OR ALTER VIEW dbo.vw_HoaHong_ChiTiet AS
-- a) Hoa hong ban hang: nhan vien ban cua hoa don, chi nhanh lap hoa don
SELECT h.NhanVienBanID AS NhanVienID,
       h.ChiNhanhID,
       RIGHT('0' + CAST(MONTH(h.NgayThanhToan) AS VARCHAR(2)), 2) + '/' + CAST(YEAR(h.NgayThanhToan) AS VARCHAR(4)) AS ThangNam,
       'Sales' AS Loai,
       v.HoaHongSales AS SoTien
FROM dbo.vw_ChiTietHoaDon v
JOIN dbo.HOADON h ON h.HoaDonID = v.HoaDonID
UNION ALL
-- b) Hoa hong buoi PT: (don gia dong goi PT / so buoi) x ty le HoaHongPT hieu luc ngay hen
SELECT pc.NhanVienPTDuocPhanCongID,
       l.ChiNhanhID,
       RIGHT('0' + CAST(MONTH(l.NgayHen) AS VARCHAR(2)), 2) + '/' + CAST(YEAR(l.NgayHen) AS VARCHAR(4)),
       'PT',
       CAST(ROUND(CAST(ct.DonGiaLucBan AS DECIMAL(18,2)) / dk.SoBuoi * tt.GiaTri / 100.0, 0) AS BIGINT)
FROM dbo.LICHHENPT l
JOIN dbo.PHANCONGPT pc    ON pc.PhanCongPTID = l.PhanCongPTID
JOIN dbo.DANGKYGOI dk     ON dk.DangKyGoiID = pc.DangKyGoiID
JOIN dbo.CHITIETHOADON ct ON ct.HoaDonID = dk.HoaDonID AND ct.ChiTietID = dk.ChiTietHoaDonID
JOIN dbo.THOATHUANNHANVIEN tt ON tt.NhanVienID = pc.NhanVienPTDuocPhanCongID
                             AND tt.LoaiThoaThuan = 'HoaHongPT'
                             AND CAST(l.NgayHen AS DATE) >= tt.NgayBatDauHieuLuc
                             AND (tt.NgayKetThucHieuLuc IS NULL OR CAST(l.NgayHen AS DATE) <= tt.NgayKetThucHieuLuc)
WHERE l.TrangThai = 'HoanThanh'
UNION ALL
-- c) Thu lao Yoga: khoan co dinh theo thoa thuan ThuLaoYoga hieu luc ngay hoc
SELECT b.GiaoVienDayID,
       ly.ChiNhanhID,
       RIGHT('0' + CAST(MONTH(b.NgayHoc) AS VARCHAR(2)), 2) + '/' + CAST(YEAR(b.NgayHoc) AS VARCHAR(4)),
       'Yoga',
       CAST(ROUND(tt.GiaTri, 0) AS BIGINT)
FROM dbo.BUOIHOCYOGA b
JOIN dbo.LICHLOPYOGA ly ON ly.LichLopYogaID = b.LichLopYogaID
JOIN dbo.THOATHUANNHANVIEN tt ON tt.NhanVienID = b.GiaoVienDayID
                             AND tt.LoaiThoaThuan = 'ThuLaoYoga'
                             AND b.NgayHoc >= tt.NgayBatDauHieuLuc
                             AND (tt.NgayKetThucHieuLuc IS NULL OR b.NgayHoc <= tt.NgayKetThucHieuLuc)
WHERE b.TrangThai = 'DaHoanThanh';
GO

CREATE OR ALTER VIEW dbo.vw_HoaHong_TheoThang AS
SELECT NhanVienID, ChiNhanhID, ThangNam, SUM(SoTien) AS TongHoaHongTinhLai
FROM dbo.vw_HoaHong_ChiTiet
GROUP BY NhanVienID, ChiNhanhID, ThangNam;
GO

-- Doi chieu TongHoaHong da chot voi gia tri tinh lai tu nguon; ChenhLech <> 0 la can dieu tra
CREATE OR ALTER VIEW dbo.vw_BangLuong_DoiSoat AS
SELECT b.BangLuongID, b.NhanVienID, b.ChiNhanhID, b.ThangNam, b.TrangThai,
       b.TongHoaHong,
       ISNULL(t.TongHoaHongTinhLai, 0) AS TongHoaHongTinhLai,
       b.TongHoaHong - ISNULL(t.TongHoaHongTinhLai, 0) AS ChenhLech
FROM dbo.BANGLUONG b
LEFT JOIN dbo.vw_HoaHong_TheoThang t
       ON t.NhanVienID = b.NhanVienID AND t.ChiNhanhID = b.ChiNhanhID AND t.ThangNam = b.ThangNam;
GO
