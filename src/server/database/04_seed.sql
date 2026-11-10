-- =========================================================================
-- FITLife | 04_seed.sql  (nguon: FITLife_Mock_Data.md, snapshot 2026-11-04)
-- Chay SAU 01, 02, 03 tren CSDL RONG (chay lai 01 de reset truoc khi seed lai).
-- Quy uoc: ID dang chu trong tai lieu -> so nguyen (CN01 -> 1, HD006 -> 6, HoaDon/ChiTiet HD006/2 -> 6, 2),
--          giu nguyen ID bang IDENTITY_INSERT.
-- Cot dan xuat khong seed: DiemChuKyHienTai, TrangThai goi, SoBuoiDaDung, ThanhTien, HoaHongSales,
--          TongTien*, DiemTichLuy, ThucLanh, HoaHongBuoiTap (xem file 03 va phan kiem tra o cuoi).
-- Mat khau demo cua MOI tai khoan: abc123 (bcrypt, chi dung cho moi truong dev).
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
SET XACT_ABORT ON;
GO

-- Guard va seed nam trong CUNG batch (khong co GO o giua) de THROW dung ca script khi CSDL da co du lieu.
IF EXISTS (SELECT 1 FROM dbo.TAIKHOAN)
    THROW 50100, N'CSDL da co du lieu. Chay lai 01_create_tables.sql (va 02, 03) de reset truoc khi seed.', 1;

BEGIN TRANSACTION;

-- 1. TAIKHOAN
SET IDENTITY_INSERT dbo.TAIKHOAN ON;
INSERT INTO dbo.TAIKHOAN (TaiKhoanID, Email, MatKhauHash, VaiTro, ThoiGianTao, TrangThai) VALUES
(1,  'khoa.tm@gmail.com',   '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'QuanLyChiNhanh',  '2024-03-01T08:00:00', 'HoatDong'),
(2,  'ha.lt@gmail.com',     '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'LeTan',           '2025-01-06T08:00:00', 'HoatDong'),
(3,  'huy.pq@gmail.com',    '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'PT',              '2024-08-15T08:00:00', 'HoatDong'),
(4,  'my.nt@gmail.com',     '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'GiaoVienYoga',    '2025-02-10T08:00:00', 'HoatDong'),
(5,  'bao.dg@gmail.com',    '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'NhanVienBanHang', '2025-05-01T08:00:00', 'HoatDong'),
(6,  'tam.vt@gmail.com',    '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'BanGiamDoc',      '2023-01-01T08:00:00', 'HoatDong'),
(7,  'lan.hn@gmail.com',    '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'LeTan',           '2025-03-01T08:00:00', 'HoatDong'),
(8,  'anh.bd@gmail.com',    '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'PT',              '2025-06-01T08:00:00', 'VoHieuHoa'),
(9,  'yen.dh@gmail.com',    '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'QuanLyChiNhanh',  '2024-05-01T08:00:00', 'HoatDong'),
(10, 'linh.np@gmail.com',   '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'NhanVienSpa',     '2025-09-01T08:00:00', 'HoatDong'),
(11, 'an.nguyen@gmail.com', '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'HoiVien',         '2026-01-10T10:10:00', 'HoatDong'),
(12, 'bich.tran@gmail.com', '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'HoiVien',         '2026-08-01T09:15:00', 'HoatDong'),
(13, 'phuc.le@gmail.com',   '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'HoiVien',         '2026-03-05T18:35:00', 'HoatDong'),
(14, 'mai.pham@gmail.com',  '$2b$10$HAaphinr/9Cd73QtcHX08uVy9dutdEfba2253uzR0p0IEoPCn9K/u', 'HoiVien',         '2026-09-20T18:25:00', 'HoatDong');
SET IDENTITY_INSERT dbo.TAIKHOAN OFF;

-- 2. NHANVIEN
SET IDENTITY_INSERT dbo.NHANVIEN ON;
INSERT INTO dbo.NHANVIEN (NhanVienID, HoTen, SDT, ChucVu, NgayVaoLam, TrangThai, NgayNghiViec, TaiKhoanID) VALUES
(1,  N'Trần Minh Khoa',  '0908111001', 'QuanLyChiNhanh',  '2024-03-01', 'DangLamViec', NULL,         1),
(2,  N'Lê Thu Hà',       '0908111002', 'LeTan',           '2025-01-06', 'DangLamViec', NULL,         2),
(3,  N'Phạm Quốc Huy',   '0908111003', 'PT',              '2024-08-15', 'DangLamViec', NULL,         3),
(4,  N'Nguyễn Thảo My',  '0908111004', 'GiaoVienYoga',    '2025-02-10', 'DangLamViec', NULL,         4),
(5,  N'Đỗ Gia Bảo',      '0908111005', 'NhanVienBanHang', '2025-05-01', 'DangLamViec', NULL,         5),
(6,  N'Võ Thanh Tâm',    '0908111006', 'BanGiamDoc',      '2023-01-01', 'DangLamViec', NULL,         6),
(7,  N'Hoàng Ngọc Lan',  '0908111007', 'LeTan',           '2025-03-01', 'DangLamViec', NULL,         7),
(8,  N'Bùi Đức Anh',     '0908111008', 'PT',              '2025-06-01', 'DaNghiViec',  '2026-10-15', 8),
(9,  N'Đặng Hải Yến',    '0908111009', 'QuanLyChiNhanh',  '2024-05-01', 'DangLamViec', NULL,         9),
(10, N'Ngô Phương Linh', '0908111010', 'NhanVienSpa',     '2025-09-01', 'DangLamViec', NULL,         10);
SET IDENTITY_INSERT dbo.NHANVIEN OFF;

-- 3. CHINHANH (quan ly: NV01 -> CN01, NV09 -> CN02)
SET IDENTITY_INSERT dbo.CHINHANH ON;
INSERT INTO dbo.CHINHANH (ChiNhanhID, TenCN, SDT, DiaChi, GioMoCua, GioDongCua, SucChuaToiDa, TrangThai, NhanVienQuanLyID) VALUES
(1, N'FITLife Quận 1',  '028 3822 1001', N'12 Lê Lợi, P. Bến Nghé, Q.1, TP.HCM',  '06:00', '22:00', 300, 'DangHoatDong', 1),
(2, N'FITLife Thủ Đức', '028 3896 2002', N'45 Võ Văn Ngân, TP. Thủ Đức, TP.HCM', '06:00', '22:00', 250, 'DangHoatDong', 9);
SET IDENTITY_INSERT dbo.CHINHANH OFF;

-- 4. PHANCONGCHINHANH
SET IDENTITY_INSERT dbo.PHANCONGCHINHANH ON;
INSERT INTO dbo.PHANCONGCHINHANH (PhanCongChiNhanhID, NhanVienID, ChiNhanhID, NgayBatDau, NgayKetThuc) VALUES
(1,  1,  1, '2024-03-01', NULL),
(2,  2,  1, '2025-01-06', NULL),
(3,  3,  1, '2024-08-15', '2026-09-30'),
(4,  3,  2, '2026-10-01', NULL),
(5,  4,  1, '2025-02-10', NULL),
(6,  5,  1, '2025-05-01', NULL),
(7,  6,  1, '2023-01-01', NULL),
(8,  7,  2, '2025-03-01', NULL),
(9,  8,  2, '2025-06-01', '2026-10-15'),
(10, 9,  2, '2024-05-01', NULL),
(11, 10, 2, '2025-09-01', NULL);
SET IDENTITY_INSERT dbo.PHANCONGCHINHANH OFF;

-- 5. TIENICH, CHINHANH_TIENICH
SET IDENTITY_INSERT dbo.TIENICH ON;
INSERT INTO dbo.TIENICH (TienIchID, TenTienIch, MoTa) VALUES
(1, N'Phòng Gym',  N'Khu tạ và máy cardio'),
(2, N'Phòng Yoga', N'Phòng tập sàn gỗ'),
(3, N'Sauna',      N'Phòng xông hơi khô'),
(4, N'Hồ bơi',     N'Hồ bơi 25m');
SET IDENTITY_INSERT dbo.TIENICH OFF;

INSERT INTO dbo.CHINHANH_TIENICH (ChiNhanhID, TienIchID) VALUES
(1, 1), (1, 2), (1, 3),
(2, 1), (2, 3), (2, 4);

-- 6. KHUNGGIO (CoThongKe: Co = 1, Khong = 0)
SET IDENTITY_INSERT dbo.KHUNGGIO ON;
INSERT INTO dbo.KHUNGGIO (KhungGioID, CoThongKe, GioBatDau, GioKetThuc) VALUES
(1, 1, '06:00', '09:00'),
(2, 1, '09:00', '12:00'),
(3, 1, '12:00', '17:00'),
(4, 1, '17:00', '20:00'),
(5, 0, '20:00', '22:00');
SET IDENTITY_INSERT dbo.KHUNGGIO OFF;

-- 7. LICHLAMVIEC
SET IDENTITY_INSERT dbo.LICHLAMVIEC ON;
INSERT INTO dbo.LICHLAMVIEC (LichLamViecID, PhanCongChiNhanhID, KhungGioID, NgayLam, TrangThai) VALUES
(1, 2,  1, '2026-11-03', 'HoanThanh'),
(2, 6,  4, '2026-11-03', 'Vang'),
(3, 8,  4, '2026-11-04', 'DaLenLich'),
(4, 4,  4, '2026-11-06', 'DaLenLich'),
(5, 11, 3, '2026-11-04', 'DaHuy');
SET IDENTITY_INSERT dbo.LICHLAMVIEC OFF;

-- 8. THOATHUANNHANVIEN
SET IDENTITY_INSERT dbo.THOATHUANNHANVIEN ON;
INSERT INTO dbo.THOATHUANNHANVIEN (ThoaThuanID, NhanVienID, LoaiThoaThuan, GiaTri, NgayBatDauHieuLuc, NgayKetThucHieuLuc) VALUES
(1,  1,  'Luong',      15000000, '2024-03-01', NULL),
(2,  2,  'Luong',       8000000, '2025-01-06', NULL),
(3,  3,  'Luong',       9000000, '2024-08-15', '2025-12-31'),
(4,  3,  'Luong',      10000000, '2026-01-01', NULL),
(5,  3,  'HoaHongPT',        30, '2024-08-15', NULL),
(6,  4,  'ThuLaoYoga',   300000, '2025-02-10', NULL),
(7,  5,  'Luong',       7500000, '2025-05-01', NULL),
(8,  6,  'Luong',      30000000, '2023-01-01', NULL),
(9,  7,  'Luong',       8000000, '2025-03-01', NULL),
(10, 8,  'Luong',       8500000, '2025-06-01', '2026-10-15'),
(11, 8,  'HoaHongPT',        25, '2025-06-01', '2026-10-15'),
(12, 9,  'Luong',      15000000, '2024-05-01', NULL),
(13, 10, 'Luong',       7000000, '2025-09-01', NULL);
SET IDENTITY_INSERT dbo.THOATHUANNHANVIEN OFF;

-- 9. HANGHOIVIEN, HOIVIEN
SET IDENTITY_INSERT dbo.HANGHOIVIEN ON;
INSERT INTO dbo.HANGHOIVIEN (HangID, TenHang, ThuTuHang, DiemToiThieuChuKy, PhanTramGiamGia) VALUES
(1, 'Silver',   1,   0,  0),
(2, 'Gold',     2, 100,  5),
(3, 'Platinum', 3, 300, 10);
SET IDENTITY_INSERT dbo.HANGHOIVIEN OFF;

SET IDENTITY_INSERT dbo.HOIVIEN ON;
INSERT INTO dbo.HOIVIEN (HoiVienID, TaiKhoanID, HangID, HoTen, SDT, CCCD, AnhDaiDien, GioiTinh, NgaySinh, NgayDangKy, NgayCapNhatHang) VALUES
(1, 11, 2, N'Nguyễn Văn An', '0901234567', '079201001234', N'/uploads/hoivien/HV001.jpg', 'Nam', '1998-04-12', '2026-01-10', '2026-06-15'),
(2, 12, 1, N'Trần Thị Bích', '0912345678', '079302005678', N'/uploads/hoivien/HV002.jpg', 'Nu',  '2000-09-23', '2026-08-01', '2026-08-01'),
(3, 13, 1, N'Lê Hoàng Phúc', '0987654321', '079099003456', N'/uploads/hoivien/HV003.jpg', 'Nam', '1995-12-01', '2026-03-05', '2026-03-05'),
(4, 14, 2, N'Phạm Ngọc Mai', '0933456789', '079303007890', N'/uploads/hoivien/HV004.jpg', 'Nu',  '2003-06-30', '2026-09-20', '2026-09-20');
SET IDENTITY_INSERT dbo.HOIVIEN OFF;

-- 10. CHECKIN (CI004 dang mo)
SET IDENTITY_INSERT dbo.CHECKIN ON;
INSERT INTO dbo.CHECKIN (CheckinID, HoiVienID, ChiNhanhID, ThoiGianVao, ThoiGianRa) VALUES
(1, 1, 1, '2026-11-02T17:45:00', '2026-11-02T19:10:00'),
(2, 2, 1, '2026-11-03T06:05:00', '2026-11-03T07:30:00'),
(3, 4, 2, '2026-11-03T18:00:00', '2026-11-03T19:30:00'),
(4, 1, 2, '2026-11-04T18:20:00', NULL);
SET IDENTITY_INSERT dbo.CHECKIN OFF;

-- 11. GOITAP
SET IDENTITY_INSERT dbo.GOITAP ON;
INSERT INTO dbo.GOITAP (GoiTapID, TenGoi, Loai, ThoiHanThang, SoBuoi, GiaBan, TyLeHoaHongSales, TrangThai, MoTa, HinhAnh) VALUES
(1, N'Gym 3 tháng',      'Gym',  3,    NULL, 1800000, 5, 'DangBan',  N'Tập không giới hạn tại mọi chi nhánh', N'/uploads/goitap/G01.jpg'),
(2, N'Gym 12 tháng',     'Gym',  12,   NULL, 5500000, 6, 'DangBan',  N'Tiết kiệm nhất cho người tập lâu dài', N'/uploads/goitap/G02.jpg'),
(3, N'Yoga 6 tháng',     'Yoga', 6,    NULL, 3600000, 5, 'DangBan',  N'Đăng ký các buổi Yoga theo lịch',      N'/uploads/goitap/G03.jpg'),
(4, N'PT 1-1 (10 buổi)', 'PT',   6,    10,   4000000, 8, 'DangBan',  N'10 buổi với PT, dùng trong 6 tháng',   N'/uploads/goitap/G04.jpg'),
(5, N'Vé Spa lẻ',        'Spa',  NULL, 1,    350000,  3, 'DangBan',  N'Một lần sử dụng Sauna/Spa',            N'/uploads/goitap/G05.jpg'),
(6, N'Gym 6 tháng',      'Gym',  6,    NULL, 3200000, 5, 'NgungBan', N'Đã ngừng bán',                         N'/uploads/goitap/G06.jpg');
SET IDENTITY_INSERT dbo.GOITAP OFF;

-- 12. SANPHAM, BIENTHESANPHAM
SET IDENTITY_INSERT dbo.SANPHAM ON;
INSERT INTO dbo.SANPHAM (SanPhamID, TenSanPham, LoaiSanPham, TyLeHoaHongSales, MoTa) VALUES
(1, N'Dymatize ISO 100 Hydrolyzed', 'Whey protein', 3, N'Whey isolate thủy phân, 25g protein mỗi lần dùng'),
(2, N'Bình nước FITLife',           'Binh nuoc',    2, N'Bình nhựa Tritan không BPA'),
(3, N'Thảm yoga TPE',               'Tham yoga',    2, N'Thảm chống trượt hai mặt');
SET IDENTITY_INSERT dbo.SANPHAM OFF;

SET IDENTITY_INSERT dbo.BIENTHESANPHAM ON;
INSERT INTO dbo.BIENTHESANPHAM (BienTheSanPhamID, SanPhamID, KichCo, MuiVi, MauSac, GiaBan, HinhAnh, TrangThai) VALUES
(1, 1, N'3lbs', N'Gourmet Chocolate', NULL,   2790000, N'/uploads/sanpham/BT01.jpg', 'DangBan'),
(2, 1, N'3lbs', N'Gourmet Vanilla',   NULL,   2790000, N'/uploads/sanpham/BT02.jpg', 'DangBan'),
(3, 1, N'5lbs', N'Gourmet Chocolate', NULL,   4190000, N'/uploads/sanpham/BT03.jpg', 'DangBan'),
(4, 1, N'5lbs', N'Gourmet Vanilla',   NULL,   4190000, N'/uploads/sanpham/BT04.jpg', 'NgungBan'),
(5, 2, N'1L',   NULL,                 N'Đen', 150000,  N'/uploads/sanpham/BT05.jpg', 'DangBan'),
(6, 3, N'6mm',  NULL,                 N'Tím', 450000,  N'/uploads/sanpham/BT06.jpg', 'DangBan');
SET IDENTITY_INSERT dbo.BIENTHESANPHAM OFF;

-- 13. HOADON (HD007 = khach vang lai: HoiVienID, HangID NULL)
SET IDENTITY_INSERT dbo.HOADON ON;
INSERT INTO dbo.HOADON (HoaDonID, HoiVienID, ChiNhanhID, NhanVienLapID, NhanVienBanID, HangID, PhanTramGiamHang, PhanTramThue, NgayThanhToan, HinhThucThanhToan) VALUES
(1, 1,    1, 2, 3, 1,    0, 8, '2026-01-10T10:15:00', 'The'),
(2, 3,    2, 7, 7, 1,    0, 8, '2026-03-05T18:40:00', 'VNPay'),
(3, 1,    1, 2, 5, 1,    0, 8, '2026-06-15T19:05:00', 'VNPay'),
(4, 2,    1, 2, 5, 1,    0, 8, '2026-08-01T09:20:00', 'TienMat'),
(5, 1,    1, 2, 2, 2,    5, 8, '2026-09-02T17:50:00', 'TienMat'),
(6, 4,    2, 7, 8, 1,    0, 8, '2026-09-20T18:30:00', 'The'),
(7, NULL, 2, 7, 7, NULL, 0, 8, '2026-10-12T08:10:00', 'TienMat');
SET IDENTITY_INSERT dbo.HOADON OFF;

-- 14. CHITIETHOADON (khoa gia ghep: khong co IDENTITY)
INSERT INTO dbo.CHITIETHOADON (HoaDonID, ChiTietID, GoiTapID, BienTheSanPhamID, SoLuong, DonGiaLucBan, TyLeHoaHongSalesApDung) VALUES
(1, 1, 4,    NULL, 1, 4000000, 8),
(1, 2, NULL, 3,    1, 4190000, 3),
(2, 1, 1,    NULL, 1, 1800000, 5),
(2, 2, 5,    NULL, 1, 350000,  3),
(3, 1, 2,    NULL, 1, 5500000, 6),
(4, 1, 3,    NULL, 1, 3600000, 5),
(4, 2, NULL, 6,    1, 450000,  2),
(5, 1, NULL, 5,    2, 150000,  2),
(6, 1, 2,    NULL, 1, 5500000, 6),
(6, 2, 4,    NULL, 1, 4000000, 8),
(6, 3, NULL, 1,    1, 2790000, 3),
(7, 1, NULL, 5,    1, 150000,  2);

-- 15. DANGKYGOI
SET IDENTITY_INSERT dbo.DANGKYGOI ON;
INSERT INTO dbo.DANGKYGOI (DangKyGoiID, HoiVienID, HoaDonID, ChiTietHoaDonID, NgayBatDau, NgayKetThuc, SoBuoi) VALUES
(1, 1, 1, 1, '2026-01-10', '2026-07-09', 10),
(2, 3, 2, 1, '2026-03-05', '2026-06-04', NULL),
(3, 3, 2, 2, '2026-03-05', '2026-04-03', 1),
(4, 1, 3, 1, '2026-06-15', '2027-06-14', NULL),
(5, 2, 4, 1, '2026-08-01', '2027-01-31', NULL),
(6, 4, 6, 1, '2026-09-20', '2027-09-19', NULL),
(7, 4, 6, 2, '2026-09-20', '2027-03-19', 10);
SET IDENTITY_INSERT dbo.DANGKYGOI OFF;

-- 16. TONKHOCHINHANH (ton hien tai, sau moi giao dich) va GIAODICHKHO
INSERT INTO dbo.TONKHOCHINHANH (ChiNhanhID, BienTheSanPhamID, SoLuongTon, TonKhoToiThieu) VALUES
(1, 1, 20, 5),
(1, 3, 7,  3),
(1, 5, 46, 10),
(1, 6, 0,  3),
(2, 1, 11, 5),
(2, 5, 29, 10);

SET IDENTITY_INSERT dbo.GIAODICHKHO ON;
INSERT INTO dbo.GIAODICHKHO (GiaoDichKhoID, ChiNhanhID, BienTheSanPhamID, NhanVienID, HoaDonID, ChiTietID, SoLuong, LoaiGiaoDich, ThoiDiemGiaoDich) VALUES
(1,  1, 3, 2, NULL, NULL, 8,  'Nhap', '2026-01-05T09:00:00'),
(2,  1, 3, 2, 1,    2,    1,  'Xuat', '2026-01-10T10:15:00'),
(3,  1, 6, 2, NULL, NULL, 1,  'Nhap', '2026-07-20T09:00:00'),
(4,  1, 6, 2, 4,    2,    1,  'Xuat', '2026-08-01T09:20:00'),
(5,  1, 5, 2, NULL, NULL, 48, 'Nhap', '2026-08-20T09:00:00'),
(6,  1, 5, 2, 5,    1,    2,  'Xuat', '2026-09-02T17:50:00'),
(7,  2, 1, 7, NULL, NULL, 12, 'Nhap', '2026-09-01T09:00:00'),
(8,  2, 1, 7, 6,    3,    1,  'Xuat', '2026-09-20T18:30:00'),
(9,  2, 5, 7, NULL, NULL, 30, 'Nhap', '2026-10-01T09:00:00'),
(10, 2, 5, 7, 7,    1,    1,  'Xuat', '2026-10-12T08:10:00'),
(11, 1, 1, 2, NULL, NULL, 20, 'Nhap', '2026-10-20T09:00:00');
SET IDENTITY_INSERT dbo.GIAODICHKHO OFF;

-- 17. PHANCONGPT
SET IDENTITY_INSERT dbo.PHANCONGPT ON;
INSERT INTO dbo.PHANCONGPT (PhanCongPTID, DangKyGoiID, NhanVienPTDuocPhanCongID, NgayBatDau, NgayKetThuc) VALUES
(1, 1, 3, '2026-01-10', '2026-07-09'),
(2, 7, 8, '2026-09-20', '2026-10-15'),
(3, 7, 3, '2026-10-16', NULL);
SET IDENTITY_INSERT dbo.PHANCONGPT OFF;

-- 18. LICHHENPT
-- Tai lieu chi ghi ngay hen + khung gio; NgayHen duoc dat = gio bat dau khung gio (KG04 = 17:00).
-- (LH007 dat ngay 02/04 de thang 01/2026 chi co 1 buoi HoanThanh -> hoa hong khop BANGLUONG 1.)
-- LH007..LH015: 9 buoi HoanThanh bo sung cho DK001 (tai lieu ghi "DK001's other completed sessions are omitted"),
--   de [SoBuoiDaDung] tinh tu lich hen = 10 dung nhu bang DangKyGoi. Xoa neu khong can.
SET IDENTITY_INSERT dbo.LICHHENPT ON;
INSERT INTO dbo.LICHHENPT (LichHenID, PhanCongPTID, ChiNhanhID, KhungGioID, NgayHen, TrangThai, GhiChu, NguoiHuy, LyDoHuy, ThoiGianHuy) VALUES
(1,  1, 1, 4, '2026-01-15T17:00:00', 'HoanThanh', NULL,                     NULL,      NULL,          NULL),
(2,  1, 1, 4, '2026-01-22T17:00:00', 'DaHuy',     NULL,                     'HoiVien', N'Bận công tác', '2026-01-21T20:30:00'),
(3,  2, 2, 4, '2026-09-25T17:00:00', 'HoanThanh', NULL,                     NULL,      NULL,          NULL),
(4,  2, 2, 4, '2026-10-02T17:00:00', 'HoanThanh', NULL,                     NULL,      NULL,          NULL),
(5,  3, 2, 4, '2026-11-06T17:00:00', 'DaDat',     N'Buổi đầu với PT mới',   NULL,      NULL,          NULL),
(6,  2, 2, 4, '2026-10-20T17:00:00', 'DaHuy',     NULL,                     'HeThong', N'Đổi PT',     '2026-10-15T18:00:00'),
(7,  1, 1, 4, '2026-04-02T17:00:00', 'HoanThanh', NULL, NULL, NULL, NULL),
(8,  1, 1, 4, '2026-02-05T17:00:00', 'HoanThanh', NULL, NULL, NULL, NULL),
(9,  1, 1, 4, '2026-02-12T17:00:00', 'HoanThanh', NULL, NULL, NULL, NULL),
(10, 1, 1, 4, '2026-02-19T17:00:00', 'HoanThanh', NULL, NULL, NULL, NULL),
(11, 1, 1, 4, '2026-02-26T17:00:00', 'HoanThanh', NULL, NULL, NULL, NULL),
(12, 1, 1, 4, '2026-03-05T17:00:00', 'HoanThanh', NULL, NULL, NULL, NULL),
(13, 1, 1, 4, '2026-03-12T17:00:00', 'HoanThanh', NULL, NULL, NULL, NULL),
(14, 1, 1, 4, '2026-03-19T17:00:00', 'HoanThanh', NULL, NULL, NULL, NULL),
(15, 1, 1, 4, '2026-03-26T17:00:00', 'HoanThanh', NULL, NULL, NULL, NULL);
SET IDENTITY_INSERT dbo.LICHHENPT OFF;

-- 19. FEEDBACK
INSERT INTO dbo.FEEDBACK (LichHenID, DiemDanhGia, NgayDanhGia, NhanXet) VALUES
(1, 5, '2026-01-15T00:00:00', N'PT hướng dẫn kỹ, nhiệt tình'),
(3, 4, '2026-09-26T00:00:00', NULL);

-- 20. YOGA
SET IDENTITY_INSERT dbo.LOPYOGA ON;
INSERT INTO dbo.LOPYOGA (LopYogaID, TenLop, CapDo) VALUES
(1, N'Hatha cơ bản', N'CoBan'),
(2, N'Vinyasa Flow', N'TrungCap');
SET IDENTITY_INSERT dbo.LOPYOGA OFF;

-- ThuTrongTuan: 3 = Thu Ba, 5 = Thu Nam
SET IDENTITY_INSERT dbo.LICHLOPYOGA ON;
INSERT INTO dbo.LICHLOPYOGA (LichLopYogaID, LopYogaID, ChiNhanhID, KhungGioID, ThuTrongTuan, SucChua) VALUES
(1, 1, 1, 1, 3, 20),
(2, 2, 1, 4, 5, 15);
SET IDENTITY_INSERT dbo.LICHLOPYOGA OFF;

SET IDENTITY_INSERT dbo.BUOIHOCYOGA ON;
INSERT INTO dbo.BUOIHOCYOGA (BuoiHocID, LichLopYogaID, GiaoVienDayID, NgayHoc, TrangThai) VALUES
(1, 1, 4, '2026-10-27', 'DaHoanThanh'),
(2, 1, 4, '2026-11-03', 'DaHoanThanh'),
(3, 2, 4, '2026-11-05', 'DaLenLich');
SET IDENTITY_INSERT dbo.BUOIHOCYOGA OFF;

SET IDENTITY_INSERT dbo.THAMGIABUOIYOGA ON;
INSERT INTO dbo.THAMGIABUOIYOGA (ThamGiaID, BuoiHocID, DangKyGoiID, TrangThai) VALUES
(1, 1, 5, 'DaDangKy'),
(2, 2, 5, 'DaHuy'),
(3, 3, 5, 'DaDangKy');
SET IDENTITY_INSERT dbo.THAMGIABUOIYOGA OFF;

-- 21. BANGLUONG (ThangNam dang MM/YYYY nhu tai lieu)
SET IDENTITY_INSERT dbo.BANGLUONG ON;
INSERT INTO dbo.BANGLUONG (BangLuongID, NhanVienID, ChiNhanhID, ThangNam, LuongCoBan, TongHoaHong, TongThuong, KhauTru, NgayThanhToan, TrangThai) VALUES
(1, 3, 1, '01/2026', 10000000, 565700, 0,      500000, '2026-02-05', 'DaThanhToan'),
(2, 8, 2, '09/2026', 8500000,  833700, 0,      500000, '2026-10-05', 'DaThanhToan'),
(3, 4, 1, '10/2026', 0,        300000, 0,      0,      NULL,         'TamTinh'),
(4, 3, 2, '10/2026', 10000000, 0,      500000, 500000, NULL,         'TamTinh');
SET IDENTITY_INSERT dbo.BANGLUONG OFF;

-- 22. THONGKELAPDAY, DOANHTHUCHINHANHNGAY
INSERT INTO dbo.THONGKELAPDAY (ChiNhanhID, KhungGioID, NgayThongKe, SoNguoiCoMat, TyLeLapDay) VALUES
(1, 4, '2026-11-02', 152, 50.67),
(1, 1, '2026-11-03', 64,  21.33),
(2, 4, '2026-11-03', 188, 75.20);

INSERT INTO dbo.DOANHTHUCHINHANHNGAY (ChiNhanhID, NgayDoanhThu, TongDoanhThu, SoLuongHoaDon, NgayCapNhat) VALUES
(1, '2026-01-10', 8190000,  1, '2026-01-10T10:15:00'),
(2, '2026-03-05', 2150000,  1, '2026-03-05T18:40:00'),
(1, '2026-06-15', 5500000,  1, '2026-06-15T19:05:00'),
(1, '2026-08-01', 4050000,  1, '2026-08-01T09:20:00'),
(1, '2026-09-02', 285000,   1, '2026-09-02T17:50:00'),
(2, '2026-09-20', 12290000, 1, '2026-09-20T18:30:00'),
(2, '2026-10-12', 150000,   1, '2026-10-12T08:10:00');

COMMIT TRANSACTION;
GO

-- =========================================================================
-- KIEM TRA: ket qua phai khop Mock Data
-- =========================================================================
-- Diem chu ky 2026: HV1 = 138, HV2 = 40, HV3 = 21, HV4 = 122
SELECT HoiVienID, DiemChuKyHienTai, HangHienTai, HangTheoDiem FROM dbo.vw_HoiVien_DiemChuKyHienTai ORDER BY HoiVienID;

-- Hoa don: tong tien hang, giam, phai tra, diem
--   HD1 8,190,000 / 0 / 8,845,200 / 81      HD2 2,150,000 / 0 / 2,322,000 / 21
--   HD3 5,500,000 / 0 / 5,940,000 / 55      HD4 4,050,000 / 0 / 4,374,000 / 40
--   HD5   300,000 / 15,000 / 307,800 / 2    HD6 12,290,000 / 0 / 13,273,200 / 122
--   HD7   150,000 / 0 / 162,000 / 0
SELECT HoaDonID, TongTienHang, TienGiamHang, TongTienPhaiTra, DiemTichLuy FROM dbo.vw_HoaDon_TongTien ORDER BY HoaDonID;

-- Luong thuc lanh: 10,065,700 / 8,833,700 / 300,000 / 10,000,000
SELECT BangLuongID, ThucLanh FROM dbo.vw_BangLuong_ThucLanh ORDER BY BangLuongID;

-- Doi chieu TongHoaHong da chot voi nguon tinh (ChenhLech phai = 0 o ca 4 bang luong)
SELECT BangLuongID, TongHoaHong, TongHoaHongTinhLai, ChenhLech FROM dbo.vw_BangLuong_DoiSoat ORDER BY BangLuongID;

-- Trang thai goi o ngay 2026-11-04: DK1 HetSoBuoi(10), DK2 HetHan, DK4 ConHan, DK5 ConHan, DK6 ConHan, DK7 ConHan(2)
--   DK3 (ve Spa): tai lieu ghi HetSoBuoi/1 buoi, nhung PKG-05 dinh nghia SoBuoiDaDung = so lich hen PT
--   HoanThanh, nen ve Spa se hien HetHan (da qua 2026-04-03). Xem ghi chu cua nhom ve cach ghi lan dung Spa.
SELECT DangKyGoiID, SoBuoi, SoBuoiDaDung, TrangThai FROM dbo.fn_DangKyGoi_TrangThai('2026-11-04') ORDER BY DangKyGoiID;
GO
