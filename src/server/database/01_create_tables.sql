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
DROP VIEW IF EXISTS dbo.vw_PT_LichChiemCho;
DROP VIEW IF EXISTS dbo.vw_HoiVien_LichPT;
DROP VIEW IF EXISTS dbo.vw_GiaoVienYoga_LichDay;
DROP VIEW IF EXISTS dbo.vw_HoiVien_DangKyYoga;
GO

-- ---------- Reset: drop bang theo thu tu nguoc phu thuoc ----------
DROP TABLE IF EXISTS dbo.DOANHTHUCHINHANHNGAY;
DROP TABLE IF EXISTS dbo.BANGLUONG;
DROP TABLE IF EXISTS dbo.THOATHUANNHANVIEN;
DROP TABLE IF EXISTS dbo.LICHLAMVIEC;
DROP TABLE IF EXISTS dbo.GIAODICHKHO;
DROP TABLE IF EXISTS dbo.FEEDBACK;
DROP TABLE IF EXISTS dbo.LICHHENPT;
DROP TABLE IF EXISTS dbo.PHANCONGPT;
DROP TABLE IF EXISTS dbo.THAMGIABUOIYOGA;
DROP TABLE IF EXISTS dbo.DANGKYGOI;
DROP TABLE IF EXISTS dbo.CHITIETHOADON;
DROP TABLE IF EXISTS dbo.HOADON;
DROP TABLE IF EXISTS dbo.CHECKIN;
DROP TABLE IF EXISTS dbo.BUOIHOCYOGA;
DROP TABLE IF EXISTS dbo.LICHLOPYOGA;
DROP TABLE IF EXISTS dbo.LOPYOGA;
DROP TABLE IF EXISTS dbo.TONKHOCHINHANH;
DROP TABLE IF EXISTS dbo.BIENTHESANPHAM;
DROP TABLE IF EXISTS dbo.SANPHAM;
DROP TABLE IF EXISTS dbo.GOITAP;
DROP TABLE IF EXISTS dbo.HOIVIEN;
DROP TABLE IF EXISTS dbo.HANGHOIVIEN;
DROP TABLE IF EXISTS dbo.THONGKELAPDAY;
DROP TABLE IF EXISTS dbo.KHUNGGIO;
DROP TABLE IF EXISTS dbo.CHINHANH_TIENICH;
DROP TABLE IF EXISTS dbo.TIENICH;
DROP TABLE IF EXISTS dbo.PHANCONGCHINHANH;
DROP TABLE IF EXISTS dbo.CHINHANH;
DROP TABLE IF EXISTS dbo.NHANVIEN;
DROP TABLE IF EXISTS dbo.TAIKHOAN;
GO

-- =========================================================================
-- PHAN 1: TAI KHOAN, NHAN SU, CHI NHANH, TIEN ICH, KHUNG GIO
-- =========================================================================

CREATE TABLE dbo.TAIKHOAN (
    TaiKhoanID   INT IDENTITY(1,1) NOT NULL,
    Email        VARCHAR(100) NOT NULL,
    MatKhauHash  VARCHAR(255) NOT NULL,
    VaiTro       VARCHAR(20)  NOT NULL,
    ThoiGianTao  DATETIME     NOT NULL CONSTRAINT DF_TaiKhoan_ThoiGianTao DEFAULT GETDATE(),
    TrangThai    VARCHAR(20)  NOT NULL CONSTRAINT DF_TaiKhoan_TrangThai DEFAULT 'HoatDong',
    CONSTRAINT PK_TaiKhoan PRIMARY KEY (TaiKhoanID),
    CONSTRAINT UQ_TaiKhoan_Email UNIQUE (Email),
    CONSTRAINT CK_TaiKhoan_VaiTro CHECK (VaiTro IN ('HoiVien','LeTan','PT','GiaoVienYoga','NhanVienBanHang','NhanVienSpa','QuanLyChiNhanh','BanGiamDoc')),
    CONSTRAINT CK_TaiKhoan_TrangThai CHECK (TrangThai IN ('HoatDong','VoHieuHoa'))
);
GO

CREATE TABLE dbo.NHANVIEN (
    NhanVienID   INT IDENTITY(1,1) NOT NULL,
    HoTen        NVARCHAR(100) NOT NULL,
    SDT          VARCHAR(15)   NOT NULL,
    ChucVu       VARCHAR(50)   NOT NULL,
    NgayVaoLam   DATE          NOT NULL,
    TrangThai    VARCHAR(20)   NOT NULL CONSTRAINT DF_NhanVien_TrangThai DEFAULT 'DangLamViec',
    NgayNghiViec DATE          NULL,
    TaiKhoanID   INT           NOT NULL,
    CONSTRAINT PK_NhanVien PRIMARY KEY (NhanVienID),
    CONSTRAINT UQ_NhanVien_SDT UNIQUE (SDT),
    CONSTRAINT UQ_NhanVien_TaiKhoan UNIQUE (TaiKhoanID),
    CONSTRAINT FK_NhanVien_TaiKhoan FOREIGN KEY (TaiKhoanID) REFERENCES dbo.TAIKHOAN(TaiKhoanID),
    CONSTRAINT CK_NhanVien_ChucVu CHECK (ChucVu IN ('BanGiamDoc','QuanLyChiNhanh','PT','LeTan','NhanVienSpa','NhanVienBanHang','GiaoVienYoga')),
    CONSTRAINT CK_NhanVien_TrangThai CHECK (TrangThai IN ('DangLamViec','DaNghiViec')),
    CONSTRAINT CK_NhanVien_NgayNghi CHECK (
        (TrangThai = 'DaNghiViec' AND NgayNghiViec IS NOT NULL AND NgayNghiViec >= NgayVaoLam)
     OR (TrangThai = 'DangLamViec' AND NgayNghiViec IS NULL))
);
GO

-- Moi chi nhanh co dung 1 quan ly (NOT NULL) va 1 quan ly chi quan ly toi da 1 chi nhanh (UNIQUE).
-- Khong co vong khoa ngoai: NHANVIEN khong tham chieu CHINHANH.
CREATE TABLE dbo.CHINHANH (
    ChiNhanhID       INT IDENTITY(1,1) NOT NULL,
    TenCN            NVARCHAR(100) NOT NULL,
    SDT              VARCHAR(15)   NOT NULL,
    DiaChi           NVARCHAR(255) NOT NULL,
    GioMoCua         TIME          NOT NULL,
    GioDongCua       TIME          NOT NULL,
    SucChuaToiDa     INT           NOT NULL,
    TrangThai        VARCHAR(20)   NOT NULL CONSTRAINT DF_ChiNhanh_TrangThai DEFAULT 'DangHoatDong',
    NhanVienQuanLyID INT           NOT NULL,
    CONSTRAINT PK_ChiNhanh PRIMARY KEY (ChiNhanhID),
    CONSTRAINT UQ_ChiNhanh_SDT UNIQUE (SDT),
    CONSTRAINT UQ_ChiNhanh_DiaChi UNIQUE (DiaChi),
    CONSTRAINT UQ_ChiNhanh_QuanLy UNIQUE (NhanVienQuanLyID),
    CONSTRAINT FK_ChiNhanh_QuanLy FOREIGN KEY (NhanVienQuanLyID) REFERENCES dbo.NHANVIEN(NhanVienID),
    CONSTRAINT CK_ChiNhanh_SucChua CHECK (SucChuaToiDa > 0),
    CONSTRAINT CK_ChiNhanh_Gio CHECK (GioMoCua < GioDongCua),
    CONSTRAINT CK_ChiNhanh_TrangThai CHECK (TrangThai IN ('DangHoatDong','TamDungHoatDong'))
);
GO

CREATE TABLE dbo.PHANCONGCHINHANH (
    PhanCongChiNhanhID INT IDENTITY(1,1) NOT NULL,
    NgayBatDau  DATE NOT NULL,
    NgayKetThuc DATE NULL,
    NhanVienID  INT  NOT NULL,
    ChiNhanhID  INT  NOT NULL,
    CONSTRAINT PK_PhanCongChiNhanh PRIMARY KEY (PhanCongChiNhanhID),
    CONSTRAINT FK_PCCN_NhanVien FOREIGN KEY (NhanVienID) REFERENCES dbo.NHANVIEN(NhanVienID),
    CONSTRAINT FK_PCCN_ChiNhanh FOREIGN KEY (ChiNhanhID) REFERENCES dbo.CHINHANH(ChiNhanhID),
    CONSTRAINT CK_PCCN_Ngay CHECK (NgayKetThuc IS NULL OR NgayKetThuc > NgayBatDau)
);
GO
-- Tai 1 thoi diem, 1 nhan vien chi co toi da 1 phan cong dang hieu luc
CREATE UNIQUE NONCLUSTERED INDEX UQ_PCCN_Active ON dbo.PHANCONGCHINHANH(NhanVienID) WHERE NgayKetThuc IS NULL;
GO

CREATE TABLE dbo.TIENICH (
    TienIchID  INT IDENTITY(1,1) NOT NULL,
    TenTienIch NVARCHAR(100) NOT NULL,
    MoTa       NVARCHAR(255) NULL,
    CONSTRAINT PK_TienIch PRIMARY KEY (TienIchID),
    CONSTRAINT UQ_TienIch_Ten UNIQUE (TenTienIch)
);

CREATE TABLE dbo.CHINHANH_TIENICH (
    ChiNhanhID INT NOT NULL,
    TienIchID  INT NOT NULL,
    CONSTRAINT PK_ChiNhanhTienIch PRIMARY KEY (ChiNhanhID, TienIchID),
    CONSTRAINT FK_CNTI_ChiNhanh FOREIGN KEY (ChiNhanhID) REFERENCES dbo.CHINHANH(ChiNhanhID),
    CONSTRAINT FK_CNTI_TienIch FOREIGN KEY (TienIchID) REFERENCES dbo.TIENICH(TienIchID)
);
GO

CREATE TABLE dbo.KHUNGGIO (
    KhungGioID INT IDENTITY(1,1) NOT NULL,
    CoThongKe  BIT  NOT NULL CONSTRAINT DF_KhungGio_CoThongKe DEFAULT 0,   -- khung moi mac dinh 'Khong' (UC 2.33)
    GioBatDau  TIME NOT NULL,
    GioKetThuc TIME NOT NULL,
    CONSTRAINT PK_KhungGio PRIMARY KEY (KhungGioID),
    CONSTRAINT CK_KhungGio_ThoiGian CHECK (GioBatDau < GioKetThuc)
);

CREATE TABLE dbo.THONGKELAPDAY (
    ChiNhanhID    INT  NOT NULL,
    KhungGioID    INT  NOT NULL,
    NgayThongKe   DATE NOT NULL,
    SoNguoiCoMat  INT  NOT NULL CONSTRAINT DF_TKLD_SoNguoi DEFAULT 0,
    TyLeLapDay    DECIMAL(5,2) NOT NULL CONSTRAINT DF_TKLD_TyLe DEFAULT 0,
    CONSTRAINT PK_ThongKeLapDay PRIMARY KEY (ChiNhanhID, KhungGioID, NgayThongKe),
    CONSTRAINT FK_TKLD_ChiNhanh FOREIGN KEY (ChiNhanhID) REFERENCES dbo.CHINHANH(ChiNhanhID),
    CONSTRAINT FK_TKLD_KhungGio FOREIGN KEY (KhungGioID) REFERENCES dbo.KHUNGGIO(KhungGioID),
    CONSTRAINT CK_TKLD_SoNguoi CHECK (SoNguoiCoMat >= 0),
    CONSTRAINT CK_TKLD_TyLe CHECK (TyLeLapDay >= 0)
);
GO

-- =========================================================================
-- PHAN 2: HOI VIEN, GOI TAP, SAN PHAM, TON KHO
-- (DiemChuKyHienTai khong luu: tinh bang view vw_HoiVien_DiemChuKyHienTai)
-- =========================================================================

CREATE TABLE dbo.HANGHOIVIEN (
    HangID            INT IDENTITY(1,1) NOT NULL,
    TenHang           VARCHAR(50) NOT NULL,
    ThuTuHang         INT NOT NULL,
    DiemToiThieuChuKy INT NOT NULL,
    PhanTramGiamGia   INT NOT NULL,
    CONSTRAINT PK_HangHoiVien PRIMARY KEY (HangID),
    CONSTRAINT UQ_HangHoiVien_Ten UNIQUE (TenHang),
    CONSTRAINT UQ_HangHoiVien_ThuTu UNIQUE (ThuTuHang),
    CONSTRAINT CK_HangHoiVien_Diem CHECK (DiemToiThieuChuKy >= 0),
    CONSTRAINT CK_HangHoiVien_Giam CHECK (PhanTramGiamGia BETWEEN 0 AND 100)
);

CREATE TABLE dbo.HOIVIEN (
    HoiVienID       INT IDENTITY(1,1) NOT NULL,
    HoTen           NVARCHAR(100) NOT NULL,
    SDT             VARCHAR(15)   NOT NULL,
    CCCD            VARCHAR(20)   NOT NULL,
    AnhDaiDien      NVARCHAR(255) NULL,
    GioiTinh        NVARCHAR(10)  NULL,
    NgaySinh        DATE          NOT NULL,
    NgayDangKy      DATE          NOT NULL CONSTRAINT DF_HoiVien_NgayDangKy DEFAULT CAST(GETDATE() AS DATE),
    NgayCapNhatHang DATE          NULL,
    HangID          INT           NOT NULL,
    TaiKhoanID      INT           NOT NULL,
    CONSTRAINT PK_HoiVien PRIMARY KEY (HoiVienID),
    CONSTRAINT UQ_HoiVien_SDT UNIQUE (SDT),
    CONSTRAINT UQ_HoiVien_CCCD UNIQUE (CCCD),
    CONSTRAINT UQ_HoiVien_TaiKhoan UNIQUE (TaiKhoanID),
    CONSTRAINT FK_HoiVien_Hang FOREIGN KEY (HangID) REFERENCES dbo.HANGHOIVIEN(HangID),
    CONSTRAINT FK_HoiVien_TaiKhoan FOREIGN KEY (TaiKhoanID) REFERENCES dbo.TAIKHOAN(TaiKhoanID),
    CONSTRAINT CK_HoiVien_GioiTinh CHECK (GioiTinh IN ('Nam', 'Nu', 'Khac'))
);
GO

CREATE TABLE dbo.GOITAP (
    GoiTapID         INT IDENTITY(1,1) NOT NULL,
    TenGoi           NVARCHAR(100) NOT NULL,
    ThoiHanThang     INT NULL,
    SoBuoi           INT NULL,
    Loai             VARCHAR(20) NOT NULL,
    GiaBan           BIGINT NOT NULL,
    TyLeHoaHongSales DECIMAL(5,2) NOT NULL CONSTRAINT DF_GoiTap_HoaHong DEFAULT 0,
    TrangThai        VARCHAR(20) NOT NULL CONSTRAINT DF_GoiTap_TrangThai DEFAULT 'DangBan',
    MoTa             NVARCHAR(500) NULL,
    HinhAnh          NVARCHAR(255) NULL,
    CONSTRAINT PK_GoiTap PRIMARY KEY (GoiTapID),
    CONSTRAINT CK_GoiTap_ThoiHan CHECK (ThoiHanThang IN (3, 6, 12)),
    CONSTRAINT CK_GoiTap_SoBuoi CHECK (SoBuoi IS NULL OR SoBuoi > 0),
    CONSTRAINT CK_GoiTap_Loai CHECK (Loai IN ('Gym','Yoga','PT','Spa')),
    CONSTRAINT CK_GoiTap_Gia CHECK (GiaBan > 0),
    CONSTRAINT CK_GoiTap_HoaHong CHECK (TyLeHoaHongSales BETWEEN 0 AND 100),
    CONSTRAINT CK_GoiTap_TrangThai CHECK (TrangThai IN ('DangBan','NgungBan')),
    CONSTRAINT CK_GoiTap_PT CHECK (Loai <> 'PT' OR SoBuoi IS NOT NULL)
);
GO

CREATE TABLE dbo.SANPHAM (
    SanPhamID        INT IDENTITY(1,1) NOT NULL,
    TenSanPham       NVARCHAR(100) NOT NULL,
    LoaiSanPham      NVARCHAR(50)  NOT NULL,
    TyLeHoaHongSales DECIMAL(5,2)  NOT NULL CONSTRAINT DF_SanPham_HoaHong DEFAULT 0,
    MoTa             NVARCHAR(500) NULL,
    CONSTRAINT PK_SanPham PRIMARY KEY (SanPhamID),
    CONSTRAINT CK_SanPham_Loai CHECK (LoaiSanPham IN ('Whey protein', 'Binh nuoc', 'Tham yoga')),
    CONSTRAINT CK_SanPham_HoaHong CHECK (TyLeHoaHongSales BETWEEN 0 AND 100)
);

-- UNIQUE trong SQL Server coi NULL = NULL, nen 2 bien the cung (SanPham, NULL, NULL, NULL) cung bi chan (dung y muon).
CREATE TABLE dbo.BIENTHESANPHAM (
    BienTheSanPhamID INT IDENTITY(1,1) NOT NULL,
    SanPhamID INT NOT NULL,
    KichCo    NVARCHAR(20) NULL,
    MuiVi     NVARCHAR(50) NULL,
    MauSac    NVARCHAR(20) NULL,
    GiaBan    BIGINT NOT NULL,
    HinhAnh   NVARCHAR(255) NULL,
    TrangThai VARCHAR(20) NOT NULL CONSTRAINT DF_BienThe_TrangThai DEFAULT 'DangBan',
    CONSTRAINT PK_BienTheSanPham PRIMARY KEY (BienTheSanPhamID),
    CONSTRAINT FK_BienThe_SanPham FOREIGN KEY (SanPhamID) REFERENCES dbo.SANPHAM(SanPhamID),
    CONSTRAINT UQ_BienThe_ThuocTinh UNIQUE (SanPhamID, KichCo, MuiVi, MauSac),
    CONSTRAINT CK_BienThe_Gia CHECK (GiaBan > 0),
    CONSTRAINT CK_BienThe_TrangThai CHECK (TrangThai IN ('DangBan','NgungBan'))
);

CREATE TABLE dbo.TONKHOCHINHANH (
    ChiNhanhID       INT NOT NULL,
    BienTheSanPhamID INT NOT NULL,
    SoLuongTon       INT NOT NULL CONSTRAINT DF_TonKho_SoLuong DEFAULT 0,
    TonKhoToiThieu   INT NOT NULL CONSTRAINT DF_TonKho_ToiThieu DEFAULT 0,
    CONSTRAINT PK_TonKhoChiNhanh PRIMARY KEY (ChiNhanhID, BienTheSanPhamID),
    CONSTRAINT FK_TonKho_ChiNhanh FOREIGN KEY (ChiNhanhID) REFERENCES dbo.CHINHANH(ChiNhanhID),
    CONSTRAINT FK_TonKho_BienThe FOREIGN KEY (BienTheSanPhamID) REFERENCES dbo.BIENTHESANPHAM(BienTheSanPhamID),
    CONSTRAINT CK_TonKho_SoLuong CHECK (SoLuongTon >= 0),
    CONSTRAINT CK_TonKho_ToiThieu CHECK (TonKhoToiThieu >= 0)
);
GO

-- =========================================================================
-- PHAN 3: YOGA, CHECK-IN, HOA DON, DANG KY GOI, PT, KHO, LUONG, DOANH THU
-- =========================================================================

CREATE TABLE dbo.LOPYOGA (
    LopYogaID INT IDENTITY(1,1) NOT NULL,
    TenLop    NVARCHAR(100) NOT NULL,
    CapDo     NVARCHAR(50)  NOT NULL,
    CONSTRAINT PK_LopYoga PRIMARY KEY (LopYogaID),
    CONSTRAINT CK_LopYoga_CapDo CHECK (CapDo IN ('CoBan','TrungCap','NangCao'))
);

CREATE TABLE dbo.LICHLOPYOGA (
    LichLopYogaID INT IDENTITY(1,1) NOT NULL,
    ThuTrongTuan  INT NOT NULL,  -- 2 = Thu 2 ... 8 = Chu nhat
    SucChua       INT NOT NULL,
    LopYogaID     INT NOT NULL,
    ChiNhanhID    INT NOT NULL,
    KhungGioID    INT NOT NULL,
    CONSTRAINT PK_LichLopYoga PRIMARY KEY (LichLopYogaID),
    CONSTRAINT FK_LLY_LopYoga FOREIGN KEY (LopYogaID) REFERENCES dbo.LOPYOGA(LopYogaID),
    CONSTRAINT FK_LLY_ChiNhanh FOREIGN KEY (ChiNhanhID) REFERENCES dbo.CHINHANH(ChiNhanhID),
    CONSTRAINT FK_LLY_KhungGio FOREIGN KEY (KhungGioID) REFERENCES dbo.KHUNGGIO(KhungGioID),
    CONSTRAINT UQ_LLY_Lich UNIQUE (LopYogaID, ChiNhanhID, KhungGioID, ThuTrongTuan),
    CONSTRAINT CK_LLY_Thu CHECK (ThuTrongTuan BETWEEN 2 AND 8),
    CONSTRAINT CK_LLY_SucChua CHECK (SucChua > 0)
);

CREATE TABLE dbo.BUOIHOCYOGA (
    BuoiHocID     INT IDENTITY(1,1) NOT NULL,
    NgayHoc       DATE NOT NULL,
    TrangThai     VARCHAR(20) NOT NULL CONSTRAINT DF_BuoiHoc_TrangThai DEFAULT 'DaLenLich',
    LichLopYogaID INT NOT NULL,
    GiaoVienDayID INT NOT NULL,
    CONSTRAINT PK_BuoiHocYoga PRIMARY KEY (BuoiHocID),
    CONSTRAINT FK_BHY_Lich FOREIGN KEY (LichLopYogaID) REFERENCES dbo.LICHLOPYOGA(LichLopYogaID),
    CONSTRAINT FK_BHY_GiaoVien FOREIGN KEY (GiaoVienDayID) REFERENCES dbo.NHANVIEN(NhanVienID),
    CONSTRAINT UQ_BHY_Lich_Ngay UNIQUE (LichLopYogaID, NgayHoc),
    CONSTRAINT CK_BHY_TrangThai CHECK (TrangThai IN ('DaLenLich','DaHoanThanh','DaHuy'))
);
GO

CREATE TABLE dbo.CHECKIN (
    CheckinID   INT IDENTITY(1,1) NOT NULL,
    HoiVienID   INT NOT NULL,
    ChiNhanhID  INT NOT NULL,
    ThoiGianVao DATETIME NOT NULL CONSTRAINT DF_CheckIn_Vao DEFAULT GETDATE(),
    ThoiGianRa  DATETIME NULL,
    CONSTRAINT PK_CheckIn PRIMARY KEY (CheckinID),
    CONSTRAINT FK_CheckIn_HoiVien FOREIGN KEY (HoiVienID) REFERENCES dbo.HOIVIEN(HoiVienID),
    CONSTRAINT FK_CheckIn_ChiNhanh FOREIGN KEY (ChiNhanhID) REFERENCES dbo.CHINHANH(ChiNhanhID),
    CONSTRAINT CK_CheckIn_Time CHECK (ThoiGianRa IS NULL OR ThoiGianRa > ThoiGianVao)
);
GO
-- Moi hoi vien chi co toi da 1 luot check-in dang mo
CREATE UNIQUE NONCLUSTERED INDEX UQ_CheckIn_Open ON dbo.CHECKIN(HoiVienID) WHERE ThoiGianRa IS NULL;
GO

-- HoiVienID NULL = khach vang lai (chi mua san pham, khong hang, khong giam gia)
-- Hinh thuc thanh toan theo Mock Data: TienMat / VNPay / The (INV-04: Tien mat, VNPay, The)
CREATE TABLE dbo.HOADON (
    HoaDonID          INT IDENTITY(1,1) NOT NULL,
    HoiVienID         INT NULL,
    ChiNhanhID        INT NOT NULL,
    NhanVienLapID     INT NOT NULL,
    NhanVienBanID     INT NOT NULL,
    HangID            INT NULL,
    PhanTramGiamHang  INT NOT NULL CONSTRAINT DF_HoaDon_GiamHang DEFAULT 0,
    PhanTramThue      INT NOT NULL CONSTRAINT DF_HoaDon_Thue DEFAULT 8,
    NgayThanhToan     DATETIME NOT NULL CONSTRAINT DF_HoaDon_NgayTT DEFAULT GETDATE(),
    HinhThucThanhToan VARCHAR(20) NOT NULL,
    CONSTRAINT PK_HoaDon PRIMARY KEY (HoaDonID),
    CONSTRAINT FK_HoaDon_HoiVien FOREIGN KEY (HoiVienID) REFERENCES dbo.HOIVIEN(HoiVienID),
    CONSTRAINT FK_HoaDon_ChiNhanh FOREIGN KEY (ChiNhanhID) REFERENCES dbo.CHINHANH(ChiNhanhID),
    CONSTRAINT FK_HoaDon_NVLap FOREIGN KEY (NhanVienLapID) REFERENCES dbo.NHANVIEN(NhanVienID),
    CONSTRAINT FK_HoaDon_NVBan FOREIGN KEY (NhanVienBanID) REFERENCES dbo.NHANVIEN(NhanVienID),
    CONSTRAINT FK_HoaDon_Hang FOREIGN KEY (HangID) REFERENCES dbo.HANGHOIVIEN(HangID),
    CONSTRAINT CK_HoaDon_GiamHang CHECK (PhanTramGiamHang BETWEEN 0 AND 100),
    CONSTRAINT CK_HoaDon_Thue CHECK (PhanTramThue >= 0),
    CONSTRAINT CK_HoaDon_HinhThuc CHECK (HinhThucThanhToan IN ('TienMat', 'VNPay', 'The')),
    -- Khach vang lai: khong hoi vien, khong hang, khong giam. Hoa don hoi vien: bat buoc co hang (INV-09).
    CONSTRAINT CK_HoaDon_KhachVangLai CHECK (
        (HoiVienID IS NULL AND HangID IS NULL AND PhanTramGiamHang = 0)
     OR (HoiVienID IS NOT NULL AND HangID IS NOT NULL))
);

CREATE TABLE dbo.CHITIETHOADON (
    HoaDonID               INT NOT NULL,
    ChiTietID              INT NOT NULL,   -- so thu tu dong trong 1 hoa don
    GoiTapID               INT NULL,
    BienTheSanPhamID       INT NULL,
    SoLuong                INT NOT NULL,
    DonGiaLucBan           BIGINT NOT NULL,
    TyLeHoaHongSalesApDung DECIMAL(5,2) NOT NULL CONSTRAINT DF_CTHD_HoaHong DEFAULT 0,
    CONSTRAINT PK_ChiTietHoaDon PRIMARY KEY (HoaDonID, ChiTietID),
    CONSTRAINT FK_CTHD_HoaDon FOREIGN KEY (HoaDonID) REFERENCES dbo.HOADON(HoaDonID),
    CONSTRAINT FK_CTHD_GoiTap FOREIGN KEY (GoiTapID) REFERENCES dbo.GOITAP(GoiTapID),
    CONSTRAINT FK_CTHD_BienThe FOREIGN KEY (BienTheSanPhamID) REFERENCES dbo.BIENTHESANPHAM(BienTheSanPhamID),
    CONSTRAINT CK_CTHD_SoLuong CHECK (SoLuong > 0),
    CONSTRAINT CK_CTHD_DonGia CHECK (DonGiaLucBan > 0),
    CONSTRAINT CK_CTHD_HoaHong CHECK (TyLeHoaHongSalesApDung BETWEEN 0 AND 100),
    CONSTRAINT CK_CTHD_MatHang CHECK (
        (GoiTapID IS NOT NULL AND BienTheSanPhamID IS NULL AND SoLuong = 1)
     OR (GoiTapID IS NULL AND BienTheSanPhamID IS NOT NULL))
);
GO
CREATE UNIQUE NONCLUSTERED INDEX UQ_CTHD_GoiTap ON dbo.CHITIETHOADON(HoaDonID, GoiTapID) WHERE GoiTapID IS NOT NULL;
CREATE UNIQUE NONCLUSTERED INDEX UQ_CTHD_BienThe ON dbo.CHITIETHOADON(HoaDonID, BienTheSanPhamID) WHERE BienTheSanPhamID IS NOT NULL;
GO

CREATE TABLE dbo.DANGKYGOI (
    DangKyGoiID      INT IDENTITY(1,1) NOT NULL,
    NgayBatDau       DATE NOT NULL,
    NgayKetThuc      DATE NOT NULL,
    SoBuoi           INT NULL,
    HoiVienID        INT NOT NULL,
    HoaDonID         INT NOT NULL,
    ChiTietHoaDonID  INT NOT NULL,
    CONSTRAINT PK_DangKyGoi PRIMARY KEY (DangKyGoiID),
    CONSTRAINT FK_DKG_HoiVien FOREIGN KEY (HoiVienID) REFERENCES dbo.HOIVIEN(HoiVienID),
    CONSTRAINT FK_DKG_CTHD FOREIGN KEY (HoaDonID, ChiTietHoaDonID) REFERENCES dbo.CHITIETHOADON(HoaDonID, ChiTietID),
    CONSTRAINT UQ_DKG_CTHD UNIQUE (HoaDonID, ChiTietHoaDonID),
    CONSTRAINT CK_DKG_Ngay CHECK (NgayKetThuc > NgayBatDau),
    CONSTRAINT CK_DKG_SoBuoi CHECK (SoBuoi IS NULL OR SoBuoi > 0)
);

CREATE TABLE dbo.THAMGIABUOIYOGA (
    ThamGiaID   INT IDENTITY(1,1) NOT NULL,
    TrangThai   VARCHAR(20) NOT NULL CONSTRAINT DF_ThamGia_TrangThai DEFAULT 'DaDangKy',
    BuoiHocID   INT NOT NULL,
    DangKyGoiID INT NOT NULL,
    CONSTRAINT PK_ThamGiaBuoiYoga PRIMARY KEY (ThamGiaID),
    CONSTRAINT FK_TG_BuoiHoc FOREIGN KEY (BuoiHocID) REFERENCES dbo.BUOIHOCYOGA(BuoiHocID),
    CONSTRAINT FK_TG_DangKyGoi FOREIGN KEY (DangKyGoiID) REFERENCES dbo.DANGKYGOI(DangKyGoiID),
    CONSTRAINT CK_TG_TrangThai CHECK (TrangThai IN ('DaDangKy','DaHuy'))
);
GO

CREATE TABLE dbo.PHANCONGPT (
    PhanCongPTID           INT IDENTITY(1,1) NOT NULL,
    NgayBatDau             DATE NOT NULL,
    NgayKetThuc            DATE NULL,
    DangKyGoiID            INT NOT NULL,
    NhanVienPTDuocPhanCongID INT NOT NULL,
    CONSTRAINT PK_PhanCongPT PRIMARY KEY (PhanCongPTID),
    CONSTRAINT FK_PCPT_DangKyGoi FOREIGN KEY (DangKyGoiID) REFERENCES dbo.DANGKYGOI(DangKyGoiID),
    CONSTRAINT FK_PCPT_NhanVien FOREIGN KEY (NhanVienPTDuocPhanCongID) REFERENCES dbo.NHANVIEN(NhanVienID),
    CONSTRAINT CK_PCPT_Ngay CHECK (NgayKetThuc IS NULL OR NgayKetThuc > NgayBatDau)
);
GO
CREATE UNIQUE NONCLUSTERED INDEX UQ_PCPT_Active ON dbo.PHANCONGPT(DangKyGoiID) WHERE NgayKetThuc IS NULL;
GO

CREATE TABLE dbo.LICHHENPT (
    LichHenID    INT IDENTITY(1,1) NOT NULL,
    NgayHen      DATETIME NOT NULL,
    TrangThai    VARCHAR(20) NOT NULL CONSTRAINT DF_LichHen_TrangThai DEFAULT 'DaDat',
    GhiChu       NVARCHAR(255) NULL,
    NguoiHuy     VARCHAR(20) NULL,
    LyDoHuy      NVARCHAR(255) NULL,
    ThoiGianHuy  DATETIME NULL,
    PhanCongPTID INT NOT NULL,
    KhungGioID   INT NOT NULL,
    ChiNhanhID   INT NOT NULL,
    CONSTRAINT PK_LichHenPT PRIMARY KEY (LichHenID),
    CONSTRAINT FK_LHPT_PhanCong FOREIGN KEY (PhanCongPTID) REFERENCES dbo.PHANCONGPT(PhanCongPTID),
    CONSTRAINT FK_LHPT_KhungGio FOREIGN KEY (KhungGioID) REFERENCES dbo.KHUNGGIO(KhungGioID),
    CONSTRAINT FK_LHPT_ChiNhanh FOREIGN KEY (ChiNhanhID) REFERENCES dbo.CHINHANH(ChiNhanhID),
    CONSTRAINT CK_LHPT_TrangThai CHECK (TrangThai IN ('DaDat','HoanThanh','DaHuy')),
    CONSTRAINT CK_LHPT_NguoiHuy CHECK (NguoiHuy IN ('HoiVien','PT','LeTan','HeThong')),
    CONSTRAINT CK_LHPT_Huy CHECK (
        (TrangThai = 'DaHuy' AND NguoiHuy IS NOT NULL AND ThoiGianHuy IS NOT NULL)
     OR (TrangThai <> 'DaHuy' AND NguoiHuy IS NULL AND LyDoHuy IS NULL AND ThoiGianHuy IS NULL))
);

CREATE TABLE dbo.FEEDBACK (
    LichHenID   INT NOT NULL,
    DiemDanhGia INT NOT NULL,
    NgayDanhGia DATETIME NOT NULL CONSTRAINT DF_Feedback_Ngay DEFAULT GETDATE(),
    NhanXet     NVARCHAR(500) NULL,
    CONSTRAINT PK_Feedback PRIMARY KEY (LichHenID),
    CONSTRAINT FK_Feedback_LichHen FOREIGN KEY (LichHenID) REFERENCES dbo.LICHHENPT(LichHenID),
    CONSTRAINT CK_Feedback_Diem CHECK (DiemDanhGia BETWEEN 1 AND 5)
);
GO

CREATE TABLE dbo.GIAODICHKHO (
    GiaoDichKhoID    INT IDENTITY(1,1) NOT NULL,
    ChiNhanhID       INT NOT NULL,
    BienTheSanPhamID INT NOT NULL,
    NhanVienID       INT NOT NULL,
    SoLuong          INT NOT NULL,
    LoaiGiaoDich     VARCHAR(10) NOT NULL,
    ThoiDiemGiaoDich DATETIME NOT NULL CONSTRAINT DF_GDK_ThoiDiem DEFAULT GETDATE(),
    HoaDonID         INT NULL,
    ChiTietID        INT NULL,
    CONSTRAINT PK_GiaoDichKho PRIMARY KEY (GiaoDichKhoID),
    CONSTRAINT FK_GDK_TonKho FOREIGN KEY (ChiNhanhID, BienTheSanPhamID) REFERENCES dbo.TONKHOCHINHANH(ChiNhanhID, BienTheSanPhamID),
    CONSTRAINT FK_GDK_NhanVien FOREIGN KEY (NhanVienID) REFERENCES dbo.NHANVIEN(NhanVienID),
    CONSTRAINT FK_GDK_CTHD FOREIGN KEY (HoaDonID, ChiTietID) REFERENCES dbo.CHITIETHOADON(HoaDonID, ChiTietID),
    CONSTRAINT CK_GDK_SoLuong CHECK (SoLuong > 0),
    CONSTRAINT CK_GDK_Loai CHECK (LoaiGiaoDich IN ('Nhap','Xuat')),
    CONSTRAINT CK_GDK_HoaDon CHECK (
        (LoaiGiaoDich = 'Nhap' AND HoaDonID IS NULL AND ChiTietID IS NULL)
     OR (LoaiGiaoDich = 'Xuat' AND HoaDonID IS NOT NULL AND ChiTietID IS NOT NULL))
);
GO
CREATE UNIQUE NONCLUSTERED INDEX UQ_GDK_CTHD ON dbo.GIAODICHKHO(HoaDonID, ChiTietID) WHERE HoaDonID IS NOT NULL AND ChiTietID IS NOT NULL;
GO

CREATE TABLE dbo.LICHLAMVIEC (
    LichLamViecID      INT IDENTITY(1,1) NOT NULL,
    NgayLam            DATE NOT NULL,
    TrangThai          VARCHAR(20) NOT NULL CONSTRAINT DF_LLV_TrangThai DEFAULT 'DaLenLich',
    PhanCongChiNhanhID INT NOT NULL,
    KhungGioID         INT NOT NULL,
    CONSTRAINT PK_LichLamViec PRIMARY KEY (LichLamViecID),
    CONSTRAINT FK_LLV_PhanCong FOREIGN KEY (PhanCongChiNhanhID) REFERENCES dbo.PHANCONGCHINHANH(PhanCongChiNhanhID),
    CONSTRAINT FK_LLV_KhungGio FOREIGN KEY (KhungGioID) REFERENCES dbo.KHUNGGIO(KhungGioID),
    CONSTRAINT CK_LLV_TrangThai CHECK (TrangThai IN ('DaLenLich','HoanThanh','Vang','DaHuy'))
);
GO
CREATE UNIQUE NONCLUSTERED INDEX UQ_LLV_Active ON dbo.LICHLAMVIEC(PhanCongChiNhanhID, NgayLam, KhungGioID) WHERE TrangThai <> 'DaHuy';
GO

CREATE TABLE dbo.THOATHUANNHANVIEN (
    ThoaThuanID        INT IDENTITY(1,1) NOT NULL,
    LoaiThoaThuan      VARCHAR(20) NOT NULL,
    GiaTri             DECIMAL(18,2) NOT NULL,
    NgayBatDauHieuLuc  DATE NOT NULL,
    NgayKetThucHieuLuc DATE NULL,
    NhanVienID         INT NOT NULL,
    CONSTRAINT PK_ThoaThuanNhanVien PRIMARY KEY (ThoaThuanID),
    CONSTRAINT FK_TTNV_NhanVien FOREIGN KEY (NhanVienID) REFERENCES dbo.NHANVIEN(NhanVienID),
    CONSTRAINT CK_TTNV_Loai CHECK (LoaiThoaThuan IN ('Luong','HoaHongPT','ThuLaoYoga')),
    CONSTRAINT CK_TTNV_GiaTri CHECK (GiaTri >= 0),
    CONSTRAINT CK_TTNV_HoaHongPT CHECK (LoaiThoaThuan <> 'HoaHongPT' OR GiaTri <= 100),
    CONSTRAINT CK_TTNV_Ngay CHECK (NgayKetThucHieuLuc IS NULL OR NgayKetThucHieuLuc > NgayBatDauHieuLuc)
);
GO
CREATE UNIQUE NONCLUSTERED INDEX UQ_TTNV_Active ON dbo.THOATHUANNHANVIEN(NhanVienID, LoaiThoaThuan) WHERE NgayKetThucHieuLuc IS NULL;
GO

CREATE TABLE dbo.BANGLUONG (
    BangLuongID   INT IDENTITY(1,1) NOT NULL,
    ThangNam      VARCHAR(7) NOT NULL,   -- 'MM/YYYY' theo Mock Data, vd 01/2026
    LuongCoBan    BIGINT NOT NULL CONSTRAINT DF_BL_LuongCoBan DEFAULT 0,
    TongHoaHong   BIGINT NOT NULL CONSTRAINT DF_BL_HoaHong DEFAULT 0,   -- chot luc tinh luong (do he thong ghi, khong nhap tay); doi chieu bang vw_BangLuong_DoiSoat
    TongThuong    BIGINT NOT NULL CONSTRAINT DF_BL_Thuong DEFAULT 0,
    KhauTru       BIGINT NOT NULL CONSTRAINT DF_BL_KhauTru DEFAULT 0,
    NgayThanhToan DATE NULL,
    TrangThai     VARCHAR(20) NOT NULL CONSTRAINT DF_BL_TrangThai DEFAULT 'TamTinh',
    NhanVienID    INT NOT NULL,
    ChiNhanhID    INT NOT NULL,
    CONSTRAINT PK_BangLuong PRIMARY KEY (BangLuongID),
    CONSTRAINT FK_BL_NhanVien FOREIGN KEY (NhanVienID) REFERENCES dbo.NHANVIEN(NhanVienID),
    CONSTRAINT FK_BL_ChiNhanh FOREIGN KEY (ChiNhanhID) REFERENCES dbo.CHINHANH(ChiNhanhID),
    CONSTRAINT UQ_BL_NhanVien_Thang UNIQUE (NhanVienID, ChiNhanhID, ThangNam),
    CONSTRAINT CK_BL_ThangNam CHECK (ThangNam LIKE '[0-1][0-9]/20[0-9][0-9]' AND LEFT(ThangNam, 2) BETWEEN '01' AND '12'),
    CONSTRAINT CK_BL_SoTien CHECK (LuongCoBan >= 0 AND TongHoaHong >= 0 AND TongThuong >= 0 AND KhauTru >= 0),
    CONSTRAINT CK_BL_KhauTru CHECK (KhauTru <= LuongCoBan + TongHoaHong + TongThuong),
    CONSTRAINT CK_BL_TrangThai CHECK (TrangThai IN ('TamTinh','DaThanhToan')),
    CONSTRAINT CK_BL_ThanhToan CHECK (
        (TrangThai = 'DaThanhToan' AND NgayThanhToan IS NOT NULL)
     OR (TrangThai = 'TamTinh' AND NgayThanhToan IS NULL))
);

CREATE TABLE dbo.DOANHTHUCHINHANHNGAY (
    NgayDoanhThu  DATE NOT NULL,
    ChiNhanhID    INT NOT NULL,
    TongDoanhThu  BIGINT NOT NULL CONSTRAINT DF_DTCN_TongDT DEFAULT 0,
    SoLuongHoaDon INT NOT NULL CONSTRAINT DF_DTCN_SoHD DEFAULT 0,
    NgayCapNhat   DATETIME NOT NULL CONSTRAINT DF_DTCN_NgayCN DEFAULT GETDATE(),
    CONSTRAINT PK_DoanhThuChiNhanhNgay PRIMARY KEY (ChiNhanhID, NgayDoanhThu),
    CONSTRAINT FK_DTCN_ChiNhanh FOREIGN KEY (ChiNhanhID) REFERENCES dbo.CHINHANH(ChiNhanhID),
    CONSTRAINT CK_DTCN_TongDT CHECK (TongDoanhThu >= 0),
    CONSTRAINT CK_DTCN_SoHD CHECK (SoLuongHoaDon >= 0)
);
GO
