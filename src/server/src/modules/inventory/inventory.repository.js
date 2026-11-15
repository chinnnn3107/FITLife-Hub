'use strict';
const {query}=require('../../db/unitOfWork');
const {rows}=require('../../shared/salesUtils');
async function list(tx,branchId,{belowMinimum=false,q='',page=1,pageSize=20}={}) {
  const filter='i.BranchID=@branchId AND p.ProductName LIKE @q AND (@belowMinimum=0 OR i.QuantityOnHand<=i.MinimumQuantity)';
  const result=await query(tx,`SELECT COUNT(*) AS Total FROM dbo.BRANCH_INVENTORY i JOIN dbo.PRODUCT_VARIANT v ON v.VariantID=i.VariantID JOIN dbo.PRODUCT p ON p.ProductID=v.ProductID WHERE ${filter};
    SELECT i.*,p.ProductName,v.Size,v.Flavour,v.Colour,v.Price,v.IsOnSale,
    CAST(CASE WHEN i.QuantityOnHand>0 THEN 1 ELSE 0 END AS bit) AS IsInStock,
    CAST(CASE WHEN i.QuantityOnHand<=i.MinimumQuantity THEN 1 ELSE 0 END AS bit) AS IsBelowMinimum
    FROM dbo.BRANCH_INVENTORY i JOIN dbo.PRODUCT_VARIANT v ON v.VariantID=i.VariantID JOIN dbo.PRODUCT p ON p.ProductID=v.ProductID
    WHERE ${filter} ORDER BY i.VariantID OFFSET @skip ROWS FETCH NEXT @pageSize ROWS ONLY`,{branchId,belowMinimum,q:'%'+q+'%',skip:(page-1)*pageSize,pageSize});
  return {data:result.recordsets[1].map(require('../../shared/salesUtils').camel),total:result.recordsets[0][0].Total};
}
async function get(tx,branchId,variantId,lock=false) {
  return rows(await query(tx,`SELECT * FROM dbo.BRANCH_INVENTORY ${lock?'WITH (UPDLOCK,HOLDLOCK)':''} WHERE BranchID=@branchId AND VariantID=@variantId`,{branchId,variantId}))[0];
}
async function save(tx,branchId,variantId,quantityOnHand,minimumQuantity,exists) {
  await query(tx,exists?`UPDATE dbo.BRANCH_INVENTORY SET QuantityOnHand=@quantityOnHand,MinimumQuantity=@minimumQuantity WHERE BranchID=@branchId AND VariantID=@variantId`:
    `INSERT dbo.BRANCH_INVENTORY (BranchID,VariantID,QuantityOnHand,MinimumQuantity) VALUES (@branchId,@variantId,@quantityOnHand,@minimumQuantity)`,{branchId,variantId,quantityOnHand,minimumQuantity});
}
module.exports={list,get,save};
