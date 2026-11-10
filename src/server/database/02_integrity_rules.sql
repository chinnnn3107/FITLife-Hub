-- =========================================================================
-- FITLife | 02_integrity_rules.sql
-- Cac luat lien bang ma CHECK/UNIQUE thuong khong lam duoc:
--   A. Indexed view + UNIQUE index  -> chong trung lich (an toan khi nhieu nguoi dat cung luc)
--   B. Trigger                      -> kiem tra vai tro / tinh nhat quan giua cac bang
-- Chay SAU 01_create_tables.sql. Chay lai nhieu lan duoc.
-- Luu y: moi phien ghi du lieu vao cac bang co indexed view phai bat ARITHABORT ON
--        (driver mssql/tedious: de enableArithAbort = true; sqlcmd/SSMS: cac SET ben duoi).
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
-- A. INDEXED VIEW CHONG TRUNG LICH
-- =========================================================================

-- A1. Mot PT khong co 2 lich hen (chua huy) cung ngay + cung khung gio (PT-05)
DROP VIEW IF EXISTS dbo.vw_PT_LichChiemCho;
GO
CREATE VIEW dbo.vw_PT_LichChiemCho WITH SCHEMABINDING AS
SELECT pc.NhanVienPTDuocPhanCongID AS PTID,
       CAST(l.NgayHen AS DATE)   AS Ngay,
       l.KhungGioID              AS KhungGioID
FROM dbo.LICHHENPT l
JOIN dbo.PHANCONGPT pc ON pc.PhanCongPTID = l.PhanCongPTID
WHERE l.TrangThai <> 'DaHuy';
GO
CREATE UNIQUE CLUSTERED INDEX UQ_vw_PT_LichChiemCho ON dbo.vw_PT_LichChiemCho(PTID, Ngay, KhungGioID);
GO

-- A2. Mot hoi vien khong co 2 lich hen PT (chua huy) cung ngay + cung khung gio
DROP VIEW IF EXISTS dbo.vw_HoiVien_LichPT;
GO
CREATE VIEW dbo.vw_HoiVien_LichPT WITH SCHEMABINDING AS
SELECT dk.HoiVienID              AS HoiVienID,
       CAST(l.NgayHen AS DATE)   AS Ngay,
       l.KhungGioID              AS KhungGioID
FROM dbo.LICHHENPT l
JOIN dbo.PHANCONGPT pc ON pc.PhanCongPTID = l.PhanCongPTID
JOIN dbo.DANGKYGOI dk  ON dk.DangKyGoiID = pc.DangKyGoiID
WHERE l.TrangThai <> 'DaHuy';
GO
CREATE UNIQUE CLUSTERED INDEX UQ_vw_HoiVien_LichPT ON dbo.vw_HoiVien_LichPT(HoiVienID, Ngay, KhungGioID);
GO

-- A3. Mot giao vien Yoga khong day 2 buoi (chua huy) cung ngay + cung khung gio
DROP VIEW IF EXISTS dbo.vw_GiaoVienYoga_LichDay;
GO
CREATE VIEW dbo.vw_GiaoVienYoga_LichDay WITH SCHEMABINDING AS
SELECT b.GiaoVienDayID AS GiaoVienID,
       b.NgayHoc       AS Ngay,
       l.KhungGioID    AS KhungGioID
FROM dbo.BUOIHOCYOGA b
JOIN dbo.LICHLOPYOGA l ON l.LichLopYogaID = b.LichLopYogaID
WHERE b.TrangThai <> 'DaHuy';
GO
CREATE UNIQUE CLUSTERED INDEX UQ_vw_GiaoVienYoga_LichDay ON dbo.vw_GiaoVienYoga_LichDay(GiaoVienID, Ngay, KhungGioID);
GO

-- A4. Mot hoi vien chi dang ky 1 lan cho moi buoi Yoga (YGA-03), du co nhieu goi
DROP VIEW IF EXISTS dbo.vw_HoiVien_DangKyYoga;
GO
CREATE VIEW dbo.vw_HoiVien_DangKyYoga WITH SCHEMABINDING AS
SELECT dk.HoiVienID AS HoiVienID,
       t.BuoiHocID  AS BuoiHocID
FROM dbo.THAMGIABUOIYOGA t
JOIN dbo.DANGKYGOI dk ON dk.DangKyGoiID = t.DangKyGoiID
WHERE t.TrangThai = 'DaDangKy';
GO
CREATE UNIQUE CLUSTERED INDEX UQ_vw_HoiVien_DangKyYoga ON dbo.vw_HoiVien_DangKyYoga(HoiVienID, BuoiHocID);
GO

-- =========================================================================
-- B. TRIGGER
-- =========================================================================

-- B1. Tai khoan hoi vien: VaiTro = HoiVien va khong dong thoi thuoc nhan vien (ACC-02)
CREATE OR ALTER TRIGGER dbo.TR_HoiVien_TaiKhoan ON dbo.HOIVIEN
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.TAIKHOAN t ON t.TaiKhoanID = i.TaiKhoanID
        WHERE t.VaiTro <> 'HoiVien'
           OR EXISTS (SELECT 1 FROM dbo.NHANVIEN n WHERE n.TaiKhoanID = i.TaiKhoanID))
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50001, N'Tài khoản hội viên phải có VaiTro = HoiVien và không được thuộc nhân viên.', 1;
    END
END;
GO

-- B2. Tai khoan nhan vien: VaiTro phai trung ChucVu va khong thuoc hoi vien (ACC-02)
CREATE OR ALTER TRIGGER dbo.TR_NhanVien_TaiKhoan ON dbo.NHANVIEN
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.TAIKHOAN t ON t.TaiKhoanID = i.TaiKhoanID
        WHERE t.VaiTro <> i.ChucVu
           OR EXISTS (SELECT 1 FROM dbo.HOIVIEN h WHERE h.TaiKhoanID = i.TaiKhoanID))
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50002, N'VaiTro của tài khoản phải trùng ChucVu nhân viên và không được thuộc hội viên.', 1;
    END
END;
GO

-- B3. Quan ly chi nhanh phai co ChucVu = QuanLyChiNhanh (BRA-03)
CREATE OR ALTER TRIGGER dbo.TR_ChiNhanh_QuanLy ON dbo.CHINHANH
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.NHANVIEN n ON n.NhanVienID = i.NhanVienQuanLyID
        WHERE n.ChucVu <> 'QuanLyChiNhanh')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50003, N'Người quản lý chi nhánh phải có ChucVu = QuanLyChiNhanh.', 1;
    END
END;
GO

-- B4. Chi nhan vien chuc vu PT moi duoc phan cong PT
CREATE OR ALTER TRIGGER dbo.TR_PhanCongPT_NhanVien ON dbo.PHANCONGPT
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.NHANVIEN n ON n.NhanVienID = i.NhanVienPTDuocPhanCongID
        WHERE n.ChucVu <> 'PT')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50004, N'Nhân viên được phân công phải có ChucVu = PT.', 1;
    END
END;
GO

-- B5. Chi giao vien Yoga moi day buoi hoc Yoga
CREATE OR ALTER TRIGGER dbo.TR_BuoiHocYoga_GiaoVien ON dbo.BUOIHOCYOGA
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.NHANVIEN n ON n.NhanVienID = i.GiaoVienDayID
        WHERE n.ChucVu <> 'GiaoVienYoga')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50005, N'Giáo viên dạy phải có ChucVu = GiaoVienYoga.', 1;
    END
END;
GO

-- B6. DangKyGoi phai tro vao dong hoa don la GOI TAP va cung hoi vien voi hoa don
CREATE OR ALTER TRIGGER dbo.TR_DangKyGoi_HoaDon ON dbo.DANGKYGOI
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.CHITIETHOADON ct ON ct.HoaDonID = i.HoaDonID AND ct.ChiTietID = i.ChiTietHoaDonID
        JOIN dbo.HOADON h ON h.HoaDonID = i.HoaDonID
        WHERE ct.GoiTapID IS NULL
           OR h.HoiVienID IS NULL
           OR h.HoiVienID <> i.HoiVienID)
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50006, N'Đăng ký gói phải gắn với dòng hóa đơn là gói tập và đúng hội viên của hóa đơn.', 1;
    END
END;
GO

-- B7. Giao dich XUAT kho phai khop dong hoa don (san pham, so luong, chi nhanh) (STK-04)
CREATE OR ALTER TRIGGER dbo.TR_GiaoDichKho_Xuat ON dbo.GIAODICHKHO
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.CHITIETHOADON ct ON ct.HoaDonID = i.HoaDonID AND ct.ChiTietID = i.ChiTietID
        JOIN dbo.HOADON h ON h.HoaDonID = i.HoaDonID
        WHERE i.LoaiGiaoDich = 'Xuat'
          AND (ct.BienTheSanPhamID IS NULL
               OR ct.BienTheSanPhamID <> i.BienTheSanPhamID
               OR ct.SoLuong <> i.SoLuong
               OR h.ChiNhanhID <> i.ChiNhanhID))
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50007, N'Giao dịch xuất kho phải khớp sản phẩm, số lượng và chi nhánh của dòng hóa đơn.', 1;
    END
END;
GO

-- B8. Loai thoa thuan phai hop voi chuc vu (AGR-02)
CREATE OR ALTER TRIGGER dbo.TR_ThoaThuan_ChucVu ON dbo.THOATHUANNHANVIEN
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.NHANVIEN n ON n.NhanVienID = i.NhanVienID
        WHERE (i.LoaiThoaThuan = 'HoaHongPT'  AND n.ChucVu <> 'PT')
           OR (i.LoaiThoaThuan = 'ThuLaoYoga' AND n.ChucVu <> 'GiaoVienYoga')
           OR (i.LoaiThoaThuan = 'Luong'      AND n.ChucVu = 'GiaoVienYoga'))
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50008, N'Loại thỏa thuận không phù hợp với chức vụ của nhân viên.', 1;
    END
END;
GO

-- B9. Chi duoc danh gia lich hen da HoanThanh
CREATE OR ALTER TRIGGER dbo.TR_Feedback_HoanThanh ON dbo.FEEDBACK
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.LICHHENPT l ON l.LichHenID = i.LichHenID
        WHERE l.TrangThai <> 'HoanThanh')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50009, N'Chỉ được đánh giá lịch hẹn đã hoàn thành.', 1;
    END
END;
GO

-- B10. Chi le tan duoc lap hoa don (INV-05)
CREATE OR ALTER TRIGGER dbo.TR_HoaDon_NhanVienLap ON dbo.HOADON
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.NHANVIEN n ON n.NhanVienID = i.NhanVienLapID
        WHERE n.ChucVu <> 'LeTan')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50010, N'Nhân viên lập hóa đơn phải có ChucVu = LeTan.', 1;
    END
END;
GO

-- B11. Phan cong PT chi gan voi dang ky goi loai PT (PT-02)
CREATE OR ALTER TRIGGER dbo.TR_PhanCongPT_GoiPT ON dbo.PHANCONGPT
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.DANGKYGOI d       ON d.DangKyGoiID = i.DangKyGoiID
        JOIN dbo.CHITIETHOADON ct  ON ct.HoaDonID = d.HoaDonID AND ct.ChiTietID = d.ChiTietHoaDonID
        JOIN dbo.GOITAP g          ON g.GoiTapID = ct.GoiTapID
        WHERE g.Loai <> 'PT')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50011, N'Phân công PT chỉ áp dụng cho đăng ký gói loại PT.', 1;
    END
END;
GO

-- B12. Dang ky buoi Yoga chi dung dang ky goi loai Yoga (YGA-03)
CREATE OR ALTER TRIGGER dbo.TR_ThamGiaYoga_GoiYoga ON dbo.THAMGIABUOIYOGA
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.DANGKYGOI d       ON d.DangKyGoiID = i.DangKyGoiID
        JOIN dbo.CHITIETHOADON ct  ON ct.HoaDonID = d.HoaDonID AND ct.ChiTietID = d.ChiTietHoaDonID
        JOIN dbo.GOITAP g          ON g.GoiTapID = ct.GoiTapID
        WHERE g.Loai <> 'Yoga')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50012, N'Chỉ được đăng ký buổi Yoga bằng gói loại Yoga.', 1;
    END
END;
GO

-- B13. Nhap kho (Nhap) chi do quan ly chi nhanh hoac le tan thuc hien (STK-03)
CREATE OR ALTER TRIGGER dbo.TR_GiaoDichKho_Nhap ON dbo.GIAODICHKHO
AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN dbo.NHANVIEN n ON n.NhanVienID = i.NhanVienID
        WHERE i.LoaiGiaoDich = 'Nhap'
          AND n.ChucVu NOT IN ('QuanLyChiNhanh', 'LeTan'))
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50013, N'Nhập kho chỉ do quản lý chi nhánh hoặc lễ tân thực hiện.', 1;
    END
END;
GO

-- B14. Bang luong da thanh toan la chung tu chi tra: khong duoc sua (PAY-04)
CREATE OR ALTER TRIGGER dbo.TR_BangLuong_DaThanhToan ON dbo.BANGLUONG
AFTER UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (SELECT 1 FROM deleted d WHERE d.TrangThai = 'DaThanhToan')
    BEGIN
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW 50014, N'Bảng lương đã thanh toán không được sửa.', 1;
    END
END;
GO

-- =========================================================================
-- CON LAI LAM O TANG SERVICE (trong transaction, khoa dong bang UPDLOCK/HOLDLOCK):
--  * So dang ky Yoga khong vuot LICHLOPYOGA.SucChua
--  * Cap nhat TONKHOCHINHANH.SoLuongTon cung luc voi ghi GIAODICHKHO
--  * Quan ly chi nhanh phai dang duoc phan cong tai chi nhanh do
--  * Phan cong chi nhanh / thoa thuan khong chong lan trong lich su
--  * Hang hoi vien va DiemChuKy: xem view vw_HoiVien_DiemChuKyHienTai
--  * BANGLUONG: KhauTru <= LuongCoBan + TongHoaHong + TongThuong (CHECK CK_BL_KhauTru); TongHoaHong do service ghi khi tinh luong, doi chieu bang vw_BangLuong_DoiSoat
-- =========================================================================
