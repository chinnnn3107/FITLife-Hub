'use strict';
const {query}=require('../../db/unitOfWork');
const {rows}=require('../../shared/salesUtils');
const fields={product:['ProductName','ProductType','Description'],variant:['Size','Flavour','Colour','Price','ImageUrl','IsOnSale'],package:['PackageName','DurationDays','PackageType','TotalSessions','Price','IsOnSale','ImageUrl']};
const tables={product:['PRODUCT','ProductID'],variant:['PRODUCT_VARIANT','VariantID'],package:['PACKAGE','PackageID']};
const key=(column)=>(column[0].toLowerCase()+column.slice(1)).replace(/ID$/,'Id');
async function insert(tx,kind,data,extra={}) {
  const [table]=tables[kind];
  const columns=[...fields[kind].filter(c=>data[key(c)]!==undefined),...Object.keys(extra)];
  const params=Object.fromEntries(columns.map(c=>[key(c),extra[c]??data[key(c)]]));
  return rows(await query(tx,`INSERT dbo.${table} (${columns.join(',')}) OUTPUT inserted.* VALUES (${columns.map(c=>'@'+key(c)).join(',')})`,params))[0];
}
async function update(tx,kind,id,data) {
  const [table,pk]=tables[kind];
  const columns=fields[kind].filter(c=>data[key(c)]!==undefined);
  if (!columns.length) return get(tx,kind,id);
  return rows(await query(tx,`UPDATE dbo.${table} SET ${columns.map(c=>c+'=@'+key(c)).join(',')} OUTPUT inserted.* WHERE ${pk}=@id`,{id,...Object.fromEntries(columns.map(c=>[key(c),data[key(c)]]))}))[0];
}
async function get(tx,kind,id,lock=false) {
  const [table,pk]=tables[kind];
  return rows(await query(tx,`SELECT * FROM dbo.${table} ${lock?'WITH (UPDLOCK,HOLDLOCK)':''} WHERE ${pk}=@id`,{id}))[0];
}
async function products(tx,{q='',branchId=null,includeOffSale=false,page=1,pageSize=20}={}) {
  const filter=`p.ProductName LIKE @q AND (@includeOffSale=1 OR EXISTS(SELECT 1 FROM dbo.PRODUCT_VARIANT v WHERE v.ProductID=p.ProductID AND v.IsOnSale=1))`;
  const result=await query(tx,`SELECT COUNT(*) AS Total FROM dbo.PRODUCT p WHERE ${filter};
    SELECT p.* FROM dbo.PRODUCT p WHERE ${filter} ORDER BY p.ProductID OFFSET @skip ROWS FETCH NEXT @pageSize ROWS ONLY;`,{q:'%'+q+'%',includeOffSale,skip:(page-1)*pageSize,pageSize});
  const data=result.recordsets[1].map(require('../../shared/salesUtils').camel);
  // One batched variant read avoids one SQL round-trip per product.
  const ids=data.map(p=>p.productId);
  if (ids.length) {
    const variants=rows(await query(tx,`SELECT v.*,i.QuantityOnHand,i.MinimumQuantity,
      CAST(CASE WHEN i.VariantID IS NOT NULL THEN 1 ELSE 0 END AS bit) AS IsStocked,
      CAST(CASE WHEN i.QuantityOnHand>0 THEN 1 ELSE 0 END AS bit) AS IsInStock
      FROM dbo.PRODUCT_VARIANT v LEFT JOIN dbo.BRANCH_INVENTORY i ON i.VariantID=v.VariantID AND i.BranchID=@branchId
      WHERE v.ProductID IN (SELECT CAST(value AS int) FROM OPENJSON(@ids)) AND (@includeOffSale=1 OR v.IsOnSale=1) ORDER BY v.VariantID`,{branchId,ids:JSON.stringify(ids),includeOffSale}));
    for(const p of data) p.variants=variants.filter(v=>v.productId===p.productId);
  }
  return {data,total:result.recordsets[0][0].Total};
}
async function packages(tx,{includeOffSale=false,q=''}={}) {
  return rows(await query(tx,`SELECT * FROM dbo.PACKAGE WHERE (@includeOffSale=1 OR IsOnSale=1) AND PackageName LIKE @q ORDER BY PackageID`,{includeOffSale,q:'%'+q+'%'}));
}
async function productDetails(tx,id,branchId=null,includeOffSale=false) {
  const p=await get(tx,'product',id); if(!p)return null;
  p.variants=rows(await query(tx,`SELECT v.*,i.QuantityOnHand,i.MinimumQuantity,
    CAST(CASE WHEN i.VariantID IS NOT NULL THEN 1 ELSE 0 END AS bit) AS IsStocked,
    CAST(CASE WHEN i.QuantityOnHand>0 THEN 1 ELSE 0 END AS bit) AS IsInStock
    FROM dbo.PRODUCT_VARIANT v LEFT JOIN dbo.BRANCH_INVENTORY i ON i.VariantID=v.VariantID AND i.BranchID=@branchId
    WHERE v.ProductID=@id AND (@includeOffSale=1 OR v.IsOnSale=1) ORDER BY v.VariantID`,{id,branchId,includeOffSale}));
  return p;
}
module.exports={insert,update,get,products,packages,productDetails};
