-- Non-destructive upgrade. Run once before the updated views/04 and procedures/05.
-- Existing immutable invoices retain 0 VAT; only new checkout invoices use 8%.
USE FITLifeDB;
GO
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF COL_LENGTH('dbo.INVOICE', 'VatPercent') IS NULL
    ALTER TABLE dbo.INVOICE ADD VatPercent INT NOT NULL
        CONSTRAINT DF_Invoice_VatPercent DEFAULT 0 WITH VALUES;
IF COL_LENGTH('dbo.INVOICE', 'VatAmount') IS NULL
    ALTER TABLE dbo.INVOICE ADD VatAmount BIGINT NOT NULL
        CONSTRAINT DF_Invoice_VatAmount DEFAULT 0 WITH VALUES;
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Invoice_VatPercent')
    ALTER TABLE dbo.INVOICE ADD CONSTRAINT CK_Invoice_VatPercent CHECK (VatPercent BETWEEN 0 AND 100);
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Invoice_VatAmount')
    ALTER TABLE dbo.INVOICE ADD CONSTRAINT CK_Invoice_VatAmount CHECK (VatAmount >= 0);
COMMIT;
GO
