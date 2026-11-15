'use strict';
const {query}=require('../../db/unitOfWork');
const {camel,rows}=require('../../shared/salesUtils');
async function cart(tx,branchId,body) {
  const packageIds=body.lines.filter(l=>l.type==='PACKAGE').map(l=>l.packageId);
  const variantIds=body.lines.filter(l=>l.type==='PRODUCT').map(l=>l.variantId);
  const trainerIds=body.lines.map(l=>l.trainerId).filter(Boolean);
  const result=await query(tx,`SELECT * FROM dbo.PACKAGE WITH (HOLDLOCK) WHERE PackageID IN (SELECT CAST(value AS int) FROM OPENJSON(@packages));
    SELECT v.*,i.QuantityOnHand FROM dbo.PRODUCT_VARIANT v WITH (HOLDLOCK)
    LEFT JOIN dbo.BRANCH_INVENTORY i ON i.VariantID=v.VariantID AND i.BranchID=@branchId
    WHERE v.VariantID IN (SELECT CAST(value AS int) FROM OPENJSON(@variants));
    SELECT EmployeeID AS TrainerID FROM dbo.EMPLOYEE WITH (HOLDLOCK) WHERE Role='PT' AND Status='Working'
      AND EmployeeID IN (SELECT CAST(value AS int) FROM OPENJSON(@trainers));
    SELECT * FROM dbo.MEMBER_TIER WITH (HOLDLOCK) ORDER BY MinYearlyPoints;`,{packages:JSON.stringify(packageIds),variants:JSON.stringify(variantIds),trainers:JSON.stringify(trainerIds),branchId});
  return {packages:result.recordsets[0].map(camel),variants:result.recordsets[1].map(camel),trainers:result.recordsets[2].map(camel),tiers:result.recordsets[3].map(camel)};
}
async function member(tx,id,lock=false) {
  return rows(await query(tx,`SELECT m.*,t.TierName,a.Status AS AccountStatus FROM dbo.MEMBER m ${lock?'WITH (UPDLOCK,HOLDLOCK)':''}
    JOIN dbo.MEMBER_TIER t ON t.TierID=m.TierID
    JOIN dbo.ACCOUNT a ON a.AccountID=m.AccountID WHERE m.MemberID=@id`,{id}))[0];
}
async function assignment(tx,user) {
  return (await query(tx,`SELECT ba.BranchID FROM dbo.BRANCH_ASSIGNMENT ba WITH (HOLDLOCK)
    JOIN dbo.EMPLOYEE e WITH (HOLDLOCK) ON e.EmployeeID=ba.EmployeeID
    JOIN dbo.ACCOUNT a WITH (HOLDLOCK) ON a.AccountID=e.AccountID
    WHERE ba.EmployeeID=@employeeId AND ba.BranchID=@branchId AND e.Role='Receptionist' AND e.Status='Working' AND a.Status='Active'
    AND ba.StartDate<=CAST(GETDATE() AS date) AND (ba.EndDate IS NULL OR CAST(GETDATE() AS date)<ba.EndDate)`,{employeeId:user.personId,branchId:user.branchId})).recordset.length>0;
}
async function createMember(tx,data,passwordHash) {
  const result=await query(tx,`DECLARE @id int; EXEC dbo.sp_CreateMember @Email=@email,@PasswordHash=@passwordHash,
    @FullName=@fullName,@PhoneNumber=@phoneNumber,@NationalID=@nationalId,@Gender=@gender,@DateOfBirth=@dateOfBirth,@MemberID=@id OUTPUT;
    SELECT MemberID,AccountID FROM dbo.MEMBER WHERE MemberID=@id;`,{...data,passwordHash,gender:data.gender==='MALE'?'Male':'Female'});
  return rows(result)[0];
}
async function createInvoice(tx,user,body) {
  return rows(await query(tx,`DECLARE @id int; EXEC dbo.sp_CreateInvoice @BranchID=@branchId,@EmployeeID=@employeeId,@MemberID=@memberId,
    @PaymentMethod=@paymentMethod,@DiscountAmount=@discountAmount,@Products=@products,@Packages=@packages,
    @InvoiceID=@id OUTPUT;
    SELECT @id AS InvoiceID;`,{branchId:user.branchId,employeeId:user.personId,memberId:body.memberId??null,
    paymentMethod:{CASH:'Cash',VNPAY:'VNPay',CARD:'Card'}[body.paymentMethod],discountAmount:body.discountAmount,
    products:JSON.stringify(body.lines.filter(l=>l.type==='PRODUCT')),
    packages:JSON.stringify(body.lines.filter(l=>l.type==='PACKAGE'))}))[0].invoiceId;
}
async function detail(tx,id) {
  const result=await query(tx,`SELECT InvoiceID,BranchID,EmployeeID,MemberID,IssuedAt,PaymentMethod,
    PackageSubtotal,ProductSubtotal,Subtotal,TierDiscountPercent,TierDiscountAmount,DiscountAmount,
    TotalAmount,ComputedTotal,LineCount,PointsEarned FROM dbo.vw_Invoice_Totals WHERE InvoiceID=@id;
    SELECT * FROM dbo.vw_InvoiceProductLine WHERE InvoiceID=@id;
    SELECT * FROM dbo.vw_PurchasedPackage WHERE InvoiceID=@id;`,{id});
  if(!result.recordsets[0].length)return null;
  return {invoice:camel(result.recordsets[0][0]),productLines:result.recordsets[1].map(camel),purchasedPackages:result.recordsets[2].map(camel)};
}
async function list(tx,{branchId=null,memberId=null,from,to,page=1,pageSize=20}) {
  const filter='(@branchId IS NULL OR i.BranchID=@branchId) AND (@memberId IS NULL OR i.MemberID=@memberId) AND i.IssuedAt>=@from AND i.IssuedAt<DATEADD(day,1,CAST(@to AS date))';
  const params={branchId,memberId,from,to,skip:(page-1)*pageSize,pageSize};
  const result=await query(tx,`SELECT COUNT(*) AS Total FROM dbo.INVOICE i WHERE ${filter};
    SELECT i.InvoiceID,i.BranchID,i.EmployeeID,i.MemberID,i.IssuedAt,i.TierDiscountPercent,
    i.DiscountAmount,i.TotalAmount,i.PaymentMethod,m.FullName AS MemberName,e.FullName AS CreatedBy,b.BranchName FROM dbo.INVOICE i
    LEFT JOIN dbo.MEMBER m ON m.MemberID=i.MemberID JOIN dbo.EMPLOYEE e ON e.EmployeeID=i.EmployeeID
    JOIN dbo.BRANCH b ON b.BranchID=i.BranchID WHERE ${filter}
    ORDER BY i.IssuedAt DESC,i.InvoiceID DESC OFFSET @skip ROWS FETCH NEXT @pageSize ROWS ONLY`,params);
  return {data:result.recordsets[1].map(camel),total:result.recordsets[0][0].Total};
}
module.exports={cart,member,assignment,createMember,createInvoice,detail,list};
