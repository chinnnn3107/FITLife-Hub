'use strict';
const repo=require('./inventory.repository');
const catalog=require('../catalog/catalog.repository');
const {withTransaction,query}=require('../../db/unitOfWork');
const {scope,fail}=require('../../shared/salesUtils');
const {notFound}=require('../../shared/errors');
exports.change=(user,branchId,variantId,body,restock)=>withTransaction(async tx=>{
  scope(user,branchId);
  // Recheck assignment inside the mutation transaction, not only in auth.
  const assigned=await query(tx,`SELECT ba.BranchAssignmentID FROM dbo.BRANCH_ASSIGNMENT ba WITH (HOLDLOCK)
    JOIN dbo.EMPLOYEE e WITH (HOLDLOCK) ON e.EmployeeID=ba.EmployeeID
    JOIN dbo.ACCOUNT a WITH (HOLDLOCK) ON a.AccountID=e.AccountID
    WHERE ba.EmployeeID=@employeeId AND ba.BranchID=@branchId AND e.Role='BranchManager' AND e.Status='Working' AND a.Status='Active'
    AND ba.StartDate<=CAST(GETDATE() AS date)
    AND (ba.EndDate IS NULL OR CAST(GETDATE() AS date)<ba.EndDate)`,{employeeId:user.personId,branchId});
  if(!assigned.recordset.length)fail(403,'FORBIDDEN','Phân công chi nhánh không còn hiệu lực.','Branch assignment is no longer active.');
  if(!await catalog.get(tx,'variant',variantId))throw notFound('variant');
  const old=await repo.get(tx,branchId,variantId,true);
  const previousQuantity=old?.quantityOnHand||0;
  const newQuantity=restock?previousQuantity+body.quantity:body.quantityOnHand;
  if(newQuantity>2147483647)fail(422,'VALIDATION_ERROR','Tồn kho vượt giới hạn.','Stock exceeds the supported limit.');
  await repo.save(tx,branchId,variantId,newQuantity,body.minimumQuantity??old?.minimumQuantity??0,Boolean(old));
  return {previousQuantity,newQuantity};
},{isolation:'SERIALIZABLE'});
