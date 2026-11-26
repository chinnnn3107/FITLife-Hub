"use strict";

const assert = require("node:assert/strict");

async function issueInvoice(pool, { date, branch = 1, member = null, products = [], packages = [], discount = 0 }) {
    // An explicit business date makes historical and boundary fixtures repeatable.
    const result = await pool.request()
      .input("issuedAt", date + "T12:00:00")
      .input("branch", branch)
      .input("employee", branch === 1 ? 2 : 7)
      .input("member", member)
      .input("products", JSON.stringify(products))
      .input("packages", JSON.stringify(packages.map((packageId) => ({ packageId }))))
      .input("discount", discount)
      .query(`
        DECLARE @invoiceId int;
        EXEC dbo.sp_CreateInvoice @BranchID = @branch, @EmployeeID = @employee,
          @MemberID = @member, @PaymentMethod = 'Cash', @Products = @products,
          @Packages = @packages, @DiscountAmount = @discount,
          @IssuedAt = @issuedAt, @InvoiceID = @invoiceId OUTPUT;
        SELECT InvoiceID, TotalAmount FROM dbo.INVOICE WHERE InvoiceID = @invoiceId;
      `);
    assert.equal(result.recordset.length, 1);
    return result.recordset[0];
}

function addDays(date, days) {
  const value = new Date(date + "T00:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

async function createMember(pool, key, date) {
  const suffix = String(key).padStart(3, "0");
  const result = await pool.request()
    .input("email", "s4-fixture-" + suffix + "@example.test")
    .input("phone", "0999008" + suffix)
    .input("nationalId", "079999908" + suffix)
    .input("date", date)
    .query(`
      DECLARE @member int, @hash varchar(255);
      SELECT @hash = PasswordHash FROM dbo.ACCOUNT WHERE AccountID = 11;
      EXEC dbo.sp_CreateMember @Email = @email, @PasswordHash = @hash, @FullName = N'S4 fixture',
        @PhoneNumber = @phone, @NationalID = @nationalId, @Gender = 'Female',
        @DateOfBirth = '1990-01-01', @RegisteredDate = @date, @MemberID = @member OUTPUT;
      SELECT @member AS MemberID;
    `);
  return result.recordset[0].MemberID;
}

module.exports = { addDays, createMember, issueInvoice };
