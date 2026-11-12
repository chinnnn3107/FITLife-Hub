-- =========================================================================
-- FITLife | schema/00-create-database.sql
-- Tao CSDL FITLifeDB (neu chua co). Chay dau tien, truoc 01..04. Chay lai nhieu lan duoc.
-- Khong xoa du lieu: viec reset du lieu do schema/01-create-tables.sql dam nhiem.
-- Collation Vietnamese_CI_AS: so sanh khong phan biet hoa/thuong, dung cho tieng Viet co dau.
-- =========================================================================
USE master;
GO
IF DB_ID(N'FITLifeDB') IS NULL
BEGIN
    CREATE DATABASE FITLifeDB COLLATE Vietnamese_CI_AS;
    PRINT N'Da tao CSDL FITLifeDB.';
END
ELSE
    PRINT N'CSDL FITLifeDB da ton tai.';
GO
