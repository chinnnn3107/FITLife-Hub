'use strict';
const {query}=require('../../db/unitOfWork');
const {rows}=require('../../shared/salesUtils');
async function daily(f) {
  const {branchId}=f;
  const data=rows(await query(null,`SELECT ISNULL(SUM(TotalAmount),0) AS TotalRevenue,COUNT(*) AS InvoiceCount
    FROM dbo.INVOICE WHERE BranchID=@branchId AND IssuedAt>=@from AND IssuedAt<DATEADD(day,1,CAST(@to AS date))`,f))[0];
  return {branchId,date:f.from,...data};
}
const periods={DAY:'CONVERT(varchar(10),IssuedAt,23)',MONTH:'CONVERT(varchar(7),IssuedAt,23)',QUARTER:"CONCAT(YEAR(IssuedAt),'-Q',DATEPART(quarter,IssuedAt))",YEAR:'CONVERT(varchar(4),YEAR(IssuedAt))'};
async function revenue(f,q) {
  const period=periods[q.granularity||'DAY'];
  return rows(await query(null,`SELECT ${period} AS Period,SUM(TotalAmount) AS TotalRevenue,COUNT(*) AS InvoiceCount FROM dbo.INVOICE
    WHERE (@branchId IS NULL OR BranchID=@branchId) AND IssuedAt>=@from AND IssuedAt<DATEADD(day,1,CAST(@to AS date)) GROUP BY ${period} ORDER BY Period`,f));
}
async function comparison(f) {
  return rows(await query(null,`SELECT b.BranchID,b.BranchName,ISNULL(SUM(i.TotalAmount),0) AS TotalRevenue,COUNT(i.InvoiceID) AS InvoiceCount,
    COALESCE(CAST(SUM(i.TotalAmount) AS decimal(30,6))/NULLIF(SUM(SUM(i.TotalAmount)) OVER(),0),0) AS Share
    FROM dbo.BRANCH b LEFT JOIN dbo.INVOICE i ON i.BranchID=b.BranchID AND i.IssuedAt>=@from AND i.IssuedAt<DATEADD(day,1,CAST(@to AS date))
    GROUP BY b.BranchID,b.BranchName ORDER BY TotalRevenue DESC`,f));
}
async function bestSellers(f,q,itemType=null) {
  // Allocate the final amount after discounts, assigning rounding residue
  // to the first line so item revenues reconcile exactly with invoice totals.
  return rows(await query(null,`WITH lines AS (
    SELECT i.InvoiceID,i.TotalAmount,'PRODUCT' AS ItemType,v.VariantID AS ItemID,p.ProductName AS ItemName,l.Quantity,
      CAST(l.Quantity AS bigint)*l.UnitPrice AS GrossAmount,0 AS Ord
      FROM dbo.INVOICE i JOIN dbo.INVOICE_PRODUCT_LINE l ON l.InvoiceID=i.InvoiceID JOIN dbo.PRODUCT_VARIANT v ON v.VariantID=l.VariantID JOIN dbo.PRODUCT p ON p.ProductID=v.ProductID
      WHERE (@branchId IS NULL OR i.BranchID=@branchId) AND i.IssuedAt>=@from AND i.IssuedAt<DATEADD(day,1,CAST(@to AS date))
    UNION ALL SELECT i.InvoiceID,i.TotalAmount,'PACKAGE',p.PackageID,p.PackageName,1,pp.PricePaid,pp.PurchasedPackageID
      FROM dbo.INVOICE i JOIN dbo.PURCHASED_PACKAGE pp ON pp.InvoiceID=i.InvoiceID JOIN dbo.PACKAGE p ON p.PackageID=pp.PackageID
      WHERE (@branchId IS NULL OR i.BranchID=@branchId) AND i.IssuedAt>=@from AND i.IssuedAt<DATEADD(day,1,CAST(@to AS date))
  ), base AS (SELECT *,SUM(GrossAmount) OVER(PARTITION BY InvoiceID) AS Subtotal,
      ROW_NUMBER() OVER(PARTITION BY InvoiceID ORDER BY ItemType,ItemID,Ord) AS rn FROM lines),
    allocated AS (SELECT *,CAST(FLOOR(CAST(TotalAmount AS decimal(30,6))*GrossAmount/NULLIF(Subtotal,0)) AS bigint) AS Part FROM base),
    final AS (SELECT *,Part+CASE WHEN rn=1 THEN TotalAmount-SUM(Part) OVER(PARTITION BY InvoiceID) ELSE 0 END AS NetRevenue FROM allocated)
    SELECT TOP(@limit) ItemType,ItemID,ItemName,SUM(Quantity) AS Quantity,SUM(NetRevenue) AS Revenue
    FROM final WHERE (@itemType IS NULL OR ItemType=@itemType)
    GROUP BY ItemType,ItemID,ItemName ORDER BY Revenue DESC,ItemType,ItemID`,{...f,limit:q.limit||10,itemType}));
}
async function topPackages(f,q) {
  const data=await bestSellers(f,q,'PACKAGE');
  return data.map(r=>({packageId:r.itemId,packageName:r.itemName,quantity:r.quantity,revenue:r.revenue}));
}
module.exports={daily,revenue,comparison,bestSellers,topPackages};
